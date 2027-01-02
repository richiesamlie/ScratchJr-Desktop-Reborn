// Host client loader: runs on every root page before the app bundle.
//
// Order matters: webav.js (host-agnostic AudioCapture/CameraPickerDialog)
// loads first, then the host-specific client:
//   - Electron (window.scratchjr from preload): electronClient.js
//   - Android WebView (AndroidInterface): webhost.js (JS host shim; the
//     native interface covers storage/DB, the shim adds camera/record)
//   - Browser / PWA: browserClient.js (in-browser sql.js WASM + IndexedDB)

(function () {
    if (typeof window !== 'undefined') {
        if (/** @type {any} */ (window).__scratchjrHostLoaded) {
            return;
        }
        /** @type {any} */ (window).__scratchjrHostLoaded = true;
    }

    /** @param {string} src */
    function load(src) {
        var el = document.createElement('script');
        el.src = src;
        el.async = false;
        document.head.appendChild(el);
    }

    load('../webav.js');

    var isTauri = Boolean(
        (typeof window !== 'undefined' && (window.__TAURI_INTERNALS__ || window.__TAURI__))
        || (typeof window !== 'undefined' && window.location
            && (window.location.hostname === 'tauri.localhost'
                || window.location.protocol === 'tauri:'))
    );

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        if (isTauri) {
            navigator.serviceWorker.getRegistrations().then(function (registrations) {
                for (var i = 0; i < registrations.length; i++) {
                    registrations[i].unregister();
                }
            }).catch(function () {});
        } else if (!window.scratchjr && typeof AndroidInterface === 'undefined'
            && window.location && window.location.protocol.startsWith('http')) {
            window.addEventListener('load', function () {
                navigator.serviceWorker.register('./sw.js').catch(function () {});
            });
        }
    }

    if (isTauri) {
        load('../tauriClient.js');
    } else if (window.scratchjr) {
        load('../electronClient.js');
    } else if (typeof AndroidInterface !== 'undefined') {
        load('../webhost.js');
    } else {
        load('../sql-wasm.js');
        load('../browserClient.js');
    }
}());

