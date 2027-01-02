/**
 * ScratchJr Browser & PWA Host Adapter (src/browserClient.js)
 *
 * Implements ScratchJrBridge in standard browser environments (Chrome, Safari, Firefox, Edge).
 * Uses in-memory sql.js (WebAssembly SQLite) with IndexedDB persistence for relational data,
 * and IndexedDB object stores for media assets (photos, drawings, voice recordings).
 */

/* global AudioCapture, CameraPickerDialog */
/* eslint-disable no-console */

// Simple compact MD5 implementation (RFC 1321) for content addressing
/** @param {string} str */
function md5(str) {
        /** @param {number} x @param {number} y */
        function safeAdd(x, y) {
            var lsw = (x & 0xffff) + (y & 0xffff);
            var msw = (x >> 16) + (y >> 16) + (lsw >> 16);
            return (msw << 16) | (lsw & 0xffff);
        }
        /** @param {number} num @param {number} cnt */
        function bitRotateLeft(num, cnt) {
            return (num << cnt) | (num >>> (32 - cnt));
        }
        /** @param {number} q @param {number} a @param {number} b @param {number} x @param {number} s @param {number} t */
        function md5cmn(q, a, b, x, s, t) {
            return safeAdd(bitRotateLeft(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b);
        }
        /** @param {number} a @param {number} b @param {number} c @param {number} d @param {number} x @param {number} s @param {number} t */
        function md5ff(a, b, c, d, x, s, t) {
            return md5cmn((b & c) | (~b & d), a, b, x, s, t);
        }
        /** @param {number} a @param {number} b @param {number} c @param {number} d @param {number} x @param {number} s @param {number} t */
        function md5gg(a, b, c, d, x, s, t) {
            return md5cmn((b & d) | (c & ~d), a, b, x, s, t);
        }
        /** @param {number} a @param {number} b @param {number} c @param {number} d @param {number} x @param {number} s @param {number} t */
        function md5hh(a, b, c, d, x, s, t) {
            return md5cmn(b ^ c ^ d, a, b, x, s, t);
        }
        /** @param {number} a @param {number} b @param {number} c @param {number} d @param {number} x @param {number} s @param {number} t */
        function md5ii(a, b, c, d, x, s, t) {
            return md5cmn(c ^ (b | ~d), a, b, x, s, t);
        }

        /** @type {Uint8Array | number[]} */
        var bytes;
        if (typeof TextEncoder !== 'undefined') {
            bytes = new TextEncoder().encode(str);
        } else {
            var utf8Str = unescape(encodeURIComponent(str));
            var arrBytes = [];
            for (var bIdx = 0; bIdx < utf8Str.length; bIdx++) {
                arrBytes.push(utf8Str.charCodeAt(bIdx) & 0xff);
            }
            bytes = arrBytes;
        }
        /** @type {number[]} */
        var words = [];
        var byteLen = bytes.length;
        for (var i = 0; i < byteLen; i++) {
            words[i >> 2] |= (bytes[i] & 0xff) << ((i % 4) * 8);
        }
        words[byteLen >> 2] |= 0x80 << ((byteLen % 4) * 8);
        words[(((byteLen + 8) >> 6) << 4) + 14] = byteLen * 8;

        var a = 1732584193;
        var b = -271733879;
        var c = -1732584194;
        var d = 271733878;

        for (var j = 0; j < words.length; j += 16) {
            var olda = a; var oldb = b; var oldc = c; var oldd = d;

            a = md5ff(a, b, c, d, words[j], 7, -680876936);
            d = md5ff(d, a, b, c, words[j + 1], 12, -389564586);
            c = md5ff(c, d, a, b, words[j + 2], 17, 606105819);
            b = md5ff(b, c, d, a, words[j + 3], 22, -1044525330);
            a = md5ff(a, b, c, d, words[j + 4], 7, -176418897);
            d = md5ff(d, a, b, c, words[j + 5], 12, 1200080426);
            c = md5ff(c, d, a, b, words[j + 6], 17, -1473231341);
            b = md5ff(b, c, d, a, words[j + 7], 22, -45705983);
            a = md5ff(a, b, c, d, words[j + 8], 7, 1770035416);
            d = md5ff(d, a, b, c, words[j + 9], 12, -1958414417);
            c = md5ff(c, d, a, b, words[j + 10], 17, -42063);
            b = md5ff(b, c, d, a, words[j + 11], 22, -1990404162);
            a = md5ff(a, b, c, d, words[j + 12], 7, 1804603682);
            d = md5ff(d, a, b, c, words[j + 13], 12, -40341101);
            c = md5ff(c, d, a, b, words[j + 14], 17, -1502002290);
            b = md5ff(b, c, d, a, words[j + 15], 22, 1236535329);

            a = md5gg(a, b, c, d, words[j + 1], 5, -165796510);
            d = md5gg(d, a, b, c, words[j + 6], 9, -1069501632);
            c = md5gg(c, d, a, b, words[j + 11], 14, 643717713);
            b = md5gg(b, c, d, a, words[j], 20, -373897302);
            a = md5gg(a, b, c, d, words[j + 5], 5, -701558691);
            d = md5gg(d, a, b, c, words[j + 10], 9, 38016083);
            c = md5gg(c, d, a, b, words[j + 15], 14, -660478335);
            b = md5gg(b, c, d, a, words[j + 4], 20, -405537848);
            a = md5gg(a, b, c, d, words[j + 9], 5, 568446438);
            d = md5gg(d, a, b, c, words[j + 14], 9, -1019803690);
            c = md5gg(c, d, a, b, words[j + 3], 14, -187363961);
            b = md5gg(b, c, d, a, words[j + 8], 20, 1163531501);
            a = md5gg(a, b, c, d, words[j + 13], 5, -1444681467);
            d = md5gg(d, a, b, c, words[j + 2], 9, -51403784);
            c = md5gg(c, d, a, b, words[j + 7], 14, 1735328473);
            b = md5gg(b, c, d, a, words[j + 12], 20, -1926607734);

            a = md5hh(a, b, c, d, words[j + 5], 4, -378558);
            d = md5hh(d, a, b, c, words[j + 8], 11, -2022574463);
            c = md5hh(c, d, a, b, words[j + 11], 16, 1839030562);
            b = md5hh(b, c, d, a, words[j + 14], 23, -35309556);
            a = md5hh(a, b, c, d, words[j + 1], 4, -1530992060);
            d = md5hh(d, a, b, c, words[j + 4], 11, 1272893353);
            c = md5hh(c, d, a, b, words[j + 7], 16, -155497632);
            b = md5hh(b, c, d, a, words[j + 10], 23, -1094730640);
            a = md5hh(a, b, c, d, words[j + 13], 4, 681279174);
            d = md5hh(d, a, b, c, words[j], 11, -358537222);
            c = md5hh(c, d, a, b, words[j + 3], 16, -722521979);
            b = md5hh(b, c, d, a, words[j + 6], 23, 76029189);
            a = md5hh(a, b, c, d, words[j + 9], 4, -640364487);
            d = md5hh(d, a, b, c, words[j + 12], 11, -421815835);
            c = md5hh(c, d, a, b, words[j + 15], 16, 530742520);
            b = md5hh(b, c, d, a, words[j + 2], 23, -995338651);

            a = md5ii(a, b, c, d, words[j], 6, -198630844);
            d = md5ii(d, a, b, c, words[j + 7], 10, 1126891415);
            c = md5ii(c, d, a, b, words[j + 14], 15, -1416354905);
            b = md5ii(b, c, d, a, words[j + 5], 21, -57434055);
            a = md5ii(a, b, c, d, words[j + 12], 6, 1700485571);
            d = md5ii(d, a, b, c, words[j + 3], 10, -1894986606);
            c = md5ii(c, d, a, b, words[j + 10], 15, -1051523);
            b = md5ii(b, c, d, a, words[j + 1], 21, -2054922799);
            a = md5ii(a, b, c, d, words[j + 8], 6, 1873313359);
            d = md5ii(d, a, b, c, words[j + 15], 10, -30611744);
            c = md5ii(c, d, a, b, words[j + 6], 15, -1560198380);
            b = md5ii(b, c, d, a, words[j + 13], 21, 1309151649);
            a = md5ii(a, b, c, d, words[j + 4], 6, -145523070);
            d = md5ii(d, a, b, c, words[j + 11], 10, -1120210379);
            c = md5ii(c, d, a, b, words[j + 2], 15, 718787259);
            b = md5ii(b, c, d, a, words[j + 9], 21, -343485551);

            a = safeAdd(a, olda);
            b = safeAdd(b, oldb);
            c = safeAdd(c, oldc);
            d = safeAdd(d, oldd);
        }

        var hex = '';
        var arr = [a, b, c, d];
        for (var k = 0; k < arr.length * 4; k++) {
            hex += ((arr[k >> 2] >> ((k % 4) * 8 + 4)) & 0xf).toString(16)
                + ((arr[k >> 2] >> ((k % 4) * 8)) & 0xf).toString(16);
        }
        return hex;
    }

    // ---- IndexedDB Storage Layer ----
    var IDB_NAME = 'scratchjr_browser_storage';
    var IDB_VERSION = 1;
    var STORE_SQLITE = 'sqlite_db';
    var STORE_MEDIA = 'media_store';
    /** @type {IDBDatabase | null} */
    var cachedIdb = null;

    function openIdb() {
        if (cachedIdb) {
            return Promise.resolve(cachedIdb);
        }
        return new Promise(function (/** @type {(db: IDBDatabase) => void} */ resolve, reject) {
            var req = indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = function (/** @type {any} */ ev) {
                var db = ev.target.result;
                if (!db.objectStoreNames.contains(STORE_SQLITE)) {
                    db.createObjectStore(STORE_SQLITE);
                }
                if (!db.objectStoreNames.contains(STORE_MEDIA)) {
                    db.createObjectStore(STORE_MEDIA);
                }
            };
            req.onsuccess = function () {
                var db = req.result;
                cachedIdb = db;
                db.onclose = function () {
                    cachedIdb = null;
                };
                db.onversionchange = function () {
                    db.close();
                    cachedIdb = null;
                };
                resolve(db);
            };
            req.onerror = function () { reject(req.error); };
        });
    }

    /** @param {string} storeName @param {string} key */
    function defaultIdbGet(storeName, key) {
        return openIdb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(storeName, 'readonly');
                var store = tx.objectStore(storeName);
                var req = store.get(key);
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { reject(req.error); };
            });
        });
    }

    /** @param {string} storeName @param {string} key @param {any} val */
    function defaultIdbPut(storeName, key, val) {
        return openIdb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(storeName, 'readwrite');
                var store = tx.objectStore(storeName);
                var req = store.put(val, key);
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { reject(req.error); };
            });
        });
    }

    /** @param {string} storeName @param {string} key */
    function defaultIdbDelete(storeName, key) {
        return openIdb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(storeName, 'readwrite');
                var store = tx.objectStore(storeName);
                var req = store.delete(key);
                req.onsuccess = function () { resolve(undefined); };
                req.onerror = function () { reject(req.error); };
            });
        });
    }

    /** @param {string} storeName */
    function defaultIdbGetAllKeys(storeName) {
        return openIdb().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(storeName, 'readonly');
                var store = tx.objectStore(storeName);
                var req = store.getAllKeys();
                req.onsuccess = function () { resolve(req.result || []); };
                req.onerror = function () { reject(req.error); };
            });
        });
    }

