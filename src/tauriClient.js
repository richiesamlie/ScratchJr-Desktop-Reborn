/**
 * ScratchJr Tauri Host Adapter (src/tauriClient.js)
 *
 * Implements ScratchJrBridge and window.tablet for the Tauri v2 desktop runtime.
 * Communicates with the native Rust backend via Tauri IPC invoke.
 */

/* global AudioCapture, CameraPickerDialog */
/* eslint-disable no-console, no-alert */

function getTauriInvoke() {
    if (typeof window !== 'undefined') {
        if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') {
            return window.__TAURI_INTERNALS__.invoke;
        }
        if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
            return window.__TAURI__.core.invoke;
        }
    }
    return null;
}

/**
 * @param {string} cmd
 * @param {any} [args]
 * @param {number} [attempt]
 * @returns {Promise<any>}
 */
function tauriInvoke(cmd, args, attempt) {
    const currentAttempt = attempt || 0;
    const invoker = getTauriInvoke();
    if (invoker) {
        return invoker(cmd, args);
    }
    if (currentAttempt >= 40) {
        return Promise.reject(new Error(`Tauri invoke unavailable: ${cmd} ${JSON.stringify(args)}`));
    }
    return new Promise(function (resolve, reject) {
        setTimeout(function () {
            tauriInvoke(cmd, args, currentAttempt + 1).then(resolve, reject);
        }, 25);
    });
}

window.addEventListener('error', function (e) {
    console.error('[Tauri Client Error]', e.message, e.filename, e.lineno, e.error);
});

window.addEventListener('unhandledrejection', function (e) {
    console.error('[Tauri Client Unhandled Rejection]', e.reason);
});

/** @param {Blob} blob */
function readBlobAsDataURL(blob) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(/** @type {string} */ (reader.result));
        reader.readAsDataURL(blob);
    });
}

/** @type {Record<string, string>} */
const AUDIO_MIME_BY_EXT = {
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/mp4',
};

/**
 * Validates that a relative path is safe to fetch from the app origin.
 * Rejects empty strings, traversal, encoded separators/dots, backslashes,
 * leading slashes, colons, and schemes.
 * @param {string} p
 * @returns {boolean}
 */
function isSafeRelativeAppPath(p) {
    if (typeof p !== 'string') return false;
    const trimmed = p.trim();
    if (!trimmed) return false;
    if (trimmed.includes('\0') || trimmed.includes('\\') || trimmed.includes('..') || trimmed.includes(':')) {
        return false;
    }
    if (/%2e|%2f|%5c/i.test(trimmed)) return false;
    let decoded;
    try {
        decoded = decodeURIComponent(trimmed);
    } catch (_) {
        return false;
    }
    if (decoded.includes('\0') || decoded.includes('\\') || decoded.includes('..') || decoded.includes(':')) {
        return false;
    }
    if (trimmed.startsWith('/') || decoded.startsWith('/')) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return false;
    return true;
}

/**
 * Wraps a promise with a timeout.
 * @param {Promise<any>} promise
 * @param {number} ms
 * @param {string} cmd
 * @returns {Promise<any>}
 */
function withTimeout(promise, ms, cmd) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const timeoutPromise = new Promise(function (_, reject) {
        timer = setTimeout(function () {
            reject(new Error(`Tauri invoke timed out: ${cmd}`));
        }, ms);
    });
    return Promise.race([promise, timeoutPromise]).finally(function () {
        clearTimeout(timer);
    });
}

class TauriDesktopInterface {
    constructor() {
        /** @type {Record<string, HTMLAudioElement>} */
        this.currentAudio = {};
        /** @type {AudioCapture | null} */
        this.audioCaptureElement = null;
        /** @type {CameraPickerDialog | null} */
        this.cameraPickerDialog = null;
    }

    // Database operations
    /** @param {any} json @param {number} [timeoutMs] */
    async database_stmt(json, timeoutMs) {
        const ms = timeoutMs || 15000;
        return await withTimeout(tauriInvoke('database_stmt', { raw: json }), ms, 'database_stmt');
    }

