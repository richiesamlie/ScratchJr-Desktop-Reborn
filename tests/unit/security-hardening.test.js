// @vitest-environment jsdom
import './renderer-harness.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { parseDbIntent } from '../../src/lib/db-intents.ts';
import { validateFilePath } from '../../src/lib/path-utils.ts';
import { setupSqliteEnv, cleanupSqliteEnv } from './helpers/main-process-env.js';

vi.mock('electron', async () => {
    const { electronMainMock } = await import('./helpers/main-process-env.js');
    return electronMainMock({ browserWindowStub: true });
});

vi.mock('../../src/main/logging.ts', async () => {
    const { loggingMock } = await import('./helpers/logging-mock.js');
    return loggingMock();
});

import { DatabaseManager } from '../../src/main/database.ts';

const require = createRequire(import.meta.url);
const { createBrowserClient } = require('../../src/browserClient.js');

describe('db-intents.ts hardening', () => {
    it('treats empty items array as SELECT *', () => {
        expect(parseDbIntent({ op: 'select', table: 'projects', items: [] })).toEqual({
            sql: 'select * from projects',
            values: [],
            kind: 'select',
        });
    });

    it('rejects cross-op keys, array rows, non-string items, invalid ids, and extra clause keys', () => {
        expect(() => parseDbIntent({ op: 'insert', table: 'projects', row: ['a'] })).toThrow();
        expect(() => parseDbIntent({ op: 'insert', table: 'projects', row: { name: 'x' }, id: 1 })).toThrow();
        expect(() => parseDbIntent({ op: 'delete', table: 'projects', id: 1, row: { name: 'x' } })).toThrow();
        expect(() => parseDbIntent({ op: 'update', table: 'projects', row: { name: 'x' }, id: null })).toThrow();
        expect(() => parseDbIntent({ op: 'update', table: 'projects', row: { name: 'x' }, id: true })).toThrow();
        expect(() => parseDbIntent({ op: 'update', table: 'projects', row: { name: 'x' }, id: Number.NaN })).toThrow();
        expect(() => parseDbIntent({ op: 'delete', table: 'projects', id: false })).toThrow();
        expect(() => parseDbIntent({ op: 'select', table: 'projects', items: [123] })).toThrow();
        expect(() => parseDbIntent({ op: 'select', table: 'projects', where: 'bad' })).toThrow();
        expect(() => parseDbIntent({ op: 'select', table: 'projects', where: [{ col: 'id', op: '=', value: 1, extra: 2 }] })).toThrow();
        expect(() => parseDbIntent({ op: 'select', table: 'projects', order: ['id'] })).toThrow();
        expect(() => parseDbIntent({ op: 'select', table: 'projects', order: { col: 'id', dir: 'asc', extra: 1 } })).toThrow();
    });
});

describe('path-utils.ts symlink containment', () => {
    let tmpDir;
    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scratchjr-symlink-'));
    });
    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('rejects symlinks inside appRoot that resolve outside appRoot', () => {
        const appRoot = path.join(tmpDir, 'app');
        const outsideFile = path.join(tmpDir, 'secret.txt');
        fs.mkdirSync(appRoot);
        fs.writeFileSync(outsideFile, 'secret');
        const linkPath = path.join(appRoot, 'escape.txt');
        try {
            fs.symlinkSync(outsideFile, linkPath);
        } catch {
            // Skip if environment disallows symlink creation
            return;
        }
        expect(() => validateFilePath(appRoot, 'escape.txt')).toThrow(/symlink outside app folder/);
    });
});

