/**
 * Ambient globals injected by the host environment (Electron preload,
 * Android WebView bridge, iOS webview). Populated at runtime; this file
 * just tells TypeScript they exist.
 */

interface AndroidInterfaceStatic {
    database_stmt(jsonStr: string): string;
    database_query(jsonStr: string): string;
    audio_play(url: string, volume: number): number | null;
    audio_stop(handle: number): void;
    audio_isplaying(handle: number): boolean;
    audio_sndfxwithvolume(name: string, volume: number): void;
    scratchjr_getgettingstartedvideopath(): string;
    notifySplashDone(): void;
    notifyDoneLoading(): void;
    scratchjr_setsoftkeyboardscrolllocation(x: number, y: number): void;
    scratchjr_forceShowKeyboard(): void;
    scratchjr_forceHideKeyboard(): void;
    notifyEditorDoneLoading(): void;
    scratchjr_has_multiple_cameras(): boolean;
    scratchjr_setcamerafeed(url: string, callback?: unknown): void;
    scratchjr_stopcamerafeed(): void;
    scratchjr_getcamera(callback?: unknown): void;
    // Filled in as more call sites are typed
    [key: string]: unknown;
}

declare const AndroidInterface: AndroidInterfaceStatic;

// webhost.js registers its JS host-method surface here; PlatformBridge's
// waitForInterface Proxy prefers these over the native interface.
interface Window {
    __androidHost?: Record<string, unknown>;
    __TAURI_INTERNALS__?: {
        invoke(cmd: string, args?: Record<string, unknown>): Promise<any>;
    };
    __TAURI__?: {
        core?: {
            invoke(cmd: string, args?: Record<string, unknown>): Promise<any>;
        };
        event?: {
            listen(event: string, handler: (event: { payload: unknown }) => void): Promise<() => void>;
        };
    };
}

declare class WebKitCSSMatrix {
    m11: number; m12: number; m13: number; m14: number;
    m21: number; m22: number; m23: number; m24: number;
    m31: number; m32: number; m33: number; m34: number;
    m41: number; m42: number; m43: number; m44: number;
    constructor(init?: string);
}

/**
 * The `window.scratchjr` bridge (ElectronDesktopInterface in electronClient.js).
 * Exposed via contextBridge.exposeInMainWorld in preload.js.
 * Async methods resolve with the JSON/text payload from the main process.
 */

/**
 * Channels exposed by preload.ts on window.scratchjr.
 * Keep in sync with src/preload.ts — this is exactly that object's shape.
 */
interface IpcBridge {
    // ---- Database ----
    database_stmt(intent: DbWriteIntent | string): Promise<unknown>;
    database_query(intent: DbSelectIntent | string): Promise<unknown>;
    database_flush?(): Promise<unknown>;

    // ---- Settings & Resources ----
    io_getsettings(): Promise<string>;
    io_gettextresource(filename: string): Promise<string>;
    io_getLang(): Promise<string | null>;

    // ---- File I/O ----
    io_setfile(name: string, contents: string): Promise<unknown>;
    io_getfile(str: string): Promise<string>;
    io_remove(str: string): Promise<unknown>;
    io_cleanassets(str: string): Promise<unknown>;
    io_getmd5(str: string): Promise<string | null>;

    // ---- Media I/O ----
    io_getmedia(file: string): Promise<string>;
    io_setmedia(str: string, ext: string): Promise<unknown>;
    io_setmedianame(str: string, name: string, ext: string): Promise<unknown>;
    io_getAudioData(name: string): Promise<string | null>;

    // ---- Lifecycle (fire-and-forget) ----
    sendAppClosedAcked(): void;

    // ---- Stage image export & project import ----
    onImportProjectRequest?(callback: () => void): void | (() => void);
    importProjectRequestCallback?: () => void;
    onExportProjectRequest(callback: () => void): void | (() => void);
    /** Resolves with the saved file path, or null when cancelled/failed */
    sendExportedSjr(dataB64: string, suggestedName: string): Promise<string | null>;
    onExportStageRequest(callback: () => void): void | (() => void);
    /** Resolves with the saved file path, or null when cancelled/failed */
    sendExportedPng(dataUrl: string, suggestedName: string): Promise<string | null>;

