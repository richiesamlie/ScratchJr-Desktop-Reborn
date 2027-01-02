/**
 * IPC handlers module for ScratchJr Desktop.
 *
 * Registers all ipcMain.handle/ipcMain.on handlers for the renderer bridge.
 * Each handler receives its dependencies via the register() function.
 */

import fs from 'fs';
import path from 'path';
import { app, dialog, ipcMain, BrowserWindow, IpcMainInvokeEvent, IpcMainEvent } from 'electron';
import {
    debugLog
} from './logging';
import { parseDbIntent } from '../lib/db-intents';
import type { ScratchJRDataStore } from './data-store';

/**
 * Distinct failure codes for the legacy numeric statement protocol.
 * Success stays >= 0 (rowid / changes); every failure mode gets its own
 * negative code so the renderer can tell them apart and log the reason.
 */
export const DB_ERRORS = {
    DB_CLOSED: -1,
    INTENT_REJECTED: -2,
    SQL_ERROR: -3,
} as const;
const MAX_EXPORT_BYTES = 50 * 1024 * 1024;
const MAX_EXPORT_BASE64_LEN = Math.ceil(MAX_EXPORT_BYTES / 3) * 4 + 4;
const WINDOWS_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const AUDIO_MIME_BY_EXT: Record<string, string> = {
    '.mp3': 'audio/mp3',
    '.wav': 'audio/wav',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/mp4',
};

function sanitizeExportFilename(rawName: string | undefined, defaultBase: string, ext: string): string {
    const cleaned = String(rawName || '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x1f\x7f]/g, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .trim()
        .replace(/^[.\s]+|[.\s]+$/g, '');
    const extDot = ext.startsWith('.') ? ext : `.${ext}`;
    let base = cleaned || defaultBase;
    if (base.toLowerCase().endsWith(extDot.toLowerCase())) {
        base = base.slice(0, -extDot.length).trim().replace(/^[.\s]+|[.\s]+$/g, '') || defaultBase;
    }
    const stem = base.split('.')[0];
    if (WINDOWS_RESERVED_NAMES.test(stem)) {
        base = `_${base}`;
    }
    return `${base}${extDot}`;
}

function decodeBoundedBase64(raw: string): Buffer | null {
    if (typeof raw !== 'string') return null;
    const chunks: string[] = [];
    let nonWsLen = 0;
    for (let i = 0; i < raw.length; i++) {
        const ch = raw.charCodeAt(i);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 12 || ch === 11) {
            continue;
        }
        nonWsLen++;
        if (nonWsLen > MAX_EXPORT_BASE64_LEN) return null;
        chunks.push(raw.charAt(i));
    }
    if (nonWsLen === 0 || nonWsLen % 4 !== 0) return null;
    const compact = chunks.join('');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) return null;
    const buf = Buffer.from(compact, 'base64');
    if (buf.length > MAX_EXPORT_BYTES) return null;
    return buf;
}

function parseCliLang(argv: string[]): string | null {
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith('--lang=')) {
            const val = arg.slice('--lang='.length).trim();
            return val || null;
        }
        if (arg === '--lang') {
            const next = argv[i + 1];
            if (next && !next.startsWith('-')) {
                const val = next.trim();
                return val || null;
            }
            return null;
        }
    }
    return null;
}

const cliLang = parseCliLang(process.argv);