describe('DatabaseManager hardening', () => {
    let tmpDir;
    let dbPath;
    let sqlJs;

    beforeEach(async () => {
        ({ tmpDir, dbPath, sqlJs } = await setupSqliteEnv('db-hardening-'));
    });

    afterEach(() => {
        cleanupSqliteEnv(tmpDir);
    });

    it('returns boolean from flushPendingSave and clears pending timer on close()', () => {
        vi.useFakeTimers();
        try {
            const mgr = new DatabaseManager(dbPath, undefined, sqlJs);
            expect(mgr.flushPendingSave()).toBe(false);
            mgr.savePending();
            expect(mgr.flushPendingSave()).toBe(true);
            expect(mgr.flushPendingSave()).toBe(false);

            const saveSpy = vi.spyOn(mgr, 'save');
            mgr.savePending();
            mgr.close();
            vi.advanceTimersByTime(500);
            expect(saveSpy).not.toHaveBeenCalled();
            saveSpy.mockRestore();
        } finally {
            vi.useRealTimers();
        }
    });

    it('fires constructor onCorruptionReset callback and quarantines corrupt DB before saving fresh DB', () => {
        fs.writeFileSync(dbPath, 'not a valid sqlite database');
        let resetFired = false;
        const mgr = new DatabaseManager(dbPath, undefined, sqlJs, {
            onCorruptionReset: () => { resetFired = true; },
        });
        expect(resetFired).toBe(true);
        const files = fs.readdirSync(tmpDir);
        const prefix = `${path.basename(dbPath)}.corrupt.`;
        expect(files.some((f) => f.startsWith(prefix))).toBe(true);
        mgr.close();
    });

    it('escapes LIKE wildcards in cleanProjectFiles so _ does not protect unrelated files', () => {
        const mgr = new DatabaseManager(dbPath, undefined, sqlJs);
        const mediaDir = path.join(tmpDir, 'media');
        mgr.setMediaDirectory(mediaDir);
        const b64 = Buffer.from('img').toString('base64');
        mgr.saveToProjectFiles('axb.png', b64);
        mgr.saveToProjectFiles('a_b.png', b64);
        mgr.stmt({
            stmt: 'INSERT INTO PROJECTS (NAME, JSON) VALUES (?, ?)',
            values: ['p', '{"asset":"axb.png"}'],
        });
        mgr.cleanProjectFiles('png');
        expect(fs.existsSync(path.join(mediaDir, 'axb.png'))).toBe(true);
        expect(fs.existsSync(path.join(mediaDir, 'a_b.png'))).toBe(false);
        mgr.close();
    });

    it('deduplicates concurrent migrateMediaToDisk calls', async () => {
        const mgr = new DatabaseManager(dbPath, undefined, sqlJs);
        mgr.setMediaDirectory(path.join(tmpDir, 'media'));
        mgr.stmt({
            stmt: 'INSERT INTO PROJECTFILES (MD5, CONTENTS) VALUES (?, ?)',
            values: ['one.png', Buffer.from('hello').toString('base64')],
        });
        const p1 = mgr.migrateMediaToDisk();
        const p2 = mgr.migrateMediaToDisk();
        expect(p1).toBe(p2);
        await Promise.all([p1, p2]);
        expect(mgr.query({ stmt: 'select count(*) as n from PROJECTFILES', values: [] })[0].n).toBe(0);
        mgr.close();
    });
});