    /** @param {any} json @param {number} [timeoutMs] */
    async database_query(json, timeoutMs) {
        const ms = timeoutMs || 15000;
        return await withTimeout(tauriInvoke('database_query', { raw: json }), ms, 'database_query');
    }

    async database_flush() {
        return Promise.resolve();
    }

    // Settings and resources
    async io_getsettings() {
        return await tauriInvoke('io_getsettings');
    }

    /** @param {string} filename */
    async io_gettextresource(filename) {
        try {
            const res = await tauriInvoke('io_gettextresource', { filename });
            if (res) return res;
        } catch (_) {
            // Fall back to fetch below
        }

        let clean = typeof filename === 'string' ? filename.trim() : '';
        while (clean.startsWith('./')) {
            clean = clean.slice(2);
        }
        if (isSafeRelativeAppPath(clean)) {
            try {
                const res = await fetch('./' + clean);
                if (res.ok) {
                    return await res.text();
                }
            } catch (_) {
                // Ignore fetch failure
            }
        }

        return '';
    }

    async io_getLang() {
        return await tauriInvoke('io_get_lang');
    }

    // Storage and media files
    /** @param {string} file */
    async io_getmedia(file) {
        return await tauriInvoke('io_getmedia', { name: file });
    }

    /** @param {string} str @param {string} ext */
    async io_setmedia(str, ext) {
        try {
            return await tauriInvoke('io_setmedia', { base64ContentStr: str, ext });
        } catch (err) {
            console.error('[tauriClient] io_setmedia failed:', err);
            throw err;
        }
    }

    /** @param {string} str @param {string} name @param {string} ext */
    async io_setmedianame(str, name, ext) {
        try {
            return await tauriInvoke('io_setmedianame', { encodedData: str, key: name, ext });
        } catch (err) {
            console.error('[tauriClient] io_setmedianame failed:', err);
            throw err;
        }
    }

    /** @param {string} str */
    async io_getmd5(str) {
        return (str) ? await tauriInvoke('io_getmd5', { data: str }) : null;
    }

    /** @param {string} str */
    async io_remove(str) {
        return await tauriInvoke('io_remove', { filename: str });
    }

    /** @param {string} str */
    async io_cleanassets(str) {
        return await tauriInvoke('io_cleanassets', { fileType: str });
    }

    /** @param {string} str */
    async io_getfile(str) {
        return await tauriInvoke('io_getfile', { name: str });
    }

    /** @param {string} name @param {string} btoa_str */
    async io_setfile(name, btoa_str) {
        try {
            return await tauriInvoke('io_setfile', { name, contents: btoa_str });
        } catch (err) {
            console.error('[tauriClient] io_setfile failed:', err);
            throw err;
        }
    }

    /** @param {string} name */
    async io_getAudioData(name) {
        try {
            const res = await tauriInvoke('io_get_audio_data', { audioName: name });
            if (res) return res;
        } catch (_) {
            // Fall back to fetch below
        }

        let cleanName = typeof name === 'string' ? name.trim() : '';
        while (cleanName.startsWith('./')) {
            cleanName = cleanName.slice(2);
        }
        if (!isSafeRelativeAppPath(cleanName) || !/\.(mp3|wav|webm|ogg|m4a|aac)$/i.test(cleanName)) {
            return null;
        }
        const ext = (cleanName.split('.').pop() || '').toLowerCase();
        const safeMime = AUDIO_MIME_BY_EXT[ext];
        if (!safeMime) {
            return null;
        }

        /** @param {Response | null} res */
        async function responseToAudioDataUrl(res) {
            if (!res || !res.ok) return null;
            const contentType = res.headers && typeof res.headers.get === 'function'
                ? (res.headers.get('content-type') || '').toLowerCase()
                : '';
            if (contentType.startsWith('text/html')) return null;
            const blob = await res.blob();
            const rawDataUrl = await readBlobAsDataURL(blob);
            if (!rawDataUrl || !rawDataUrl.includes(',')) return null;
            const b64 = rawDataUrl.slice(rawDataUrl.indexOf(',') + 1);
            return `data:${safeMime};base64,${b64}`;
        }

        const soundRes = await fetch(`./sounds/${cleanName}`).catch(function () { return null; });
        const soundData = await responseToAudioDataUrl(soundRes);
        if (soundData) return soundData;

        const directRes = await fetch(`./${cleanName}`).catch(function () { return null; });
        return await responseToAudioDataUrl(directRes);
    }

