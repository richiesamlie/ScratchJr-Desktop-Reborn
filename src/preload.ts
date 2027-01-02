/**
 * Preload script for ScratchJr Desktop.
 *
 * Runs in an isolated context with access to Node.js APIs.
 * Exposes a minimal bridge API to the renderer via contextBridge.
 * This is the ONLY file that should require('electron') in the renderer process.
 */

import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { DbIntent } from './lib/db-intents';

// Disable zoom (must happen in preload since it requires webFrame)
webFrame.setVisualZoomLevelLimits(1, 1);

/**
 * ScratchJr bridge API exposed to renderer as window.scratchjr
 *
 * All request/response channels use invoke (async).
 * Fire-and-forget channels use send.
 * Event listeners use on.
 */
contextBridge.exposeInMainWorld('scratchjr', {

    // ---- Database ----
    database_stmt: (intent: DbIntent | string) => ipcRenderer.invoke('database_stmt', intent),
    database_query: (intent: DbIntent | string) => ipcRenderer.invoke('database_query', intent),

    // ---- Settings & Resources ----
    io_getsettings: () => ipcRenderer.invoke('io_getsettings', null),
    io_gettextresource: (filename: string) => ipcRenderer.invoke('io_gettextresource', filename),
    io_getLang: () => ipcRenderer.invoke('io_getLang'),

    // ---- File I/O ----
    io_setfile: (name: string, contents: string) => ipcRenderer.invoke('io_setfile', { name, contents }),
    io_getfile: (str: string) => ipcRenderer.invoke('io_getfile', str),
    io_remove: (str: string) => ipcRenderer.invoke('io_remove', str),
    io_cleanassets: (str: string) => ipcRenderer.invoke('io_cleanassets', str),
    io_getmd5: (str: string) => ipcRenderer.invoke('io_getmd5', str),

    // ---- Media I/O ----
    io_getmedia: (file: string) => ipcRenderer.invoke('io_getmedia', file),
    io_setmedia: (str: string, ext: string) => ipcRenderer.invoke('io_setmedia', str, ext),
    io_setmedianame: (str: string, name: string, ext: string) => ipcRenderer.invoke('io_setmedianame', str, name, ext),
    io_getAudioData: (name: string) => ipcRenderer.invoke('io_getAudioData', name),

    // ---- Lifecycle (fire-and-forget) ----
    sendAppClosedAcked: () => ipcRenderer.send('app-closed-acked'),

    // ---- Stage image export & project import ----
    onImportProjectRequest: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('import-project-request', handler);
        return () => ipcRenderer.removeListener('import-project-request', handler);
    },
    onExportProjectRequest: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('export-project-request', handler);
        return () => ipcRenderer.removeListener('export-project-request', handler);
    },
    sendExportedSjr: (dataB64: string, suggestedName: string) =>
        ipcRenderer.invoke('save-sjr-file', { dataB64, suggestedName }),
    onExportStageRequest: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('export-stage-request', handler);
        return () => ipcRenderer.removeListener('export-stage-request', handler);
    },
    sendExportedPng: (dataUrl: string, suggestedName: string) =>
        ipcRenderer.invoke('save-stage-png', { dataUrl, suggestedName }),

    // ---- Event listeners (main → renderer push) ----
    onDatabaseRestored: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('databaseRestored', handler);
        return () => ipcRenderer.removeListener('databaseRestored', handler);
    },
    onDatabaseCorruptedReset: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('databaseCorruptedReset', handler);
        return () => ipcRenderer.removeListener('databaseCorruptedReset', handler);
    },
    onKeyboardShortcut: (callback: (action: string) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
        ipcRenderer.on('keyboard-shortcut', handler);
        return () => ipcRenderer.removeListener('keyboard-shortcut', handler);
    },
    onAppClose: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('app-close', handler);
        return () => ipcRenderer.removeListener('app-close', handler);
    },
});
