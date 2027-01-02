/**
 * Data store module for ScratchJr Desktop.
 *
 * Manages project file storage, media cache, path validation,
 * and database lifecycle coordination.
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { app, dialog, BrowserWindow } from 'electron';
import { debugLog } from './logging';
import { DatabaseManager } from './database';
import { validateFilePath } from '../lib/path-utils';

export class ScratchJRDataStore {

    electronBrowserWindow: BrowserWindow | null;
    databaseManager: DatabaseManager | null = null;
    private _dbInitPromise: Promise<DatabaseManager> | null = null;
    pendingDbRecovery: 'restored' | 'reset' | null = null;

    constructor(electronBrowserWindow: BrowserWindow | null) {
        this.electronBrowserWindow = electronBrowserWindow;
    }

    getMD5(data: string | Buffer): string {
        return crypto.createHash('md5').update(data).digest('hex');
    }

    private notifyDbRecovery(kind: 'restored' | 'reset'): void {
        if (this.electronBrowserWindow && !this.electronBrowserWindow.isDestroyed()) {
            this.pendingDbRecovery = null;
            if (kind === 'restored') {
                this.electronBrowserWindow.webContents.send('databaseRestored', {});
            } else {
                this.electronBrowserWindow.webContents.send('databaseCorruptedReset', {});
                dialog.showMessageBox(
                    this.electronBrowserWindow,
                    {
                        type: 'warning',
                        buttons: ['OK'],
                        title: 'Database Reset',
                        message: 'The ScratchJr database and backup were unreadable or corrupted. A fresh project store has been created.'
                    }
                );
            }
        } else {
            this.pendingDbRecovery = kind;
        }
    }

    flushPendingDbRecovery(): void {
        const pending = this.pendingDbRecovery;
        if (!pending) return;
        // Clear first to prevent reload loops if the renderer reloads on event receipt
        this.pendingDbRecovery = null;
        this.notifyDbRecovery(pending);
    }

    private createDbCallbacks() {
        return {
            onAutoRecovery: () => {
                this.notifyDbRecovery('restored');
            },
            onCorruptionReset: () => {
                this.notifyDbRecovery('reset');
            },
        };
    }

    async getDatabaseManager(): Promise<DatabaseManager> {
        if (!this.databaseManager) {
            if (!this._dbInitPromise) {
                const scratchFolder = ScratchJRDataStore.getScratchJRFolder();
                const scratchDBPath = path.join(scratchFolder, 'scratchjr.sqllite');
                const callbacks = this.createDbCallbacks();
                this._dbInitPromise = DatabaseManager.initialize(scratchDBPath, undefined, callbacks)
                    .then((db) => {
                        this.databaseManager = db;
                        this.finishInit(db);
                        return db;
                    });
            }
            return await this._dbInitPromise;
        }
        return this.databaseManager;
    }

    /** Shared post-init wiring: media dir, migration, recovery notification */
    private finishInit(db: DatabaseManager): void {
        try {
            db.setMediaDirectory(path.join(ScratchJRDataStore.getScratchJRFolder(), 'media'));
            // Fire-and-forget one-time upgrade of legacy in-DB media rows.
            void db.migrateMediaToDisk();
        } catch (e) {
            debugLog('media directory setup failed — staying on DB-backed media:', e);
        }
        // Keep recovery callbacks wired for post-init open()/recover calls too
        const callbacks = this.createDbCallbacks();
        db.onAutoRecovery = callbacks.onAutoRecovery;
        db.onCorruptionReset = callbacks.onCorruptionReset;
    }

    hasRestoreDatabase(): boolean {
        const scratchFolder = ScratchJRDataStore.getScratchJRFolder();
        const scratchRestoreDB = path.join(scratchFolder, 'scratchjr.sqllite.restore');
        return fs.existsSync(scratchRestoreDB);
    }

    async restoreProjects(): Promise<void> {
        const scratchFolder = ScratchJRDataStore.getScratchJRFolder();
        const scratchDBPath = path.join(scratchFolder, 'scratchjr.sqllite');
        const scratchRestoreDB = path.join(scratchFolder, 'scratchjr.sqllite.restore');

        if (fs.existsSync(scratchRestoreDB)) {
            if (this.databaseManager) {
                this.databaseManager.flushPendingSave();
                this.databaseManager.close();
            }
            const callbacks = this.createDbCallbacks();
            const restored = await DatabaseManager.initialize(scratchDBPath, scratchRestoreDB, callbacks);
            this.databaseManager = restored;
            this._dbInitPromise = Promise.resolve(restored);
            this.finishInit(restored);

            if (this.electronBrowserWindow && !this.electronBrowserWindow.isDestroyed()) {
                this.electronBrowserWindow.webContents.send('databaseRestored', {});

                dialog.showMessageBox(
                    this.electronBrowserWindow,
                    {
                        type: 'info',
                        buttons: ['OK'],
                        title: 'Database Restored',
                        message: 'The database has been restored'
                    }
                );
            }

        } else {
            dialog.showErrorBox('Database Restored', 'The database not been restored.  Could not find file: ' + scratchRestoreDB);
        }
    }

    static getScratchJRFolder(): string {
        const documents = app.getPath('documents');
        if (!documents) throw new Error('could not get documents folder');

        const scratchJRPath = path.join(documents, 'ScratchJR');
        this.ensureDir(scratchJRPath);
        return scratchJRPath;
    }

    static ensureDir(filePath: string): void {
        fs.mkdirSync(filePath, { recursive: true });
    }

    safeGetFilenameInAppDirectory(file: string, warnIfNotPresent?: boolean): string | null {
        if (!file || file === '') throw new Error('File cannot be null or empty');

        // __dirname in compiled output is build/main/.
        // App root: build/main/ -> build/ -> <root>/ -> src/app/
        const appRoot = path.join(__dirname, '..', '..', 'src', 'app');

        // Resolves and rejects traversal / root-relative escapes (see lib/path-utils)
        const filePath = validateFilePath(appRoot, file);

        if (fs.existsSync(filePath)) {
            return filePath;
        }

        if (warnIfNotPresent) debugLog('safeGetFilenameInAppDirectory: file does not exist.', file, filePath);

        return null;
    }
}