    // ---- Event listeners (main → renderer push) ----
    onDatabaseRestored(callback: () => void): void | (() => void);
    onDatabaseCorruptedReset?(callback: () => void): void | (() => void);
    onKeyboardShortcut(callback: (action: string) => void): void | (() => void);
    onAppClose(callback: () => void): void | (() => void);
}

/**
 * Full tablet surface reached through window.tablet (ElectronDesktopInterface
 * in electronClient.js): the IPC channels plus sound/recording/camera methods
 * implemented renderer-side with web APIs.
 */
interface ScratchJrBridge extends IpcBridge {
    // ---- Sound ----
    io_registersound(dir: string, name: string): Promise<void>;
    io_playsound(name: string): void;
    io_stopsound(name: string): void;

    // ---- Recording ----
    recordsound_recordstart(): string;
    recordsound_recordstop(): void;
    recordsound_volume(): number;
    recordsound_startplay(): number | void;
    recordsound_stopplay(): void;
    recordsound_recordclose(keep: string | boolean): void | Promise<unknown>;

    // ---- Permission / Camera ----
    deviceName(): string;
    analyticsEvent(category: string, action: string, usageLabel: string, value: number): void;
    scratchjr_stopfeed(): void;
    scratchjr_choosecamera(mode: string): void;
    scratchjr_captureimage(whenDone: () => void): void;
    scratchjr_cameracheck(...args: unknown[]): string | boolean;
    scratchjr_startfeed(str: string): void;
}

/**
 * Static surface of the ScratchAudio class as read through
 * `window.parent.ScratchAudio` by in-app help pages.
 */
interface ScratchAudioGlobal {
    sndFXWithVolume(name: string, volume: number): void;
}

/**
 * Settings loaded at runtime by appEntry.js from settings.json.
 * Shape matches src/app/settings.json; unlisted keys stay `unknown`.
 */
interface ScratchJrSettings {
    edition: string;
    scratchJrVersion: string;
    useStoryStarters: boolean;
    shareEnabled: boolean;
    defaultSprite: string;
    spriteOutlineColor: string;
    stageColor: string;
    textSpriteFont: string;
    blockArgFont: string;
    paletteBalloonFont: string;
    categoryStartColor: string;
    categoryMotionColor: string;
    categoryLooksColor: string;
    categorySoundColor: string;
    categoryFlowColor: string;
    categoryStopColor: string;
    paletteBlockShadowOpacity: number;
    autoSaveInterval: number;
    defaultLocale: string;
    defaultLocaleShort: string;
    supportedLocales: Record<string, string>;
    settingsPageDisabled: boolean;
    maxPages?: number;
    [key: string]: unknown;
}

interface Document {
    ongesturestart?: unknown;
}

interface Navigator {
    // Legacy IE-era property still read by Localization.determineLocaleFromBrowser
    userLanguage?: string;
}

/**
 * DOM thumbs carry custom data attributes (md5/type/thumb/pos) attached as
 * expando properties by Lobby/editor code. Structural cast target only.
 */
interface ThumbElement extends HTMLDivElement {
    md5?: string;
    type?: string;
    thumb?: string;
    pos?: number;
    owner?: unknown;
}

/**
 * Structured database intents sent over the IPC bridge. SQL is composed
 * main-side (src/lib/db-intents.ts) from allowlisted tables/columns; the
 * renderer never sends SQL text.
 */
type DbValue = string | number | boolean | null;

interface DbClause {
    col: string;
    op: '=' | '!=' | 'IS NULL';
    value?: DbValue;
}

interface DbSelectIntent {
    op: 'select';
    table: string;
    items?: string[];
    where?: DbClause[];
    order?: { col: string; dir?: 'asc' | 'desc' };
}

type DbWriteIntent =
    | { op: 'insert'; table: string; row: Record<string, DbValue> }
    | { op: 'update'; table: string; row: Record<string, DbValue>; id: DbValue }
    | { op: 'delete'; table: string; id: DbValue };

/**
 * Expando properties attached to DOM elements by the editor/lobby code
 * (sprite divs carry `owner`, thumbs carry `md5`/`thumb`/`pos`, dragged
 * elements get `left`/`top` bookkeeping). Structural; only ever written
 * and read by this codebase.
 */