    // Audio recording and playback
    /** @param {string} _dir @param {string} name */
    async io_registersound(_dir, name) {
        if (!this.currentAudio[name]) {
            const dataUri = await this.io_getAudioData(name);
            this.loadSoundFromDataURI(name, dataUri || '');
        }
    }

    /** @param {string} name @param {string} dataUri */
    loadSoundFromDataURI(name, dataUri) {
        if (dataUri && name) {
            const audio = new window.Audio(dataUri);
            audio.volume = 0.8;
            audio.onended = function () {
                const hostBridge = /** @type {any} */ (window).PlatformBridge || /** @type {any} */ (window).iOS;
                if (hostBridge && hostBridge.soundDone) {
                    hostBridge.soundDone(name);
                }
            };
            this.currentAudio[name] = audio;
        }
    }

    /** @param {string} name */
    io_playsound(name) {
        const audioElement = this.currentAudio[name];
        if (!audioElement) {
            setTimeout(function () {
                const hostBridge = /** @type {any} */ (window).PlatformBridge || /** @type {any} */ (window).iOS;
                if (hostBridge && hostBridge.soundDone) {
                    hostBridge.soundDone(name);
                }
            }, 1);
            return;
        }

        try {
            audioElement.currentTime = 0;
            const playPromise = audioElement.play();
            if (playPromise !== undefined) {
                playPromise.catch(function (error) {
                    console.error('[tauriClient] audio playback failed:', error);
                });
            }
        } catch (e) {
            console.error('[tauriClient] could not play sound:', e);
        }
    }

    /** @param {string} name */
    io_stopsound(name) {
        const audioElement = this.currentAudio[name];
        if (audioElement) {
            audioElement.pause();
        }
    }

    getAudioCaptureElement() {
        if (!this.audioCaptureElement) {
            this.audioCaptureElement = new AudioCapture();
            /** @type {any} */ (this.audioCaptureElement).isRecordingPermitted = true;
        }
        return this.audioCaptureElement;
    }

    recordsound_recordstart() {
        return this.getAudioCaptureElement().startRecord();
    }

    recordsound_recordstop() {
        this.getAudioCaptureElement().stopRecord();
    }

    recordsound_volume() {
        return this.getAudioCaptureElement().getVolume();
    }

    /** @param {string} keep */
    recordsound_recordclose(keep) {
        try {
            const tauriDesktopInterface = this;
            const audioCaptureElement = this.getAudioCaptureElement();

            if (keep === 'YES') {
                return audioCaptureElement.waitForStop().then(function () {
                    const blob = audioCaptureElement.captureRecordingAsBlob();
                    if (!blob) return undefined;
                    const filename = audioCaptureElement.getId();
                    return new Promise(function (resolve, reject) {
                        const fileReader = new FileReader();
                        fileReader.onload = function () {
                            const dataUrl = /** @type {string} */ (fileReader.result);
                            tauriDesktopInterface.io_setmedianame(dataUrl, filename, 'webm')
                                .then(function () {
                                    tauriDesktopInterface.loadSoundFromDataURI(`${filename}.webm`, dataUrl);
                                    resolve(undefined);
                                })
                                .catch(function (err) {
                                    console.error('[tauriClient] Failed to persist recording:', err);
                                    reject(err);
                                });
                        };
                        fileReader.onerror = function (err) {
                            console.error('[tauriClient] Failed to read recorded sound blob:', err);
                            reject(err);
                        };
                        fileReader.readAsDataURL(blob);
                    });
                });
            }
            return audioCaptureElement.stopRecord();
        } catch (e) {
            console.error('[tauriClient] Error saving sound:', e);
            return Promise.resolve();
        }
    }

