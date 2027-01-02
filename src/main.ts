//
//  main.ts  - Orchestrator for ScratchJr Desktop main process.
//
//  Wires together the modular components:
//    - logging.ts: structured logging and debug flags
//    - database.ts: SQL.js database lifecycle
//    - data-store.ts: project file storage and media cache
//    - window-lifecycle.ts: BrowserWindow, security, navigation
//    - ipc-handlers.ts: all IPC channels between main and renderer

import { app, Menu, MenuItemConstructorOptions, dialog } from 'electron';
import { logFile, debugLog } from './main/logging';
import { ScratchJRDataStore } from './main/data-store';
import { createWindow, getWindow } from './main/window-lifecycle';
import * as ipcHandlers from './main/ipc-handlers';
import { checkForUpdate, openExternalUrl, isUpdateCheckDisabled } from './main/updater';

let dataStore: ScratchJRDataStore | undefined;

/** Shared crash path: record, best-effort save, exit(1). */
function flushSaveAndExit (type: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    const stack = (err as Error)?.stack;
    const entry = JSON.stringify({ ts: new Date().toISOString(), type, message, stack });
    logFile.write(entry + '\n');
    process.stdout.write(entry + '\n');
    try {
        if (dataStore && dataStore.databaseManager) {
            if (!dataStore.databaseManager.flushPendingSave()) {
                dataStore.databaseManager.save();
            }
        }
    } catch (_) { /* best-effort save */ }
    logFile.end(() => process.exit(1));
}

// Register crash handlers (must happen before any other code runs)
process.on('uncaughtException', (err: Error & { stack?: string }) => {
    flushSaveAndExit('uncaughtException', err);
});
process.on('unhandledRejection', (reason: unknown) => {
    flushSaveAndExit('unhandledRejection', reason);
});

// Register IPC handlers (they use lazy getters so dataStore doesn't need to exist yet)
ipcHandlers.register(() => dataStore as ScratchJRDataStore, getWindow);

/** Check for updates and show a native dialog with the result.
 *  Silent unless announceUpToDate — the launch-time check must not nag. */
async function showUpdateCheck(announceUpToDate = false): Promise<void> {
    if (isUpdateCheckDisabled()) {
        if (announceUpToDate) {
            const win = getWindow();
            dialog.showMessageBox(win!, {
                type: 'info',
                buttons: ['OK'],
                title: 'Update Check Disabled',
                message: 'Automatic and manual updates are disabled by the system administrator.',
            });
        }
        return;
    }
    const win = getWindow();
    const info = await checkForUpdate();
    if (info.available) {
        const result = dialog.showMessageBoxSync(win!, {
            type: 'info',
            buttons: ['Download', 'View Release', 'Cancel'],
            defaultId: 0,
            title: 'Update Available',
            message: `A new version is available: v${info.latestVersion}`,
            detail: `You are currently running v${info.currentVersion}.

${info.releaseNotes ? info.releaseNotes.slice(0, 500) : ''}`,
        });
        if (result === 0) {
            openExternalUrl(info.downloadUrl);
        } else if (result === 1) {
            openExternalUrl(info.releasePageUrl);
        }
    } else if (info.error && announceUpToDate) {
        dialog.showMessageBox(win!, {
            type: 'warning',
            buttons: ['View Releases', 'OK'],
            defaultId: 0,
            title: 'Update Check',
            message: info.error,
        }).then(({ response }) => {
            if (response === 0) {
                openExternalUrl(info.releasePageUrl);
            }
        });
    } else if (announceUpToDate) {
        dialog.showMessageBox(win!, {
            type: 'info',
            buttons: ['OK'],
            title: 'No Updates Available',
            message: `You are running the latest version (v${info.currentVersion}).`,
        });
    }
}

// App lifecycle
app.whenReady().then(async () => {
    dataStore = new ScratchJRDataStore(null);
    await dataStore.getDatabaseManager();
    debugLog('Database eagerly initialized');

    const mainWin = createWindow(dataStore);
    mainWin.webContents.once('did-finish-load', () => {
        dataStore?.flushPendingDbRecovery();
    });

    const fsMenu: MenuItemConstructorOptions[] = [
        {
            label: 'Toggle full screen',
            click: () => { const w = getWindow(); if (w) w.setFullScreen(!w.isFullScreen()); },
            accelerator: 'CmdOrCtrl+f'
        },
    ];
    if (dataStore.hasRestoreDatabase()) {
        fsMenu.push({ label: 'Restore projects', click: () => dataStore!.restoreProjects() });
    }
    fsMenu.push({
        label: 'Import Project (.sjr)...',
        accelerator: 'CmdOrCtrl+O',
        click: () => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('import-project-request'); },
    });
    fsMenu.push({
        label: 'Export Project (.sjr)...',
        click: () => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('export-project-request'); },
    });
    fsMenu.push({
        label: 'Export Stage as PNG...',
        click: () => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('export-stage-request'); },
    });
    fsMenu.push({ type: 'separator' });
    if (!isUpdateCheckDisabled()) {
        fsMenu.push({
            label: 'Check for Updates...',
            click: () => { showUpdateCheck(true); },
        });
    }
    fsMenu.push({ role: 'quit' });

    const template: MenuItemConstructorOptions[] = [
        {
            label: 'File',
            submenu: fsMenu,
        },
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);

    // Auto-check for updates on launch (fire-and-forget, 3s delay to not slow startup)
    if (!isUpdateCheckDisabled()) {
        setTimeout(() => {
            showUpdateCheck();
        }, 3000);
    }
});

app.on('window-all-closed', () => {
    app.quit();
});

app.on('activate', () => {
    if (getWindow() === null && dataStore) {
        createWindow(dataStore);
    }
});