interface HTMLElement {
    owner?: unknown;
    md5?: string;
    thumb?: string;
    pos?: number;
    type?: string;
    left?: number;
    top?: number;
    img?: HTMLImageElement;
    originalImg?: HTMLImageElement;
    active?: unknown;
    index?: number;
    bkg?: string;
    next?: ChildNode;
    prev?: ChildNode;
    byme?: number;
    scale?: number;
    fieldname?: string;
    w?: number;
    h?: number;
    cx?: number;
    cy?: number;
    dx?: number;
    dy?: number;
    key?: unknown;
}

interface ChildNode {
    owner?: unknown;
    next?: ChildNode;
    prev?: ChildNode;
}

interface ParentNode {
    owner?: unknown;
}

interface HTMLFormElement {
    // Named form bag expando: the active text Sprite (or null)
    textsprite?: {
        id?: string;
        div?: HTMLElement;
        fontsize?: number;
        fontFamily?: string;
        setColor?(c: string): void;
        setFontSize?(n: number): void;
        setFontFamily?(f: string): void;
    } | null;
}

/**
 * ScriptProcessorNode is deprecated but still used for the volume meter
 * in electronClient.js. The codebase attaches custom properties for
 * audio processing state.
 */
interface ScriptProcessorNode {
    clipping?: boolean;
    lastClip?: number;
    volume?: number;
    clipLevel?: number;
    averaging?: number;
    clipLag?: number;
    checkClipping?(): boolean;
    shutdown?(): void;
}

interface Window {
    // Runtime-injected by appEntry.js from settings.json
    Settings?: ScratchJrSettings;
    // Electron bridge set by preload.js via contextBridge (IPC channels only)
    scratchjr?: IpcBridge;
    // Legacy global assignment kept until Phase 8 teardown
    ScratchAudio?: ScratchAudioGlobal;
    // Modern platform bridge for desktop host calls
    PlatformBridge?: unknown;
    // Backwards-compatible alias for platform bridge
    iOS?: unknown;
    // Non-standard touch handler used by Events.js
    ontouchleave?: ((this: GlobalEventHandlers, ev: TouchEvent) => void) | null;
    reloadDebug?: unknown;
    xform?: { setTranslate(x: number, y: number): void; matrix?: unknown };
    selxform?: unknown;
    Camera?: unknown;
    // Runtime-injected by appEntry.js for settings
    scratchJrPage?: string;
    // Legacy tablet bridge (ElectronDesktopInterface)
    tablet?: ScratchJrBridge;
    // Editor globals exposed by the ESM bundle for electronClient keyboard shortcuts
    ScratchJr?: { saveProject(arg: unknown, cb: () => void): void };
    Undo?: { prevStep(e: object): void; nextStep(e: object): void };
    Home?: { createNewProject(): void; openFileDialog?(): void };
    Library?: unknown;
}

/** Editor globals referenced by electronClient.js (assigned to window by the bundle) */
declare const ScratchJr: { saveProject(arg: unknown, cb: () => void): void };
declare const Undo: { prevStep(e: object): void; nextStep(e: object): void };
declare const Home: { createNewProject(): void; openFileDialog?(): void };
declare const Library: unknown;
declare const PlatformBridge: { soundDone(name: string): void };
declare const iOS: { soundDone(name: string): void };
declare const Camera: { processimage(data: string): void };

/** Legacy webkit audio context (Electron/Chromium) */
declare const webkitAudioContext: typeof AudioContext;

// AudioCapture, VideoCapture, CameraPickerDialog are defined in electronClient.js
// and loaded at runtime. They are not pre-declared here to avoid duplicate
// identifier errors when checkJs is enabled. The classes are used directly
// in electronClient.js where they are defined.

declare module 'sql.js' {
    export interface SqlJsConfig {
        locateFile?: (file: string) => string;
    }
    export interface QueryExecResult {
        columns: string[];
        values: (string | number | null | Uint8Array)[][];
    }
    export interface SqlJsDatabase {
        exec(sql: string): QueryExecResult[];
        close(): void;
    }
    export interface SqlJsStatic {
        Database: new (data?: ArrayBuffer | Uint8Array) => SqlJsDatabase;
    }
    export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}