/**
 * Validates that a relative path is safe to fetch from the app origin.
 * Rejects empty strings, traversal, backslashes, leading slashes, colons, and schemes.
 * @param {string} p
 * @returns {boolean}
 */
function isSafeRelativeAppPath(p) {
    if (typeof p !== 'string') return false;
    var trimmed = p.trim();
    if (!trimmed) return false;
    if (trimmed.indexOf('\0') !== -1 || trimmed.indexOf('\\') !== -1 || trimmed.indexOf('..') !== -1 || trimmed.indexOf(':') !== -1) {
        return false;
    }
    if (/%2e|%2f|%5c/i.test(trimmed)) return false;
    var decoded;
    try {
        decoded = decodeURIComponent(trimmed);
    } catch (_) {
        return false;
    }
    if (decoded.indexOf('\0') !== -1 || decoded.indexOf('\\') !== -1 || decoded.indexOf('..') !== -1 || decoded.indexOf(':') !== -1) {
        return false;
    }
    if (trimmed.charAt(0) === '/' || decoded.charAt(0) === '/') return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return false;
    return true;
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function isSafeMediaBasename(name) {
    if (typeof name !== 'string' || !name) return false;
    if (name === '.' || name === '..') return false;
    if (name.indexOf('/') !== -1 || name.indexOf('\\') !== -1 || name.indexOf('..') !== -1 || name.indexOf('\0') !== -1) {
        return false;
    }
    return true;
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeLike(value) {
    return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

var MAX_EXPORT_BYTES = 50 * 1024 * 1024;
var MAX_EXPORT_BASE64_LEN = Math.ceil(MAX_EXPORT_BYTES / 3) * 4 + 4;
var WINDOWS_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
/** @type {Record<string, string>} */
var AUDIO_MIME_BY_EXT = {
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/mp4',
};

/**
 * @param {string | undefined} rawName
 * @param {string} defaultBase
 * @param {string} ext
 * @returns {string}
 */
function sanitizeExportFilename(rawName, defaultBase, ext) {
    var cleaned = String(rawName || '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x1f\x7f]/g, '')
        .replace(/[/\\?%*:|"<>]/g, '_')
        .trim()
        .replace(/^[.\s]+|[.\s]+$/g, '');
    var extDot = ext.charAt(0) === '.' ? ext : ('.' + ext);
    var base = cleaned || defaultBase;
    if (base.toLowerCase().endsWith(extDot.toLowerCase())) {
        base = base.slice(0, -extDot.length).trim().replace(/^[.\s]+|[.\s]+$/g, '') || defaultBase;
    }
    var stem = base.split('.')[0];
    if (WINDOWS_RESERVED_NAMES.test(stem)) {
        base = '_' + base;
    }
    return base + extDot;
}

/**
 * @param {string} raw
 * @returns {Uint8Array<ArrayBuffer> | null}
 */
function decodeBoundedBase64Bytes(raw) {
    if (typeof raw !== 'string') return null;
    var chunks = [];
    var nonWsLen = 0;
    for (var idx = 0; idx < raw.length; idx++) {
        var ch = raw.charCodeAt(idx);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 12 || ch === 11) {
            continue;
        }
        nonWsLen++;
        if (nonWsLen > MAX_EXPORT_BASE64_LEN) return null;
        chunks.push(raw.charAt(idx));
    }
    if (nonWsLen === 0 || nonWsLen % 4 !== 0) return null;
    var compact = chunks.join('');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) return null;
    var bin = atob(compact);
    if (bin.length > MAX_EXPORT_BYTES) return null;
    var bytes = new Uint8Array(new ArrayBuffer(bin.length));
    for (var i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

/**
 * Factory creating an isolated browser/PWA host client instance.
 * Accepts optional dependency overrides for deterministic unit testing.
 * @param {{
 *   idbGet?: (storeName: string, key: string) => Promise<any>,
 *   idbPut?: (storeName: string, key: string, val: any) => Promise<any>,
 *   idbDelete?: (storeName: string, key: string) => Promise<any>,
 *   idbGetAllKeys?: (storeName: string) => Promise<any[]>,
 *   initSqlJs?: (opts: any) => Promise<any>,
 *   registerWindowListeners?: boolean
 * }} [options]
 */
function createBrowserClient(options) {
    var opts = options || {};
    var idbGet = opts.idbGet || defaultIdbGet;
    var idbPut = opts.idbPut || defaultIdbPut;
    var idbDelete = opts.idbDelete || defaultIdbDelete;
    var idbGetAllKeys = opts.idbGetAllKeys || defaultIdbGetAllKeys;

    // ---- In-Memory Media LRU Cache ----
    // Avoids repetitive IndexedDB roundtrips for active sprite costumes and sound effects
    // (Mirrors the MediaCache.kt LRU architecture used on Android)
    var MEDIA_CACHE_LIMIT = 100;
    /** @type {Map<string, string>} */
    var mediaCache = new Map();

    function getMediaCache(/** @type {string} */ key) {
        if (!mediaCache.has(key)) return null;
        var val = /** @type {string} */ (mediaCache.get(key));
        mediaCache.delete(key);
        mediaCache.set(key, val);
        return val;
    }

    function putMediaCache(/** @type {string} */ key, /** @type {string} */ val) {
        if (!key || !val) return;
        if (mediaCache.has(key)) {
            mediaCache.delete(key);
        } else if (mediaCache.size >= MEDIA_CACHE_LIMIT) {
            var firstKey = mediaCache.keys().next().value;
            if (firstKey !== undefined) {
                mediaCache.delete(firstKey);
            }
        }
        mediaCache.set(key, val);
    }

    function removeMediaCache(/** @type {string} */ key) {
        if (mediaCache.has(key)) {
            mediaCache.delete(key);
        }
    }

    // ---- Multi-Tab Concurrency Guard & Web Lock ----
    // Concurrency locking (Web Locks API), storage eviction protection, and
    // corruption quarantine inspired by patdx/scratchjr (https://github.com/patdx/scratchjr)
    var hasExclusiveLock = true;
    /** @type {((value?: any) => void) | null} */
    var releaseExclusiveLock = null;

    function showMultiTabNotice() {
        if (typeof document === 'undefined') return;
        if (document.getElementById('scratchjr_multitab_notice')) return;
        var banner = document.createElement('div');
        banner.id = 'scratchjr_multitab_notice';
        var noticeText = 'ScratchJr is already open in another tab. This window is in safe read-only mode.';
        try {
            var loc = /** @type {any} */ (window).Localization;
            if (loc && typeof loc.localizeWithFallback === 'function') {
                noticeText = loc.localizeWithFallback('MULTI_TAB_NOTICE', noticeText);
            } else if (loc && typeof loc.localize === 'function') {
                var l = loc.localize('MULTI_TAB_NOTICE');
                if (l && !l.startsWith('String missing') && !l.startsWith('Loc missing')) {
                    noticeText = l;
                }
            }
        } catch (_) {
            /* localization not yet loaded, fallback to default English text */
        }
        banner.textContent = noticeText;
        banner.style.position = 'fixed';
        banner.style.top = '0';
        banner.style.left = '0';
        banner.style.right = '0';
        banner.style.backgroundColor = '#c0392b';
        banner.style.color = '#fff';
        banner.style.padding = '8px 16px';
        banner.style.textAlign = 'center';
        banner.style.fontFamily = 'sans-serif';
        banner.style.fontSize = '14px';
        banner.style.fontWeight = 'bold';
        banner.style.zIndex = '999999';
        banner.style.boxShadow = '0 2px 8px rgba(0,0,0,0.3)';

        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', 'Dismiss notice');
        closeBtn.textContent = '✕';
        closeBtn.style.marginLeft = '12px';
        closeBtn.style.cursor = 'pointer';
        closeBtn.style.background = 'transparent';
        closeBtn.style.border = 'none';
        closeBtn.style.color = '#fff';
        closeBtn.style.fontSize = '14px';
        closeBtn.style.fontWeight = 'bold';
        closeBtn.style.padding = '0 4px';
        closeBtn.onclick = function () {
            banner.remove();
        };
        banner.appendChild(closeBtn);

        var append = function () {
            if (document.body && !document.getElementById('scratchjr_multitab_notice')) {
                document.body.appendChild(banner);
            }
        };
        if (document.body) {
            append();
        } else {
            window.addEventListener('DOMContentLoaded', append);
        }
    }

    function acquireWebLock() {
        if (typeof navigator === 'undefined' || !navigator.locks || typeof navigator.locks.request !== 'function') {
            return Promise.resolve(true);
        }
        return new Promise(function (resolve) {
            var settled = false;
            navigator.locks.request('scratchjr_db_lock', { ifAvailable: true }, function (lock) {
                if (!lock) {
                    if (!settled) {
                        settled = true;
                        resolve(false);
                    }
                    return Promise.resolve();
                }
                if (settled) {
                    return Promise.resolve();
                }
                settled = true;
                resolve(true);
                return new Promise(function (rel) {
                    releaseExclusiveLock = rel;
                });
            }).catch(function (err) {
                console.warn('[browserClient] navigator.locks error:', err);
                if (!settled) {
                    settled = true;
                    resolve(false);
                }
            });

            setTimeout(function () {
                if (!settled) {
                    settled = true;
                    resolve(false);
                }
            }, 600);
        });
    }

    // ---- sql.js WebAssembly Database Manager ----
    /** @type {any} */
    var sqlDb = null;
    /** @type {any} */
    var sqlModule = null;
    /** @type {any} */
    var dbInitPromise = null;
    /** @type {any} */
    var dbSaveTimer = null;
    /** @type {Promise<any> | null} */
    var pendingDbSavePromise = null;
    /** @type {Uint8Array | null} */
    var lastHealthyDbBytes = null;
    var dbDirtySinceBackup = false;
    /** @type {Promise<any>} */
    var leaveInFlight = Promise.resolve();

    /** @param {any} db */
    function checkSqlDbIntegrity(db) {
        try {
            var res = db.exec('PRAGMA integrity_check;');
            if (!res || res.length === 0) return false;
            var rows = res[0].values;
            if (!rows || rows.length === 0) return false;
            return String(rows[0][0]).toLowerCase() === 'ok';
        } catch (_) {
            return false;
        }
    }

    function enterReadOnlyMode() {
        hasExclusiveLock = false;
        if (releaseExclusiveLock) {
            var rel = releaseExclusiveLock;
            releaseExclusiveLock = null;
            rel();
        }
        showMultiTabNotice();
    }

    function doActualDbSave() {
        pendingDbSavePromise = null;
        if (!sqlDb) return Promise.resolve();
        if (!hasExclusiveLock) {
            console.warn('[browserClient] Secondary tab: skipping IndexedDB save to protect active session');
            return Promise.resolve();
        }
        try {
            var data = sqlDb.export();
            var backupStep = Promise.resolve();
            if (dbDirtySinceBackup && lastHealthyDbBytes && lastHealthyDbBytes.length > 0) {
                var backupCopy = lastHealthyDbBytes;
                dbDirtySinceBackup = false;
                backupStep = idbPut(STORE_SQLITE, 'db_bytes_bak', backupCopy).catch(function (/** @type {any} */ e) {
                    console.warn('[browserClient] IndexedDB rolling backup failed:', e);
                });
            }
            return backupStep.then(function () {
                return idbPut(STORE_SQLITE, 'db_bytes', data).then(function () {
                    lastHealthyDbBytes = data;
                });
            }).catch(function (/** @type {any} */ e) {
                console.error('[browserClient] IndexedDB save failed:', e);
            });
        } catch (err) {
            console.error('[browserClient] sql.js export error:', err);
            return Promise.resolve();
        }
    }

    /**
     * @param {boolean} [immediate]
     */
    function flushDbSave(immediate) {
        if (!sqlDb) return Promise.resolve();
        if (dbSaveTimer) {
            clearTimeout(dbSaveTimer);
            dbSaveTimer = null;
        }
        if (immediate) {
            return doActualDbSave();
        }
        if (!pendingDbSavePromise) {
            pendingDbSavePromise = new Promise(function (resolve) {
                dbSaveTimer = setTimeout(function () {
                    dbSaveTimer = null;
                    doActualDbSave().then(resolve);
                }, 250);
            });
        }
        return pendingDbSavePromise;
    }

    // Flush database immediately when navigating away or switching tabs
    function onLeave() {
        var p = flushDbSave(true).finally(function () {
            if (releaseExclusiveLock) {
                hasExclusiveLock = false;
                var rel = releaseExclusiveLock;
                releaseExclusiveLock = null;
                rel();
            }
        });
        leaveInFlight = p;
        return p;
    }

    function handleBfcacheRestore() {
        return leaveInFlight.catch(function () {}).then(function () {
            return acquireWebLock();
        }).then(function (acquired) {
            if (!acquired) {
                enterReadOnlyMode();
                return false;
            }
            if (!sqlModule) {
                enterReadOnlyMode();
                return false;
            }
            return idbGet(STORE_SQLITE, 'db_bytes').then(function (savedBytes) {
                if (savedBytes && savedBytes.length > 0) {
                    var candidate = new sqlModule.Database(new Uint8Array(savedBytes));
                    if (!checkSqlDbIntegrity(candidate)) {
                        if (typeof candidate.close === 'function') candidate.close();
                        throw new Error('PRAGMA integrity_check failed on bfcache restore');
                    }
                    if (sqlDb && typeof sqlDb.close === 'function') {
                        try { sqlDb.close(); } catch (_) { /* ignore */ }
                    }
                    sqlDb = candidate;
                    lastHealthyDbBytes = new Uint8Array(savedBytes);
                } else {
                    lastHealthyDbBytes = null;
                }
                mediaCache.clear();
                hasExclusiveLock = true;
                var banner = typeof document !== 'undefined' ? document.getElementById('scratchjr_multitab_notice') : null;
                if (banner) banner.remove();
                return true;
            }).catch(function (err) {
                console.warn('[browserClient] Failed to reload DB on bfcache restore; staying read-only:', err);
                enterReadOnlyMode();
                return false;
            });
        });
    }

    if (typeof window !== 'undefined' && opts.registerWindowListeners !== false) {
        window.addEventListener('beforeunload', onLeave);
        window.addEventListener('pagehide', onLeave);
        window.addEventListener('pageshow', function (/** @type {PageTransitionEvent} */ event) {
            if (event && event.persisted && !hasExclusiveLock) {
                handleBfcacheRestore();
            }
        });
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') {
                flushDbSave(true);
            }
        });
    }

    function initDatabase() {
        if (dbInitPromise) return dbInitPromise;
        dbInitPromise = acquireWebLock().then(function (acquired) {
            hasExclusiveLock = acquired;
            if (!hasExclusiveLock) {
                console.warn('[browserClient] Multi-tab detected: running in read-only mode');
                showMultiTabNotice();
            }

            // Storage eviction defense: request persistent storage
            if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
                navigator.storage.persist().then(function (persisted) {
                    if (persisted) {
                        console.log('[browserClient] Storage will not be evicted under disk pressure');
                    }
                }).catch(function (err) {
                    console.warn('[browserClient] Storage persist request failed:', err);
                });
            }

            return new Promise(function (resolve, reject) {
                function loadSqlEngine() {
                    var locateWasm = function (/** @type {string} */ file) {
                        return '../' + file;
                    };
                    var sqlInit = opts.initSqlJs || (typeof window !== 'undefined' ? /** @type {any} */ (window).initSqlJs : undefined);
                    sqlInit({ locateFile: locateWasm }).then(function (/** @type {any} */ SQL) {
                        sqlModule = SQL;
                        if (typeof window !== 'undefined') {
                            /** @type {any} */ (window).SQL = SQL;
                        }
                        return idbGet(STORE_SQLITE, 'db_bytes').then(function (savedBytes) {
                            /** @returns {Promise<void>} */
                            function openOrRecover() {
                                if (savedBytes && savedBytes.length > 0) {
                                    try {
                                        var candidate = new SQL.Database(new Uint8Array(savedBytes));
                                        if (!checkSqlDbIntegrity(candidate)) {
                                            if (typeof candidate.close === 'function') candidate.close();
                                            throw new Error('PRAGMA integrity_check failed');
                                        }
                                        sqlDb = candidate;
                                        lastHealthyDbBytes = new Uint8Array(savedBytes);
                                        return Promise.resolve();
                                    } catch (e) {
                                        console.warn('[browserClient] Saved database corrupt, attempting quarantine and backup recovery:', e);
                                        var quarantineFailed = false;
                                        var quarantinePromise = hasExclusiveLock
                                            ? idbPut(STORE_SQLITE, 'db_bytes_corrupt_' + Date.now(), savedBytes).catch(function (err) {
                                                quarantineFailed = true;
                                                console.error('[browserClient] Failed to quarantine corrupt DB:', err);
                                            })
                                            : Promise.resolve();
                                        return quarantinePromise.then(function () {
                                            return idbGet(STORE_SQLITE, 'db_bytes_bak').then(function (bakBytes) {
                                                if (bakBytes && bakBytes.length > 0) {
                                                    try {
                                                        var bakDb = new SQL.Database(new Uint8Array(bakBytes));
                                                        if (checkSqlDbIntegrity(bakDb)) {
                                                            sqlDb = bakDb;
                                                            lastHealthyDbBytes = new Uint8Array(bakBytes);
                                                            console.warn('[browserClient] Recovered database from db_bytes_bak');
                                                            return;
                                                        }
                                                        if (typeof bakDb.close === 'function') bakDb.close();
                                                    } catch (bakErr) {
                                                        console.warn('[browserClient] Backup recovery failed:', bakErr);
                                                    }
                                                }
                                                if (quarantineFailed) {
                                                    console.error('[browserClient] Quarantine failed and no valid backup; entering read-only mode to protect stored data');
                                                    enterReadOnlyMode();
                                                }
                                                sqlDb = new SQL.Database();
                                            }).catch(function (bakReadErr) {
                                                console.error('[browserClient] Failed to read db_bytes_bak; entering read-only mode:', bakReadErr);
                                                enterReadOnlyMode();
                                                sqlDb = new SQL.Database();
                                            });
                                        });
                                    }
                                }
                                sqlDb = new SQL.Database();
                                return Promise.resolve();
                            }

                            return openOrRecover().then(function () {
                                // Run standard table initialization
                                sqlDb.run(
                                    'CREATE TABLE IF NOT EXISTS PROJECTS ('
                                    + 'ID INTEGER PRIMARY KEY AUTOINCREMENT, '
                                    + 'CTIME DATETIME DEFAULT CURRENT_TIMESTAMP, MTIME TEXT, ALTMD5 TEXT, POS INTEGER, '
                                    + 'NAME TEXT, JSON TEXT, THUMBNAIL TEXT, OWNER TEXT, '
                                    + 'GALLERY TEXT, DELETED TEXT DEFAULT \'NO\', VERSION TEXT, ISGIFT INTEGER DEFAULT 0);'
                                );
                                sqlDb.run(
                                    'CREATE TABLE IF NOT EXISTS USERSHAPES ('
                                    + 'ID INTEGER PRIMARY KEY AUTOINCREMENT, '
                                    + 'CTIME DATETIME DEFAULT CURRENT_TIMESTAMP, MD5 TEXT, ALTMD5 TEXT, WIDTH TEXT, HEIGHT TEXT, '
                                    + 'EXT TEXT, NAME TEXT, OWNER TEXT, SCALE TEXT, VERSION TEXT);'
                                );
                                sqlDb.run(
                                    'CREATE TABLE IF NOT EXISTS USERBKGS ('
                                    + 'ID INTEGER PRIMARY KEY AUTOINCREMENT, '
                                    + 'CTIME DATETIME DEFAULT CURRENT_TIMESTAMP, MD5 TEXT, ALTMD5 TEXT, WIDTH TEXT, HEIGHT TEXT, '
                                    + 'EXT TEXT, OWNER TEXT, VERSION TEXT);'
                                );
                                sqlDb.run(
                                    'CREATE TABLE IF NOT EXISTS PROJECTFILES ('
                                    + 'MD5 TEXT PRIMARY KEY, CONTENTS TEXT);'
                                );

                                if (!hasExclusiveLock) {
                                    resolve(sqlDb);
                                    return;
                                }
                                return flushDbSave(true).then(function () {
                                    resolve(sqlDb);
                                });
                            });
                        }, function (err) {
                            console.error('[browserClient] IDB load error; entering read-only mode to protect stored data:', err);
                            enterReadOnlyMode();
                            sqlDb = new SQL.Database();
                            resolve(sqlDb);
                        });
                    }).catch(reject);
                }

                if (typeof opts.initSqlJs === 'function' || (typeof window !== 'undefined' && typeof (/** @type {any} */ (window).initSqlJs) === 'function')) {
                    loadSqlEngine();
                } else {
                    var attempts = 0;
                    var maxAttempts = 250; // 5 seconds max
                    var checkInterval = setInterval(function () {
                        if (typeof opts.initSqlJs === 'function' || (typeof window !== 'undefined' && typeof (/** @type {any} */ (window).initSqlJs) === 'function')) {
                            clearInterval(checkInterval);
                            loadSqlEngine();
                        } else if (++attempts >= maxAttempts) {
                            clearInterval(checkInterval);
                            reject(new Error('initSqlJs failed to load within timeout'));
                        }
                    }, 20);
                }
            });
        });
        return dbInitPromise;
    }

    // Canonical database schema allowlist mirroring src/lib/db-intents.ts
    var ALLOWED_TABLES = {
        projects: [
            'id', 'ctime', 'mtime', 'altmd5', 'pos', 'name', 'json', 'thumbnail',
            'owner', 'gallery', 'deleted', 'version', 'isgift'
        ],
        usershapes: [
            'id', 'ctime', 'md5', 'altmd5', 'width', 'height', 'ext', 'name',
            'owner', 'scale', 'version'
        ],
        userbkgs: [
            'id', 'ctime', 'md5', 'altmd5', 'width', 'height', 'ext', 'owner', 'version'
        ]
    };
    var ALLOWED_WHERE_OPS = ['=', '!=', 'IS NULL'];
    var OPS = ['select', 'insert', 'update', 'delete'];
    var SELECT_KEYS = ['op', 'table', 'items', 'where', 'order'];
    var WRITE_KEYS = ['op', 'table', 'row', 'id'];
    var WHERE_KEYS = ['col', 'op', 'value'];
    var ORDER_KEYS = ['col', 'dir'];

    /**
     * @param {any} v
     * @returns {boolean}
     */
    function isDbPrimitive(v) {
        return v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
    }

    /**
     * @param {any} v
     * @returns {boolean}
     */
    function isDbId(v) {
        return typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
    }

    // SQL Intent statement/query composer (hardened to match src/lib/db-intents.ts)
    /** @param {any} intent */
    function executeIntent(intent) {
        return initDatabase().then(function (/** @type {any} */ db) {
            /** @param {string} msg @param {number} [code] */
            function validationError(msg, code) {
                var err = /** @type {any} */ (new Error(msg));
                err.code = code !== undefined ? code : -2;
                return err;
            }

            if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
                throw validationError('invalid db intent');
            }
            var op = intent.op;
            if (OPS.indexOf(op) === -1) {
                throw validationError('bad db op: ' + String(op));
            }
            var table = intent.table;
            if (typeof table !== 'string' || !Object.prototype.hasOwnProperty.call(ALLOWED_TABLES, table)) {
                throw validationError('unknown table: ' + String(table));
            }
            /** @type {string[]} */
            var allowedCols = (/** @type {any} */ (ALLOWED_TABLES))[table];
            var tableName = table.toUpperCase();

            var intentKeys = Object.keys(intent);
            var expectedKeys = op === 'select' ? SELECT_KEYS : WRITE_KEYS;
            for (var k = 0; k < intentKeys.length; k++) {
                if (expectedKeys.indexOf(intentKeys[k]) === -1) {
                    throw validationError('unexpected key on ' + op + ': ' + intentKeys[k]);
                }
            }

            /**
             * @param {string[]} cols
             * @param {string} what
             */
            function assertColumns(cols, what) {
                for (var i = 0; i < cols.length; i++) {
                    if (allowedCols.indexOf(cols[i]) === -1) {
                        throw validationError('unknown ' + what + ' column on ' + table + ': ' + cols[i]);
                    }
                }
            }

            if (op === 'insert') {
                if ('id' in intent && intent.id !== undefined) {
                    throw validationError('insert does not accept id');
                }
                var row = intent.row;
                if (!row || typeof row !== 'object' || Array.isArray(row)) {
                    throw validationError('insert requires row');
                }
                var cols = Object.keys(row);
                if (cols.length === 0) {
                    throw validationError('insert requires at least one column');
                }
                assertColumns(cols, 'insert');
                for (var ci = 0; ci < cols.length; ci++) {
                    if (!isDbPrimitive(row[cols[ci]])) {
                        throw validationError('insert values must be primitives');
                    }
                }
                if (!hasExclusiveLock) {
                    throw validationError('read-only secondary tab', -1);
                }
                var placeholders = cols.map(function () { return '?'; }).join(', ');
                var values = cols.map(function (c) { return row[c]; });
                var sql = 'INSERT INTO ' + tableName + ' (' + cols.join(', ') + ') VALUES (' + placeholders + ')';
                db.run(sql, values);
                var res = db.exec('SELECT last_insert_rowid() AS id');
                var insertId = res[0].values[0][0];
                dbDirtySinceBackup = true;
                flushDbSave();
                return Promise.resolve(insertId);
            }

            if (op === 'update') {
                var updateRow = intent.row;
                if (!updateRow || typeof updateRow !== 'object' || Array.isArray(updateRow)) {
                    throw validationError('update requires row');
                }
                var updateCols = Object.keys(updateRow);
                if (updateCols.length === 0) {
                    throw validationError('update requires at least one column');
                }
                assertColumns(updateCols, 'update');
                if (!isDbId(intent.id)) {
                    throw validationError('update requires string or numeric id');
                }
                for (var ui = 0; ui < updateCols.length; ui++) {
                    if (!isDbPrimitive(updateRow[updateCols[ui]])) {
                        throw validationError('update values must be primitives');
                    }
                }
                if (!hasExclusiveLock) {
                    throw validationError('read-only secondary tab', -1);
                }
                var setClauses = updateCols.map(function (c) { return c + ' = ?'; }).join(', ');
                var setVals = updateCols.map(function (c) { return updateRow[c]; });
                setVals.push(intent.id);

                var updateSql = 'UPDATE ' + tableName + ' SET ' + setClauses + ' WHERE id = ?';
                db.run(updateSql, setVals);
                var updatedRows = db.getRowsModified();
                dbDirtySinceBackup = true;
                flushDbSave();
                return Promise.resolve(updatedRows);
            }

            if (op === 'delete') {
                if ('row' in intent && intent.row !== undefined) {
                    throw validationError('delete does not accept row');
                }
                if (!isDbId(intent.id)) {
                    throw validationError('delete requires string or numeric id');
                }
                if (!hasExclusiveLock) {
                    throw validationError('read-only secondary tab', -1);
                }
                var delSql = 'DELETE FROM ' + tableName + ' WHERE id = ?';
                db.run(delSql, [intent.id]);
                var deletedRows = db.getRowsModified();
                dbDirtySinceBackup = true;
                flushDbSave();
                return Promise.resolve(deletedRows);
            }

            if (op === 'select') {
                var items = '*';
                if (intent.items !== undefined) {
                    if (!Array.isArray(intent.items)) {
                        throw validationError('items must be an array');
                    }
                    for (var ii = 0; ii < intent.items.length; ii++) {
                        if (typeof intent.items[ii] !== 'string') {
                            throw validationError('items entries must be strings');
                        }
                    }
                    assertColumns(intent.items, 'items');
                    items = intent.items.length > 0 ? intent.items.join(', ') : '*';
                }

                /** @type {string[]} */
                var selWhere = [];
                /** @type {any[]} */
                var selVals = [];
                if (intent.where !== undefined) {
                    if (!Array.isArray(intent.where)) {
                        throw validationError('where must be an array');
                    }
                    for (var wi = 0; wi < intent.where.length; wi++) {
                        var w = intent.where[wi];
                        if (!w || typeof w !== 'object' || Array.isArray(w)) {
                            throw validationError('where clause must be an object');
                        }
                        var wKeys = Object.keys(w);
                        for (var wki = 0; wki < wKeys.length; wki++) {
                            if (WHERE_KEYS.indexOf(wKeys[wki]) === -1) {
                                throw validationError('unexpected key in where clause: ' + wKeys[wki]);
                            }
                        }
                        if (typeof w.col !== 'string' || allowedCols.indexOf(w.col) === -1) {
                            throw validationError('unknown where column on ' + table + ': ' + String(w.col));
                        }
                        if (ALLOWED_WHERE_OPS.indexOf(w.op) === -1) {
                            throw validationError('bad where op: ' + String(w.op));
                        }
                        if (w.op === 'IS NULL') {
                            if ('value' in w && w.value !== undefined) {
                                throw validationError('IS NULL takes no value');
                            }
                            selWhere.push(w.col + ' IS NULL');
                        } else {
                            if (!isDbPrimitive(w.value)) {
                                throw validationError('where value must be a primitive');
                            }
                            selWhere.push(w.col + ' ' + w.op + ' ?');
                            selVals.push(w.value);
                        }
                    }
                }

                var selSql = 'SELECT ' + items + ' FROM ' + tableName;
                if (selWhere.length > 0) {
                    selSql += ' WHERE ' + selWhere.join(' AND ');
                }

                if (intent.order !== undefined) {
                    var orderObj = intent.order;
                    if (!orderObj || typeof orderObj !== 'object' || Array.isArray(orderObj)) {
                        throw validationError('order must be an object');
                    }
                    var oKeys = Object.keys(orderObj);
                    for (var oki = 0; oki < oKeys.length; oki++) {
                        if (ORDER_KEYS.indexOf(oKeys[oki]) === -1) {
                            throw validationError('unexpected key in order clause: ' + oKeys[oki]);
                        }
                    }
                    if (typeof orderObj.col !== 'string' || allowedCols.indexOf(orderObj.col) === -1) {
                        throw validationError('unknown order column on ' + table);
                    }
                    var dir = orderObj.dir === undefined ? 'asc' : orderObj.dir;
                    if (dir !== 'asc' && dir !== 'desc') {
                        throw validationError('order dir must be asc|desc');
                    }
                    selSql += ' ORDER BY ' + orderObj.col + ' ' + dir.toUpperCase();
                }

                var queryRes = db.exec(selSql, selVals);
                if (!queryRes || queryRes.length === 0) return '[]';

                var columns = queryRes[0].columns;
                var rows = queryRes[0].values.map(function (/** @type {any[]} */ rowArray) {
                    /** @type {Record<string, any>} */
                    var obj = {};
                    columns.forEach(function (/** @type {string} */ colName, /** @type {number} */ idx) {
                        obj[colName.toLowerCase()] = rowArray[idx];
                    });
                    return obj;
                });
                return JSON.stringify(rows);
            }

            throw validationError('Unsupported intent op: ' + op);
        });
    }

    // Audio & Camera instances
    /** @type {any} */
    var audioCapture = null;
    function getAudioCapture() {
        if (!audioCapture) {
            audioCapture = new AudioCapture();
            audioCapture.isRecordingPermitted = true;
        }
        return audioCapture;
    }

    // Sound player registry for Web Audio
    /** @type {Record<string, AudioBuffer>} */
    var soundBuffers = {};
    /** @type {Record<string, AudioBufferSourceNode>} */
    var activeSources = {};
    /** @type {AudioContext | null} */
    var audioCtx = null;
    function getAudioContext() {
        if (!audioCtx) {
            var Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
            if (Ctx) {
                audioCtx = new Ctx();
            }
        }
        return audioCtx;
    }

    // ---- Browser Host Client Interface ----
    /** @type {any} */
    var browserHost = {
        cameraPickerDialog: null,

        // ---- Database ----
        database_stmt: function (/** @type {any} */ raw) {
            try {
                var intent = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (!intent || typeof intent !== 'object' || Array.isArray(intent) || intent.op === 'select') {
                    return Promise.resolve(-2);
                }
                return executeIntent(intent).catch(function (/** @type {any} */ e) {
                    console.error('[browserClient] database_stmt error:', e);
                    if (e && e.code === -1) return -1;
                    return (e && e.code === -2) ? -2 : -3;
                });
            } catch (err) {
                console.error('[browserClient] malformed intent JSON:', err);
                return Promise.resolve(-2);
            }
        },

        database_query: function (/** @type {any} */ raw) {
            try {
                var intent = typeof raw === 'string' ? JSON.parse(raw) : raw;
                if (!intent || typeof intent !== 'object' || Array.isArray(intent) || intent.op !== 'select') {
                    return Promise.resolve('[]');
                }
                return executeIntent(intent).catch(function (/** @type {any} */ e) {
                    console.error('[browserClient] database_query error:', e);
                    return '[]';
                });
            } catch (err) {
                console.error('[browserClient] query JSON parse error:', err);
                return Promise.resolve('[]');
            }
        },

        database_flush: function () {
            return flushDbSave(true);
        },

        // ---- Settings & Resources ----
        io_getsettings: function () {
            return Promise.resolve('browser,false,YES,YES');
        },

        io_gettextresource: function (/** @type {string} */ filename) {
            var clean = typeof filename === 'string' ? filename.trim() : '';
            while (clean.indexOf('./') === 0) {
                clean = clean.slice(2);
            }
            if (!isSafeRelativeAppPath(clean)) {
                return Promise.resolve('');
            }
            return fetch('./' + clean)
                .then(function (res) {
                    if (!res.ok) return '';
                    return res.text();
                })
                .catch(function () {
                    return '';
                });
        },

        io_getLang: function () {
            return Promise.resolve(localStorage.getItem('localization') || null);
        },

        // ---- In-Memory Media LRU Cache ----
        // Avoids repetitive IndexedDB roundtrips for active sprite costumes and sound effects
        // (Mirrors the MediaCache.kt LRU architecture used on Android)
        // ---- Virtual File & Media I/O (with In-Memory LRU Cache) ----
        io_setfile: function (/** @type {string} */ name, /** @type {string} */ contents) {
            if (!hasExclusiveLock || !isSafeMediaBasename(name)) return Promise.resolve(null);
            return idbPut(STORE_MEDIA, name, contents).then(function () {
                putMediaCache(name, contents);
                return name;
            });
        },

        io_getfile: function (/** @type {string} */ name) {
            if (!isSafeMediaBasename(name)) return Promise.resolve('');
            var inMem = getMediaCache(name);
            if (inMem !== null) {
                return Promise.resolve(inMem);
            }
            return idbGet(STORE_MEDIA, name).then(function (val) {
                var res = val || '';
                if (res) putMediaCache(name, res);
                return res;
            });
        },

        io_remove: function (/** @type {string} */ name) {
            if (!hasExclusiveLock || !isSafeMediaBasename(name)) return Promise.resolve(false);
            return idbDelete(STORE_MEDIA, name).then(function () {
                removeMediaCache(name);
                if (sqlDb) {
                    try {
                        sqlDb.run('DELETE FROM PROJECTFILES WHERE MD5 = ?', [name]);
                        dbDirtySinceBackup = true;
                        flushDbSave();
                    } catch (_) {
                        /* ignore sqlite delete error */
                    }
                }
                return true;
            });
        },

        io_cleanassets: function (/** @type {string} */ fileType) {
            if (!hasExclusiveLock || !sqlDb) {
                return Promise.resolve(false);
            }
            var ext = fileType === 'wav' ? 'webm' : String(fileType || '').replace(/^\./, '');
            if (!ext) {
                return Promise.resolve(false);
            }
            var suffix = '.' + ext;

            /** @param {string} assetName */
            function isAssetInUse(assetName) {
                try {
                    var likePattern = '%' + escapeLike(assetName) + '%';
                    var projRes = sqlDb.exec(
                        'SELECT ID FROM PROJECTS WHERE JSON LIKE ? ESCAPE \'\\\' OR THUMBNAIL LIKE ? ESCAPE \'\\\' LIMIT 1',
                        [likePattern, likePattern]
                    );
                    if (projRes && projRes.length > 0 && projRes[0].values.length > 0) return true;

                    var shapeRes = sqlDb.exec(
                        'SELECT MD5 FROM USERSHAPES WHERE MD5 = ? OR ALTMD5 = ? LIMIT 1',
                        [assetName, assetName]
                    );
                    if (shapeRes && shapeRes.length > 0 && shapeRes[0].values.length > 0) return true;

                    var bkgRes = sqlDb.exec(
                        'SELECT MD5 FROM USERBKGS WHERE MD5 = ? OR ALTMD5 = ? LIMIT 1',
                        [assetName, assetName]
                    );
                    if (bkgRes && bkgRes.length > 0 && bkgRes[0].values.length > 0) return true;

                    return false;
                } catch (e) {
                    console.warn('[browserClient] io_cleanassets SQL error; failing closed for:', assetName, e);
                    return true;
                }
            }

            /** @type {Set<string>} */
            var candidates = new Set();
            try {
                var pfRes = sqlDb.exec(
                    'SELECT MD5 FROM PROJECTFILES WHERE MD5 LIKE ? ESCAPE \'\\\'',
                    ['%' + escapeLike(suffix)]
                );
                if (pfRes && pfRes.length > 0) {
                    for (var i = 0; i < pfRes[0].values.length; i++) {
                        var md5Key = pfRes[0].values[i][0];
                        if (typeof md5Key === 'string' && md5Key.endsWith(suffix)) {
                            candidates.add(md5Key);
                        }
                    }
                }
            } catch (e) {
                console.warn('[browserClient] io_cleanassets failed to scan PROJECTFILES:', e);
                return Promise.resolve(false);
            }

            return idbGetAllKeys(STORE_MEDIA).then(function (keys) {
                if (Array.isArray(keys)) {
                    for (var k = 0; k < keys.length; k++) {
                        if (typeof keys[k] === 'string' && keys[k].endsWith(suffix)) {
                            candidates.add(keys[k]);
                        }
                    }
                }
                /** @type {Promise<any>[]} */
                var deletions = [];
                var removedAny = false;
                candidates.forEach(function (name) {
                    if (!isAssetInUse(name)) {
                        removedAny = true;
                        removeMediaCache(name);
                        try {
                            sqlDb.run('DELETE FROM PROJECTFILES WHERE MD5 = ?', [name]);
                        } catch (_) { /* ignore */ }
                        deletions.push(idbDelete(STORE_MEDIA, name).catch(function () {}));
                    }
                });
                if (removedAny) {
                    dbDirtySinceBackup = true;
                    deletions.push(flushDbSave());
                }
                return Promise.all(deletions).then(function () { return true; });
            }, function (err) {
                console.warn('[browserClient] io_cleanassets failed to enumerate STORE_MEDIA:', err);
                return false;
            });
        },

        io_getmd5: function (/** @type {string} */ str) {
            return Promise.resolve(md5(str));
        },

        io_setmedia: function (/** @type {string} */ base64ContentStr, /** @type {string} */ ext) {
            if (!hasExclusiveLock) return Promise.resolve(null);
            try {
                var cleanData = base64ContentStr.indexOf(',') > -1 ? base64ContentStr.slice(base64ContentStr.indexOf(',') + 1) : base64ContentStr;
                var hash = md5(cleanData);
                var filename = hash + '.' + ext;
                if (!isSafeMediaBasename(filename)) return Promise.resolve(null);
                return idbPut(STORE_MEDIA, filename, cleanData).then(function () {
                    putMediaCache(filename, cleanData);
                    return filename;
                });
            } catch (e) {
                console.error('[browserClient] io_setmedia error:', e);
                return Promise.resolve(null);
            }
        },

        io_setmedianame: function (/** @type {string} */ encodedData, /** @type {string} */ key, /** @type {string} */ ext) {
            if (!hasExclusiveLock) return Promise.resolve(null);
            try {
                var suffix = '.' + ext;
                var filename = key.toLowerCase().endsWith(suffix.toLowerCase()) ? key : (key + suffix);
                if (!isSafeMediaBasename(filename)) return Promise.resolve(null);
                var cleanData = encodedData.indexOf(',') > -1 ? encodedData.slice(encodedData.indexOf(',') + 1) : encodedData;
                return idbPut(STORE_MEDIA, filename, cleanData).then(function () {
                    putMediaCache(filename, cleanData);
                    return filename;
                });
            } catch (e) {
                console.error('[browserClient] io_setmedianame error:', e);
                return Promise.resolve(null);
            }
        },

        io_getmedia: function (/** @type {string} */ file) {
            if (!file) return Promise.resolve('');
            if (file.indexOf('data:') === 0) {
                return Promise.resolve(file);
            }

            var inMemory = getMediaCache(file);
            if (inMemory !== null) {
                return Promise.resolve(inMemory);
            }

            return idbGet(STORE_MEDIA, file).then(function (cached) {
                if (cached && typeof cached === 'string') {
                    var clean = cached.indexOf('data:') === 0 ? (cached.split(',')[1] || cached) : cached;
                    putMediaCache(file, clean);
                    return clean;
                }

                // Check SQLite PROJECTFILES table
                if (sqlDb) {
                    try {
                        var res = sqlDb.exec('SELECT CONTENTS FROM PROJECTFILES WHERE MD5 = ?', [file]);
                        if (res && res.length > 0 && res[0].values.length > 0) {
                            var rowVal = res[0].values[0][0];
                            if (rowVal && typeof rowVal === 'string') {
                                var cleanRow = rowVal.indexOf('data:') === 0 ? (rowVal.split(',')[1] || rowVal) : rowVal;
                                if (hasExclusiveLock) {
                                    idbPut(STORE_MEDIA, file, cleanRow).catch(function () {});
                                }
                                putMediaCache(file, cleanRow);
                                return cleanRow;
                            }
                        }
                    } catch (_) {
                        /* ignore sqlite read error */
                    }
                }

                // Try with alternative extension naming
                var altKey = file.indexOf('.') > -1 ? file.split('.')[0] : (file + '.png');
                var altInMemory = getMediaCache(altKey);
                if (altInMemory !== null) {
                    return altInMemory;
                }

                return idbGet(STORE_MEDIA, altKey).then(function (altCached) {
                    if (altCached && typeof altCached === 'string') {
                        var cleanAlt = altCached.indexOf('data:') === 0 ? (altCached.split(',')[1] || altCached) : altCached;
                        putMediaCache(altKey, cleanAlt);
                        putMediaCache(file, cleanAlt);
                        return cleanAlt;
                    }

                    var assetPath = file;
                    if (assetPath.indexOf('/') === -1) {
                        assetPath = 'assets/' + file;
                    }
                    while (assetPath.indexOf('./') === 0) {
                        assetPath = assetPath.slice(2);
                    }
                    if (!isSafeRelativeAppPath(assetPath)) {
                        return '';
                    }
                    return fetch('./' + assetPath)
                        .then(function (response) {
                            if (!response.ok) throw new Error('Asset 404: ' + assetPath);
                            return response.blob();
                        })
                        .then(function (blob) {
                            return new Promise(function (resolve) {
                                var reader = new FileReader();
                                reader.onloadend = function () {
                                    var resStr = reader.result;
                                    var b64 = String(resStr).split(',')[1] || '';
                                    putMediaCache(file, b64);
                                    resolve(b64);
                                };
                                reader.readAsDataURL(blob);
                            });
                        })
                        .catch(function () {
                            return '';
                        });
                });
            });
        },

        io_getAudioData: function (/** @type {string} */ name) {
            if (!isSafeMediaBasename(name)) return Promise.resolve(null);
            var ext = (name.split('.').pop() || '').toLowerCase();
            var mime = AUDIO_MIME_BY_EXT[ext];
            if (!mime) return Promise.resolve(null);

            /** @param {string} val */
            function toDataUri(val) {
                if (val.indexOf('data:audio/') === 0) return val;
                var clean = val.indexOf(',') > -1 ? val.slice(val.indexOf(',') + 1) : val;
                return 'data:' + mime + ';base64,' + clean;
            }

            // 1. Check bundled sounds/<name> first
            return fetch('./sounds/' + name)
                .then(function (res) {
                    if (!res || !res.ok) return null;
                    var contentType = (res.headers && typeof res.headers.get === 'function')
                        ? (res.headers.get('content-type') || '').toLowerCase()
                        : '';
                    if (contentType.indexOf('text/html') === 0) return null;
                    return res.blob().then(function (blob) {
                        return new Promise(function (resolve) {
                            var reader = new FileReader();
                            reader.onloadend = function () {
                                if (typeof reader.result !== 'string' || reader.result.indexOf(',') === -1) {
                                    resolve(null);
                                    return;
                                }
                                var b64 = reader.result.slice(reader.result.indexOf(',') + 1);
                                resolve('data:' + mime + ';base64,' + b64);
                            };
                            reader.onerror = function () { resolve(null); };
                            reader.readAsDataURL(blob);
                        });
                    });
                })
                .catch(function () { return null; })
                .then(function (bundledUri) {
                    if (bundledUri) return bundledUri;

                    // 2. Check mediaCache / STORE_MEDIA / PROJECTFILES
                    var inMem = getMediaCache(name);
                    if (inMem !== null) return toDataUri(inMem);

                    return idbGet(STORE_MEDIA, name).then(function (val) {
                        if (val && typeof val === 'string') {
                            putMediaCache(name, val);
                            return toDataUri(val);
                        }
                        if (sqlDb) {
                            try {
                                var res = sqlDb.exec('SELECT CONTENTS FROM PROJECTFILES WHERE MD5 = ?', [name]);
                                if (res && res.length > 0 && res[0].values.length > 0) {
                                    var rowVal = res[0].values[0][0];
                                    if (rowVal && typeof rowVal === 'string') {
                                        putMediaCache(name, rowVal);
                                        return toDataUri(rowVal);
                                    }
                                }
                            } catch (_) {
                                /* ignore sqlite read error */
                            }
                        }
                        return null;
                    });
                });
        },

        // ---- Sound Playback ----
        io_registersound: function (/** @type {string} */ dir, /** @type {string} */ name) {
            if (dir === 'Documents') {
                return browserHost.io_getmedia(name).then(function (/** @type {string | null} */ b64) {
                    if (!b64) return;
                    var ext = (name.split('.').pop() || 'wav').toLowerCase();
                    var mime = AUDIO_MIME_BY_EXT[ext] || 'audio/wav';
                    var dataUrl = b64.startsWith('data:') ? b64 : ('data:' + mime + ';base64,' + b64);
                    return fetch(dataUrl)
                        .then(function (res) {
                            if (!res.ok) throw new Error('HTTP ' + res.status);
                            return res.arrayBuffer();
                        })
                        .then(function (buf) {
                            var ctx = getAudioContext();
                            if (ctx) {
                                return ctx.decodeAudioData(buf).then(function (decoded) {
                                    soundBuffers[name] = decoded;
                                });
                            }
                            return undefined;
                        });
                }).catch(function (/** @type {unknown} */ e) {
                    console.warn('[browserClient] registerSound (Documents) error:', name, e);
                });
            }
            // Strip legacy iOS/HTML5 prefix if present
            var cleanDir = (dir || '').replace(/^HTML5\/?/, '');
            if (!cleanDir || cleanDir === '') {
                cleanDir = 'sounds';
            }
            cleanDir = cleanDir.replace(/\/+$/, '');
            var cleanName = String(name || '').replace(/^\/+/, '');
            var url = cleanDir + '/' + cleanName;
            if (!isSafeRelativeAppPath(url) || !isSafeRelativeAppPath(cleanName)) {
                return Promise.resolve();
            }
            return fetch('./' + url)
                .then(function (res) {
                    if (!res.ok) {
                        // Fallback: try root sounds/ if not already attempted
                        if (!url.startsWith('sounds/')) {
                            return fetch('./sounds/' + cleanName).then(function (r2) {
                                if (!r2.ok) throw new Error('HTTP ' + r2.status);
                                return r2.arrayBuffer();
                            });
                        }
                        throw new Error('HTTP ' + res.status);
                    }
                    return res.arrayBuffer();
                })
                .then(function (buf) {
                    var ctx = getAudioContext();
                    if (ctx) {
                        return ctx.decodeAudioData(buf).then(function (decoded) {
                            soundBuffers[name] = decoded;
                        });
                    }
                    return undefined;
                })
                .catch(function (e) {
                    console.warn('[browserClient] registerSound error:', name, e);
                });
        },

        io_playsound: function (/** @type {string} */ name) {
            var ctx = getAudioContext();
            var notifyDone = function () {
                var hostBridge = /** @type {any} */ (window).PlatformBridge || /** @type {any} */ (window).iOS;
                if (hostBridge && hostBridge.soundDone) {
                    hostBridge.soundDone(name);
                }
            };
            if (ctx && soundBuffers[name]) {
                if (ctx.state === 'suspended') {
                    ctx.resume().catch(function () {});
                }
                var source = ctx.createBufferSource();
                source.buffer = soundBuffers[name];
                source.connect(ctx.destination);
                source.onended = function () {
                    if (activeSources[name] === source) {
                        delete activeSources[name];
                    }
                    notifyDone();
                };
                activeSources[name] = source;
                source.start(0);
            } else {
                // Sound not registered or AudioContext not ready: notify done immediately
                // so the thread / green block does not stall (parity with Electron and Android).
                setTimeout(notifyDone, 1);
            }
        },

        io_stopsound: function (/** @type {string | string[]} */ nameArg) {
            var name = Array.isArray(nameArg) ? nameArg[0] : nameArg;
            if (name && activeSources[name]) {
                try {
                    activeSources[name].stop(0);
                } catch (_) { /* ignore already stopped */ }
                delete activeSources[name];
            } else if (!name) {
                Object.keys(activeSources).forEach(function (k) {
                    try {
                        activeSources[k].stop(0);
                    } catch (_) { /* ignore already stopped */ }
                    delete activeSources[k];
                });
            }
        },

        // ---- Microphone Recording (via webav.js) ----
        recordsound_recordstart: function () {
            return getAudioCapture().startRecord();
        },

        recordsound_recordstop: function () {
            return getAudioCapture().stopRecord();
        },

        recordsound_volume: function () {
            return getAudioCapture().getVolume();
        },

        recordsound_startplay: function () {
            return getAudioCapture().startPlay();
        },

        recordsound_stopplay: function () {
            getAudioCapture().stopPlay();
        },

        recordsound_recordclose: function (/** @type {string} */ keep) {
            try {
                var capture = getAudioCapture();
                if (keep === 'YES') {
                    return capture.waitForStop().then(function () {
                        var blob = capture.captureRecordingAsBlob();
                        if (!blob) return undefined;
                        var filename = capture.getId();
                        return new Promise(function (resolve) {
                            var fileReader = new FileReader();
                            fileReader.onload = function () {
                                var result = fileReader.result;
                                var b64 = String(result).split(',')[1];
                                browserHost.io_setmedianame(b64, filename, 'webm').then(function () {
                                    resolve(undefined);
                                }).catch(function () {
                                    resolve(undefined);
                                });
                            };
                            fileReader.onerror = function () {
                                resolve(undefined);
                            };
                            fileReader.readAsDataURL(blob);
                        });
                    });
                } else {
                    return capture.stopRecord();
                }
            } catch (e) {
                console.error('[browserClient] recordsound_recordclose error:', e);
                return Promise.resolve();
            }
        },

        // ---- Camera Photo Capture (via webav.js) ----
        scratchjr_startfeed: function (/** @type {string} */ str) {
            var data = JSON.parse(str);
            if (!browserHost.cameraPickerDialog) {
                browserHost.cameraPickerDialog = new CameraPickerDialog(data);
                browserHost.cameraPickerDialog.show();
            }
        },

        scratchjr_stopfeed: function () {
            if (browserHost.cameraPickerDialog) {
                browserHost.cameraPickerDialog.hide();
                browserHost.cameraPickerDialog = null;
            }
        },

        scratchjr_choosecamera: function () {},

        scratchjr_cameracheck: function () {
            return '1';
        },

        scratchjr_captureimage: function (/** @type {() => void} */ whenDone) {
            var cam = /** @type {any} */ (window).Camera;
            if (browserHost.cameraPickerDialog) {
                var imgData = browserHost.cameraPickerDialog.snapshot();
                if (imgData) {
                    var base64NoPrefix = imgData.split(',')[1];
                    if (cam && cam.processimage) {
                        cam.processimage(base64NoPrefix);
                    }
                } else {
                    if (cam && cam.processimage) {
                        cam.processimage('error getting a still');
                    }
                }
            } else {
                if (cam && cam.processimage) {
                    cam.processimage('error getting a still');
                }
            }
            if (whenDone) { whenDone(); }
        },

        // ---- Export & Sharing (Browser File Downloads) ----
        sendExportedSjr: function (/** @type {string} */ dataB64, /** @type {string} */ suggestedName) {
            flushDbSave(true);
            try {
                var bytes = decodeBoundedBase64Bytes(dataB64);
                if (!bytes) return Promise.resolve(null);
                var blob = new Blob([bytes], { type: 'application/x-scratchjr-project' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                var filename = sanitizeExportFilename(suggestedName, 'Project', '.sjr');
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
                return Promise.resolve(filename);
            } catch (err) {
                console.error('[browserClient] Export SJR error:', err);
                return Promise.resolve(null);
            }
        },

        sendExportedPng: function (/** @type {string} */ dataUrl, /** @type {string} */ suggestedName) {
            try {
                var m = /^data:image\/png;base64,([\s\S]+)$/.exec(dataUrl || '');
                if (!m) return Promise.resolve(null);
                var bytes = decodeBoundedBase64Bytes(m[1]);
                if (!bytes) return Promise.resolve(null);
                var filename = sanitizeExportFilename(suggestedName, 'Stage', '.png');
                var a = document.createElement('a');
                a.href = dataUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                return Promise.resolve(filename);
            } catch (err) {
                console.error('[browserClient] Export PNG error:', err);
                return Promise.resolve(null);
            }
        },

        sendSjrUsingShareDialog: function (/** @type {string} */ fileName, /** @type {string} */ _emailSubject, /** @type {string} */ _emailBody, /** @type {string} */ _shareType, /** @type {string} */ b64data) {
            return browserHost.sendExportedSjr(b64data, fileName);
        },

        openImportSjrDialog: function () {
            var input = document.createElement('input');
            input.type = 'file';
            input.accept = '.sjr,.zip,.sqllite,.sqlite,.db';
            input.onchange = function (/** @type {any} */ e) {
                if (e.target && e.target.files && e.target.files.length > 0) {
                    var file = e.target.files[0];
                    if (typeof window !== 'undefined' && /** @type {any} */ (window).Home && typeof (/** @type {any} */ (window).Home.importProjectFile) === 'function') {
                        /** @type {any} */ (window).Home.importProjectFile(file);
                        return;
                    }
                    var ext = (file.name.split('.').pop() || '').toLowerCase();
                    var bridge = /** @type {any} */ (window).PlatformBridge;
                    if (ext === 'sqlite' || ext === 'sqllite' || ext === 'db') {
                        var r = new FileReader();
                        r.onload = function () {
                            if (bridge && bridge.loadProjectsFromSqlite) {
                                bridge.loadProjectsFromSqlite(r.result);
                            }
                        };
                        r.readAsArrayBuffer(file);
                        return;
                    }
                    var reader = new FileReader();
                    reader.onload = function () {
                        var resStr = reader.result;
                        var b64 = String(resStr).split(',')[1] || '';
                        if (bridge && bridge.loadProjectFromSjr) {
                            bridge.loadProjectFromSjr(b64);
                        }
                    };
                    reader.readAsDataURL(file);
                }
            };
            input.click();
        },

        /** @type {Array<() => void>} */
        importProjectCallbacks: [],
        onImportProjectRequest: function (/** @type {() => void} */ callback) {
            if (typeof callback === 'function') {
                browserHost.importProjectCallbacks.push(callback);
            }
        },

        /** @type {Array<() => void>} */
        exportProjectCallbacks: [],
        onExportProjectRequest: function (/** @type {() => void} */ callback) {
            if (typeof callback === 'function') {
                browserHost.exportProjectCallbacks.push(callback);
            }
        },

        /** @type {Array<() => void>} */
        exportStageCallbacks: [],
        onExportStageRequest: function (/** @type {() => void} */ callback) {
            if (typeof callback === 'function') {
                browserHost.exportStageCallbacks.push(callback);
            }
        },

        triggerExportProject: function () {
            if (browserHost.exportProjectCallbacks.length > 0) {
                for (var i = 0; i < browserHost.exportProjectCallbacks.length; i++) {
                    try {
                        browserHost.exportProjectCallbacks[i]();
                    } catch (err) {
                        console.error('[browserClient] Export callback error:', err);
                    }
                }
                return true;
            }
            return false;
        },

        // ---- Misc Host Hooks ----
        deviceName: function () {
            return 'Web Browser';
        },

        sendAppClosedAcked: function () {},
        analyticsEvent: function () {},

        onDatabaseRestored: function () {},
        onKeyboardShortcut: function () {},
        onAppClose: function () {}
    };

    // Global shortcut listener for browser window (Ctrl+S to save, Ctrl+O to open/import, Ctrl+Z/Y undo/redo, Ctrl+N new project)
    if (typeof window !== 'undefined' && opts.registerWindowListeners !== false) {
        window.addEventListener('keydown', function (/** @type {KeyboardEvent} */ e) {
            if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                var key = e.key.toLowerCase();
                var syntheticEvt = {
                    preventDefault: function () {},
                    stopPropagation: function () {},
                    timeStamp: performance.now(),
                    touches: undefined
                };
                if (key === 's') {
                    e.preventDefault();
                    var scratchJrGlobal = /** @type {any} */ (window).ScratchJr;
                    if (scratchJrGlobal && scratchJrGlobal.saveProject) {
                        scratchJrGlobal.saveProject(null, function () {});
                    }
                    flushDbSave(true);
                } else if (key === 'o') {
                    e.preventDefault();
                    browserHost.openImportSjrDialog();
                } else if (key === 'z' && !e.shiftKey) {
                    e.preventDefault();
                    var undoGlobal = /** @type {any} */ (window).Undo;
                    if (undoGlobal && undoGlobal.prevStep) {
                        undoGlobal.prevStep(syntheticEvt);
                    }
                } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
                    e.preventDefault();
                    var redoGlobal = /** @type {any} */ (window).Undo;
                    if (redoGlobal && redoGlobal.nextStep) {
                        redoGlobal.nextStep(syntheticEvt);
                    }
                } else if (key === 'n') {
                    e.preventDefault();
                    var homeGlobal = /** @type {any} */ (window).Home;
                    if (homeGlobal && homeGlobal.createNewProject) {
                        homeGlobal.createNewProject();
                    }
                }
            }
        });
    }

    return {
        browserHost: browserHost,
        ALLOWED_TABLES: ALLOWED_TABLES,
        ALLOWED_WHERE_OPS: ALLOWED_WHERE_OPS,
        executeIntent: executeIntent,
        initDatabase: initDatabase,
        acquireWebLock: acquireWebLock,
        flushDbSave: flushDbSave,
        doActualDbSave: doActualDbSave,
        getMediaCache: getMediaCache,
        putMediaCache: putMediaCache,
        removeMediaCache: removeMediaCache,
        triggerLeave: onLeave,
        triggerBfcacheRestore: handleBfcacheRestore,
        getState: function () {
            return {
                hasExclusiveLock: hasExclusiveLock,
                hasReleaseLock: Boolean(releaseExclusiveLock),
                sqlDb: sqlDb
            };
        }
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createBrowserClient: createBrowserClient };
} else if (typeof window !== 'undefined' && !window.scratchjr && typeof AndroidInterface === 'undefined') {
    var browserClientInstance = createBrowserClient();
    /** @type {any} */ (window).tablet = browserClientInstance.browserHost;
    /** @type {any} */ (window).scratchjr = browserClientInstance.browserHost;
    browserClientInstance.initDatabase().catch(function (/** @type {any} */ err) {
        console.error('[browserClient] Early DB init failed:', err);
    });
}