export function register(getDataStore: () => ScratchJRDataStore, getWindow: () => BrowserWindow | null): void {
    ipcMain.handle('io_getLang', () => cliLang);

    ipcMain.handle('io_cleanassets', (_event: IpcMainInvokeEvent, fileType: string) => {
        try {
            const dataStore = getDataStore();
            const db = dataStore.databaseManager;
            if (!db) return false;
            db.cleanProjectFiles(fileType);
            return true;
        } catch (err) {
            debugLog('cleanAssets error:', err);
            return false;
        }
    });

    ipcMain.handle('io_setfile', (_event: IpcMainInvokeEvent, arg: { name: string; contents: string }) => {
        try {
            const db = getDataStore().databaseManager;
            if (!db) return false;
            if (db.saveToProjectFiles(arg.name, arg.contents)) {
                return arg.name;
            }
            return -1;
        } catch (e) {
            debugLog('io_setfile error:', e);
            return false;
        }
    });

    // io_getfile and io_getmedia read the same project media payload.
    const readProjectMedia = async (_event: IpcMainInvokeEvent, name: string): Promise<string | null> => {
        try {
            const db = getDataStore().databaseManager;
            if (!db) return null;
            return await db.readProjectFile(name);
        } catch (e) {
            debugLog('io_getfile/io_getmedia error:', e);
            return null;
        }
    };
    ipcMain.handle('io_getfile', readProjectMedia);
    ipcMain.handle('io_getmedia', readProjectMedia);

    ipcMain.handle('io_setmedia', (_event: IpcMainInvokeEvent, base64ContentStr: string, ext: string) => {
        try {
            const dataStore = getDataStore();
            const cleanData = typeof base64ContentStr === 'string' && base64ContentStr.includes(',')
                ? base64ContentStr.slice(base64ContentStr.indexOf(',') + 1)
                : base64ContentStr;
            const filename = `${dataStore.getMD5(cleanData)}.${ext}`;
            const db = dataStore.databaseManager;
            if (!db) return null;
            return db.saveToProjectFiles(filename, cleanData) ? filename : null;
        } catch (e) {
            debugLog('io_setmedia error:', e);
            return null;
        }
    });

    ipcMain.handle('io_setmedianame', (_event: IpcMainInvokeEvent, encodedData: string, key: string, ext: string) => {
        try {
            const suffix = `.${ext}`;
            const filename = String(key).toLowerCase().endsWith(suffix.toLowerCase()) ? key : `${key}${suffix}`;
            const db = getDataStore().databaseManager;
            if (!db) return null;
            const cleanData = typeof encodedData === 'string' && encodedData.includes(',')
                ? encodedData.slice(encodedData.indexOf(',') + 1)
                : encodedData;
            return db.saveToProjectFiles(filename, cleanData) ? filename : null;
        } catch (e) {
            debugLog('io_setmedianame error:', e);
            return null;
        }
    });

    ipcMain.handle('io_getsettings', () => {
        try {
            const documents = app.getPath('documents');
            return `${path.join(documents, 'ScratchJR')},false,YES,YES`;
        } catch (e) {
            debugLog('io_getsettings', e);
            return null;
        }
    });

    ipcMain.handle('io_getmd5', (_event: IpcMainInvokeEvent, data: string) => {
        try {
            return getDataStore().getMD5(data);
        } catch (e) {
            debugLog('io_getmd5', e);
            return null;
        }
    });

    ipcMain.handle('io_remove', (_event: IpcMainInvokeEvent, filename: string) => {
        try {
            const db = getDataStore().databaseManager;
            if (!db) return false;
            return db.removeProjectFile(filename);
        } catch (e) {
            debugLog('io_remove error:', e);
            return false;
        }
    });

    ipcMain.handle('io_gettextresource', (_event: IpcMainInvokeEvent, filename: string) => {
        try {
            const filePath = getDataStore().safeGetFilenameInAppDirectory(filename, true);
            if (filePath) {
                return fs.readFileSync(filePath, 'utf8');
            }
            debugLog('io_gettextresource: File could not be resolved.', filename);
            return null;
        } catch (e) {
            debugLog('io_gettextresource error:', filename, e);
            return null;
        }
    });

    ipcMain.handle('io_getAudioData', async (_event: IpcMainInvokeEvent, audioName: string) => {
        try {
            if (typeof audioName !== 'string' || !audioName.trim()) return null;
            const extension = path.extname(audioName).toLowerCase();
            const mime = AUDIO_MIME_BY_EXT[extension];
            if (!mime) return null;

            const dataStore = getDataStore();
            // Check bundled sounds/ first, then appRoot/, then user media DB/disk
            let filePath = dataStore.safeGetFilenameInAppDirectory('sounds/' + audioName, false);
            if (!filePath) {
                filePath = dataStore.safeGetFilenameInAppDirectory(audioName, false);
            }
            if (!filePath) {
                const db = dataStore.databaseManager;
                const projectDBFile = db ? await db.readProjectFile(audioName) : null;
                if (!projectDBFile) return null;
                if (projectDBFile.startsWith('data:audio/')) return projectDBFile;
                const cleanB64 = projectDBFile.includes(',')
                    ? projectDBFile.slice(projectDBFile.indexOf(',') + 1)
                    : projectDBFile;
                return `data:${mime};base64,${cleanB64}`;
            }
            const data = fs.readFileSync(filePath);
            if (!data) {
                return null;
            }
            return `data:${mime};base64,${Buffer.from(data).toString('base64')}`;
        } catch (e) {
            debugLog('io_getAudioData error:', audioName, e);
            return null;
        }
    });

    ipcMain.handle('database_stmt', (_event: IpcMainInvokeEvent, raw: unknown) => {
        let intent: ReturnType<typeof parseDbIntent>;
        try {
            // Renderer sends a structured intent; SQL is composed here from
            // allowlisted tables/columns only. No renderer SQL text exists.
            const rawObj = typeof raw === 'string' ? JSON.parse(raw) : raw;
            intent = parseDbIntent(rawObj);
            if (intent.kind !== 'write') throw new Error('database_stmt only accepts write ops');
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            debugLog('database_stmt blocked (' + DB_ERRORS.INTENT_REJECTED + '):', message);
            return DB_ERRORS.INTENT_REJECTED;
        }

        try {
            const dataStore = getDataStore();
            const db = dataStore?.databaseManager;
            if (!db || !db.isOpen()) {
                debugLog('database_stmt called but database is not open');
                return DB_ERRORS.DB_CLOSED;
            }
            const result = db.stmt({ stmt: intent.sql, values: intent.values as Array<string | number | boolean | null> });
            if (result < 0) {
                return result === DB_ERRORS.DB_CLOSED ? DB_ERRORS.DB_CLOSED : DB_ERRORS.SQL_ERROR;
            }
            // Only persist to disk if the statement succeeded
            db.savePending();
            return result;
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            debugLog('database_stmt SQL error (' + DB_ERRORS.SQL_ERROR + '):', message);
            return DB_ERRORS.SQL_ERROR;
        }
    });

    ipcMain.handle('database_query', (_event: IpcMainInvokeEvent, raw: unknown) => {
        try {
            const rawObj = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const intent = parseDbIntent(rawObj);
            if (intent.kind !== 'select') throw new Error('database_query only accepts select ops');
            const dataStore = getDataStore();
            const db = dataStore?.databaseManager;
            if (!db || !db.isOpen()) {
                debugLog('database_query called but database is not open');
                return '[]';
            }
            const rows = db.query({ stmt: intent.sql, values: intent.values as Array<string | number | boolean | null> }).map((row) => {
                const normalized: Record<string, unknown> = {};
                for (const [k, v] of Object.entries(row)) {
                    normalized[k.toLowerCase()] = v;
                }
                return normalized;
            });
            return JSON.stringify(rows);
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            debugLog('database_query blocked:', message);
            return '[]';
        }
    });

    // ---- Project (.sjr) export ----
    ipcMain.handle('save-sjr-file', async (_event: IpcMainInvokeEvent, arg: { dataB64: string; suggestedName: string }) => {
        try {
            if (!arg?.dataB64) return null;
            const bytes = decodeBoundedBase64(arg.dataB64);
            if (!bytes) return null;
            const defaultPath = sanitizeExportFilename(arg.suggestedName, 'project', '.sjr');
            const win = getWindow();
            const dialogOptions = {
                defaultPath,
                filters: [{ name: 'ScratchJr project', extensions: ['sjr'] }],
            };
            const res = win
                ? await dialog.showSaveDialog(win, dialogOptions)
                : await dialog.showSaveDialog(dialogOptions);
            if (res.canceled || !res.filePath) return null;
            await fs.promises.writeFile(res.filePath, bytes);
            debugLog('project exported:', res.filePath);
            return res.filePath;
        } catch (e) {
            debugLog('save-sjr-file failed:', e);
            return null;
        }
    });
    // ---- Stage image export ----
    ipcMain.handle('save-stage-png', async (_event: IpcMainInvokeEvent, arg: { dataUrl: string; suggestedName: string }) => {
        try {
            const m = /^data:image\/png;base64,([\s\S]+)$/.exec(arg?.dataUrl ?? '');
            if (!m) return null;
            const bytes = decodeBoundedBase64(m[1]);
            if (!bytes) return null;
            const defaultPath = sanitizeExportFilename(arg.suggestedName, 'stage', '.png');
            const win = getWindow();
            const dialogOptions = {
                defaultPath,
                filters: [{ name: 'PNG image', extensions: ['png'] }],
            };
            const res = win
                ? await dialog.showSaveDialog(win, dialogOptions)
                : await dialog.showSaveDialog(dialogOptions);
            if (res.canceled || !res.filePath) return null;
            await fs.promises.writeFile(res.filePath, bytes);
            debugLog('stage exported:', res.filePath);
            return res.filePath;
        } catch (e) {
            debugLog('save-stage-png failed:', e);
            return null;
        }
    });
    ipcMain.on('app-closed-acked', (_event: IpcMainEvent) => {
        const dataStore = getDataStore();
        if (dataStore.databaseManager) {
            if (!dataStore.databaseManager.flushPendingSave()) {
                dataStore.databaseManager.save();
            }
            dataStore.databaseManager.close();
        }

        const { saveWindowState, destroyWindow } = require('./window-lifecycle');
        saveWindowState();
        destroyWindow();
        app.exit();
    });
}