    recordsound_startplay() {
        return this.getAudioCaptureElement().startPlay();
    }

    recordsound_stopplay() {
        this.getAudioCaptureElement().stopPlay();
    }

    // Camera capture support
    scratchjr_stopfeed() {
        if (this.cameraPickerDialog) {
            this.cameraPickerDialog.hide();
            this.cameraPickerDialog = null;
        }
    }

    /** @param {string} _mode */
    scratchjr_choosecamera(_mode) {}

    /** @param {() => void} whenDone */
    scratchjr_captureimage(whenDone) {
        const cam = /** @type {any} */ (window).Camera;
        if (this.cameraPickerDialog) {
            const imgData = this.cameraPickerDialog.snapshot();
            if (imgData) {
                const base64resultNoDataPrefix = imgData.split(',')[1];
                if (cam && cam.processimage) {
                    cam.processimage(base64resultNoDataPrefix);
                }
            } else if (cam && cam.processimage) {
                cam.processimage('error getting a still');
            }
        } else if (cam && cam.processimage) {
            cam.processimage('error getting a still');
        }
        if (whenDone) {
            whenDone();
        }
    }

    scratchjr_cameracheck() {
        return true;
    }

    /** @param {string} str */
    scratchjr_startfeed(str) {
        const data = JSON.parse(str);
        if (!this.cameraPickerDialog) {
            this.cameraPickerDialog = new CameraPickerDialog(data);
            this.cameraPickerDialog.show();
        }
    }

    // Host device details and project export
    deviceName() {
        return 'desktop-tauri';
    }

    /** @param {string} _category @param {string} _action @param {string} _usageLabel @param {number} _value */
    analyticsEvent(_category, _action, _usageLabel, _value) {}

    /**
     * @param {string} fileName
     * @param {string} _emailSubject
     * @param {string} _emailBody
     * @param {string} _shareType
     * @param {string} b64data
     */
    sendSjrUsingShareDialog(fileName, _emailSubject, _emailBody, _shareType, b64data) {
        return this.sendExportedSjr(b64data, fileName);
    }

    /**
     * @param {string} dataB64
     * @param {string} suggestedName
     */
    sendExportedSjr(dataB64, suggestedName) {
        return tauriInvoke('save_sjr_file', { dataB64, suggestedName }).catch(function (err) {
            console.error('[tauriClient] save_sjr_file failed:', err);
            return null;
        });
    }

    /**
     * @param {string} dataUrl
     * @param {string} suggestedName
     */
    sendExportedPng(dataUrl, suggestedName) {
        return tauriInvoke('save_stage_png', { dataUrl, suggestedName }).catch(function (err) {
            console.error('[tauriClient] save_stage_png failed:', err);
            return null;
        });
    }

    // Lifecycle hooks and push events
    /** @param {() => void} callback */
    onAppClose(callback) {
        this.appCloseCallback = callback;
    }

    sendAppClosedAcked() {
        return tauriInvoke('app_closed_acked').catch(function () {});
    }

    /** @param {() => void} callback */
    onDatabaseRestored(callback) {
        this.databaseRestoredCallback = callback;
    }

    /** @param {(action: string) => void} callback */
    onKeyboardShortcut(callback) {
        this.keyboardShortcutCallback = callback;
    }

    /** @param {() => void} callback */
    onImportProjectRequest(callback) {
        this.importProjectRequestCallback = callback;
    }

    /** @param {() => void} callback */
    onExportProjectRequest(callback) {
        this.exportProjectRequestCallback = callback;
    }

    /** @param {() => void} callback */
    onExportStageRequest(callback) {
        this.exportStageRequestCallback = callback;
    }