describe('browserClient.js hardening', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('fails closed when navigator.locks request times out', async () => {
        vi.useFakeTimers();
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn(() => new Promise(() => {})),
            },
            configurable: true,
        });
        const client = createBrowserClient({ registerWindowListeners: false });
        const lockPromise = client.acquireWebLock();
        await vi.advanceTimersByTimeAsync(650);
        expect(await lockPromise).toBe(false);
    });

    it('enforces read-only mode on writes and media mutations when lock is not held', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb(null))),
            },
            configurable: true,
        });
        const idbPut = vi.fn(async () => {});
        const idbDelete = vi.fn(async () => {});
        class MockDb {
            run = vi.fn();
            exec() { return []; }
            export() { return new Uint8Array([1, 2, 3]); }
        }
        const client = createBrowserClient({
            idbGet: async () => null,
            idbPut,
            idbDelete,
            initSqlJs: async () => ({ Database: MockDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        expect(client.getState().hasExclusiveLock).toBe(false);

        const stmtRes = await client.browserHost.database_stmt({
            op: 'insert', table: 'projects', row: { name: 'Blocked' },
        });
        expect(stmtRes).toBe(-1);
        expect(await client.browserHost.io_setfile('a.png', 'YWJj')).toBeNull();
        expect(await client.browserHost.io_setmedia('YWJj', 'png')).toBeNull();
        expect(await client.browserHost.io_setmedianame('YWJj', 'a', 'png')).toBeNull();
        expect(await client.browserHost.io_remove('a.png')).toBe(false);
        expect(await client.browserHost.io_cleanassets('png')).toBe(false);
        expect(client.getMediaCache('a.png')).toBeNull();
        expect(idbPut).not.toHaveBeenCalled();
        expect(idbDelete).not.toHaveBeenCalled();
    });

    it('recovers from db_bytes_bak when PRAGMA integrity_check fails on db_bytes', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        const store = {
            'sqlite_db:db_bytes': new Uint8Array([1, 1, 1]),
            'sqlite_db:db_bytes_bak': new Uint8Array([2, 2, 2]),
        };
        class MockDb {
            constructor(bytes) {
                this.bytes = bytes;
            }
            run() {}
            exec(sql) {
                if (sql === 'PRAGMA integrity_check;') {
                    if (this.bytes && this.bytes[0] === 1) {
                        return [{ columns: ['integrity_check'], values: [['corrupt page 2']] }];
                    }
                    return [{ columns: ['integrity_check'], values: [['ok']] }];
                }
                return [];
            }
            export() { return this.bytes || new Uint8Array([3]); }
        }
        const client = createBrowserClient({
            idbGet: async (s, k) => store[`${s}:${k}`],
            idbPut: async (s, k, v) => { store[`${s}:${k}`] = v; },
            idbDelete: async (s, k) => { delete store[`${s}:${k}`]; },
            initSqlJs: async () => ({ Database: MockDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        expect(Object.keys(store).some((k) => k.startsWith('sqlite_db:db_bytes_corrupt_'))).toBe(true);
        expect(store['sqlite_db:db_bytes']).toEqual(new Uint8Array([2, 2, 2]));
        await client.triggerLeave();
    });

    it('switches to read-only mode on transient idbGet rejection so stored data is never overwritten', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        const idbPut = vi.fn(async () => {});
        class MockDb {
            run() {}
            exec() { return []; }
            export() { return new Uint8Array([9]); }
        }
        const client = createBrowserClient({
            idbGet: async () => { throw new Error('IDB transient error'); },
            idbPut,
            idbDelete: async () => {},
            initSqlJs: async () => ({ Database: MockDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        expect(client.getState().hasExclusiveLock).toBe(false);
        expect(idbPut).not.toHaveBeenCalled();
    });

    it('rejects traversal and external URLs in io_gettextresource and io_getAudioData', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false });
        const client = createBrowserClient({ registerWindowListeners: false });
        expect(await client.browserHost.io_gettextresource('../secret.txt')).toBe('');
        expect(await client.browserHost.io_gettextresource('https://evil.example/x')).toBe('');
        expect(await client.browserHost.io_getAudioData('../pop.mp3')).toBeNull();
        expect(await client.browserHost.io_getAudioData('settings.json')).toBeNull();
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('performs real garbage collection in io_cleanassets and rejects invalid exports', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        const media = {
            'used.png': 'AAAA',
            'orphan.png': 'BBBB',
        };
        class MockDb {
            run = vi.fn();
            exec(sql, vals) {
                if (sql.includes('FROM PROJECTFILES')) return [];
                if (sql.includes('FROM PROJECTS') && vals && vals[0] === '%used.png%') {
                    return [{ columns: ['ID'], values: [[1]] }];
                }
                return [];
            }
            export() { return new Uint8Array([1]); }
        }
        const client = createBrowserClient({
            idbGet: async (_s, k) => media[k],
            idbPut: async () => {},
            idbDelete: async (_s, k) => { delete media[k]; },
            idbGetAllKeys: async () => Object.keys(media),
            initSqlJs: async () => ({ Database: MockDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        expect(await client.browserHost.io_cleanassets('png')).toBe(true);
        expect(media['used.png']).toBe('AAAA');
        expect(media['orphan.png']).toBeUndefined();

        expect(await client.browserHost.sendExportedPng('data:image/jpeg;base64,YWJj', 'stage')).toBeNull();
        expect(await client.browserHost.sendExportedSjr('not-base64!', 'proj')).toBeNull();
        await client.triggerLeave();
    });
});

describe('hostClient.js, sw.js, tauriClient.js, and preload.ts hardening', () => {
    it('preload.ts exposes onDatabaseCorruptedReset and returns unsubscribe functions', () => {
        const preloadSrc = fs.readFileSync(path.resolve(__dirname, '../../src/preload.ts'), 'utf8');
        expect(preloadSrc).toContain('onDatabaseCorruptedReset:');
        expect(preloadSrc).toContain('ipcRenderer.removeListener(');
    });

    it('hostClient.js has double-load guard, checks isTauri first, and avoids origin substring matching', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../../src/hostClient.js'), 'utf8');
        expect(src).toContain('__scratchjrHostLoaded');
        expect(src).not.toContain("indexOf('tauri.localhost')");
        expect(src.indexOf('if (isTauri)')).toBeLessThan(src.indexOf('else if (window.scratchjr)'));
    });

    it('sw.js parses URL, checks same-origin, matches pathname, and requires basic response type', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../../src/app/sw.js'), 'utf8');
        expect(src).toContain('new URL(event.request.url)');
        expect(src).toContain('parsedUrl.origin !== self.location.origin');
        expect(src).toContain('STATIC_ASSET_REGEX.test(parsedUrl.pathname)');
        expect(src).toContain("networkResponse.type === 'basic'");
    });

    it('tauriClient.js blocks traversal/external fetch fallbacks', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../../src/tauriClient.js'), 'utf8');
        expect(src).toContain('function isSafeRelativeAppPath(');
        expect(src).toContain('%2e|%2f|%5c');
        expect(src).not.toContain('await fetch(filename)');
        expect(src).not.toContain('await fetch(cleanName)');
    });
});

describe('Fix Cycle 1 regressions', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('rejects %2e%2e encoded traversal in browserClient isSafeRelativeAppPath', async () => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false });
        const client = createBrowserClient({ registerWindowListeners: false });
        expect(await client.browserHost.io_gettextresource('%2e%2e/secret.txt')).toBe('');
        expect(await client.browserHost.io_gettextresource('a%5cb.txt')).toBe('');
        expect(await client.browserHost.io_gettextresource('a%2fb.txt')).toBe('');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('tauriClient rejects encoded traversal, non-audio extensions, HTML responses, and enforces audio MIME', async () => {
        const origTauri = window.__TAURI_INTERNALS__;
        window.__TAURI_INTERNALS__ = { invoke: vi.fn().mockResolvedValue(null) };
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        try {
            const TauriDesktopInterface = require('../../src/tauriClient.js');
            const tauri = new TauriDesktopInterface();

            expect(await tauri.io_gettextresource('%2e%2e/secret.txt')).toBe('');
            expect(await tauri.io_getAudioData('settings.json')).toBeNull();
            expect(await tauri.io_getAudioData('%2e%2e/pop.mp3')).toBeNull();
            expect(fetchSpy).not.toHaveBeenCalled();

            // HTML SPA fallback must be rejected
            fetchSpy.mockResolvedValueOnce({
                ok: true,
                headers: { get: () => 'text/html; charset=utf-8' },
                blob: async () => new Blob(['<html></html>'], { type: 'text/html' }),
            });
            fetchSpy.mockResolvedValueOnce({
                ok: false,
                headers: { get: () => 'text/plain' },
            });
            expect(await tauri.io_getAudioData('missing.mp3')).toBeNull();

            // Valid audio fetch must rewrite data URI MIME from allowlist, not blob.type
            fetchSpy.mockResolvedValueOnce({
                ok: true,
                headers: { get: () => 'application/octet-stream' },
                blob: async () => new Blob(['ID3'], { type: 'application/octet-stream' }),
            });
            const audioUri = await tauri.io_getAudioData('pop.mp3');
            expect(audioUri).toMatch(/^data:audio\/mp3;base64,/);
        } finally {
            window.__TAURI_INTERNALS__ = origTauri;
        }
    });

    it('acquireWebLock fails closed when navigator.locks.request rejects', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn(() => Promise.reject(new Error('locks denied'))),
            },
            configurable: true,
        });
        const client = createBrowserClient({ registerWindowListeners: false });
        expect(await client.acquireWebLock()).toBe(false);
    });

    it('treats empty PRAGMA integrity_check result as corrupt and enters read-only when db_bytes_bak read fails', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        const idbPut = vi.fn(async () => {});
        class EmptyPragmaDb {
            run() {}
            exec() { return []; }
            export() { return new Uint8Array([9]); }
        }
        const client = createBrowserClient({
            idbGet: async (_s, k) => {
                if (k === 'db_bytes') return new Uint8Array([1, 2, 3]);
                if (k === 'db_bytes_bak') throw new Error('bak read failed');
                return null;
            },
            idbPut,
            idbDelete: async () => {},
            initSqlJs: async () => ({ Database: EmptyPragmaDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        expect(client.getState().hasExclusiveLock).toBe(false);
        // Only the quarantine write may have been attempted; db_bytes must NOT be overwritten
        const dbBytesWrites = idbPut.mock.calls.filter((c) => c[1] === 'db_bytes');
        expect(dbBytesWrites).toHaveLength(0);
    });

    it('initDatabase settles cleanly when openOrRecover throws unexpectedly (no permanent hang)', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        class ThrowOnRunDb {
            run() { throw new Error('schema init boom'); }
            exec() { return [{ columns: ['integrity_check'], values: [['ok']] }]; }
            export() { return new Uint8Array([1]); }
        }
        const client = createBrowserClient({
            idbGet: async () => null,
            idbPut: async () => {},
            idbDelete: async () => {},
            initSqlJs: async () => ({ Database: ThrowOnRunDb }),
            registerWindowListeners: false,
        });
        await expect(client.initDatabase()).rejects.toThrow('schema init boom');
    });

    it('clears stale mediaCache and reloads db_bytes on bfcache restore', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        const store = { 'sqlite_db:db_bytes': new Uint8Array([1]) };
        class OkDb {
            constructor(bytes) { this.bytes = bytes; }
            run() {}
            exec(sql) {
                if (sql === 'PRAGMA integrity_check;') {
                    return [{ columns: ['integrity_check'], values: [['ok']] }];
                }
                return [];
            }
            export() { return this.bytes || new Uint8Array([1]); }
            close() {}
        }
        const client = createBrowserClient({
            idbGet: async (s, k) => store[`${s}:${k}`],
            idbPut: async (s, k, v) => { store[`${s}:${k}`] = v; },
            idbDelete: async (s, k) => { delete store[`${s}:${k}`]; },
            initSqlJs: async () => ({ Database: OkDb }),
            registerWindowListeners: false,
        });
        await client.initDatabase();
        client.putMediaCache('stale.png', 'OLD_DATA');
        expect(client.getMediaCache('stale.png')).toBe('OLD_DATA');

        await client.triggerLeave();
        store['sqlite_db:db_bytes'] = new Uint8Array([42]);
        expect(await client.triggerBfcacheRestore()).toBe(true);
        expect(client.getMediaCache('stale.png')).toBeNull();
        expect(client.getState().hasExclusiveLock).toBe(true);
        expect(client.getState().sqlDb.bytes).toEqual(new Uint8Array([42]));
        await client.triggerLeave();
    });

    it('rejects traversal names and updates mediaCache only after idbPut resolves', async () => {
        Object.defineProperty(navigator, 'locks', {
            value: {
                request: vi.fn((_name, _opts, cb) => Promise.resolve(cb({ name: 'lock' }))),
            },
            configurable: true,
        });
        let resolvePut;
        const idbPut = vi.fn((store) => {
            if (store === 'media_store') {
                return new Promise((res) => { resolvePut = res; });
            }
            return Promise.resolve();
        });
        const client = createBrowserClient({
            idbGet: async () => null,
            idbPut,
            idbDelete: async () => {},
            initSqlJs: async () => ({
                Database: class {
                    run() {}
                    exec() { return [{ columns: ['integrity_check'], values: [['ok']] }]; }
                    export() { return new Uint8Array([1]); }
                },
            }),
            registerWindowListeners: false,
        });
        await client.initDatabase();

        expect(await client.browserHost.io_setfile('../bad.png', 'YWJj')).toBeNull();
        expect(await client.browserHost.io_remove('../bad.png')).toBe(false);

        const p = client.browserHost.io_setfile('good.png', 'YWJj');
        expect(client.getMediaCache('good.png')).toBeNull();
        resolvePut();
        expect(await p).toBe('good.png');
        expect(client.getMediaCache('good.png')).toBe('YWJj');
    });

    it('electronClient returns unsubscribe handles for all 7 event listeners', () => {
        const unsub = () => {};
        const origScratchjr = window.scratchjr;
        window.scratchjr = {
            onAppClose: vi.fn(() => unsub),
            onDatabaseRestored: vi.fn(() => unsub),
            onDatabaseCorruptedReset: vi.fn(() => unsub),
            onKeyboardShortcut: vi.fn(() => unsub),
            onImportProjectRequest: vi.fn(() => unsub),
            onExportProjectRequest: vi.fn(() => unsub),
            onExportStageRequest: vi.fn(() => unsub),
        };
        try {
            const ElectronDesktopInterface = require('../../src/electronClient.js');
            const inst = new ElectronDesktopInterface();
            const cb = () => {};
            expect(inst.onAppClose(cb)).toBe(unsub);
            expect(inst.onDatabaseRestored(cb)).toBe(unsub);
            expect(inst.onDatabaseCorruptedReset(cb)).toBe(unsub);
            expect(inst.onKeyboardShortcut(cb)).toBe(unsub);
            expect(inst.onImportProjectRequest(cb)).toBe(unsub);
            expect(inst.onExportProjectRequest(cb)).toBe(unsub);
            expect(inst.onExportStageRequest(cb)).toBe(unsub);
        } finally {
            window.scratchjr = origScratchjr;
        }
    });
});