    attachTauriEvents() {
        const eventApi = typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.event;
        if (!eventApi || typeof eventApi.listen !== 'function') {
            return;
        }
        const host = this;
        eventApi.listen('scratchjr:app-close', function () {
            if (host.appCloseCallback) {
                host.appCloseCallback();
            } else {
                host.sendAppClosedAcked();
            }
        }).catch(function () {});

        eventApi.listen('scratchjr:import-project', function () {
            if (host.importProjectRequestCallback) {
                host.importProjectRequestCallback();
            } else {
                const homeGlobal = /** @type {any} */ (window).Home;
                if (homeGlobal && typeof homeGlobal.openFileDialog === 'function') {
                    homeGlobal.openFileDialog();
                }
            }
        }).catch(function () {});

        eventApi.listen('scratchjr:export-project', function () {
            if (host.exportProjectRequestCallback) {
                host.exportProjectRequestCallback();
            }
        }).catch(function () {});

        eventApi.listen('scratchjr:export-stage', function () {
            if (host.exportStageRequestCallback) {
                host.exportStageRequestCallback();
            }
        }).catch(function () {});

        eventApi.listen('scratchjr:database-restored', function () {
            if (host.databaseRestoredCallback) {
                host.databaseRestoredCallback();
            } else {
                window.location.href = 'index.html?back=yes';
            }
        }).catch(function () {});

        eventApi.listen('scratchjr:restore-failed', function () {
            console.error('ScratchJr: Restore projects failed.');
        }).catch(function () {});
    }
}

const tauriHost = new TauriDesktopInterface();
tauriHost.attachTauriEvents();

// Expose tablet and scratchjr host interface
/** @type {any} */ (window).tablet = tauriHost;
/** @type {any} */ (window).scratchjr = tauriHost;

// Global Keyboard Shortcuts
window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        const syntheticEvt = {
            preventDefault() {},
            stopPropagation() {},
            timeStamp: performance.now(),
            touches: undefined
        };
        if (key === 's') {
            e.preventDefault();
            if (tauriHost.keyboardShortcutCallback) {
                tauriHost.keyboardShortcutCallback('save');
            } else {
                const scratchJrGlobal = /** @type {any} */ (window).ScratchJr;
                if (scratchJrGlobal && scratchJrGlobal.saveProject) {
                    scratchJrGlobal.saveProject(null, function () {});
                }
            }
        } else if (key === 'o') {
            e.preventDefault();
            if (tauriHost.importProjectRequestCallback) {
                tauriHost.importProjectRequestCallback();
            } else if (tauriHost.keyboardShortcutCallback) {
                tauriHost.keyboardShortcutCallback('import');
            } else {
                const homeGlobal = /** @type {any} */ (window).Home;
                if (homeGlobal && homeGlobal.openFileDialog) {
                    homeGlobal.openFileDialog();
                }
            }
        } else if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            if (tauriHost.keyboardShortcutCallback) {
                tauriHost.keyboardShortcutCallback('undo');
            } else {
                const undoGlobal = /** @type {any} */ (window).Undo;
                if (undoGlobal && undoGlobal.prevStep) {
                    undoGlobal.prevStep(syntheticEvt);
                }
            }
        } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
            e.preventDefault();
            if (tauriHost.keyboardShortcutCallback) {
                tauriHost.keyboardShortcutCallback('redo');
            } else {
                const undoGlobal = /** @type {any} */ (window).Undo;
                if (undoGlobal && undoGlobal.nextStep) {
                    undoGlobal.nextStep(syntheticEvt);
                }
            }
        } else if (key === 'n') {
            e.preventDefault();
            if (tauriHost.keyboardShortcutCallback) {
                tauriHost.keyboardShortcutCallback('new');
            } else {
                const homeGlobal = /** @type {any} */ (window).Home;
                if (homeGlobal && homeGlobal.createNewProject) {
                    homeGlobal.createNewProject();
                }
            }
        }
    }
});

if (typeof module !== 'undefined' && module.exports) {
    module.exports = TauriDesktopInterface;
}
