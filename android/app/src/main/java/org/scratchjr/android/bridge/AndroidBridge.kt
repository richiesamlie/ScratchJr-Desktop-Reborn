package org.scratchjr.android.bridge

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.scratchjr.android.MainActivity
import org.scratchjr.android.database.AndroidDatabaseManager
import org.scratchjr.android.utils.CryptoUtils
import org.scratchjr.android.utils.IoUtils
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets

class AndroidBridge(
    private val activity: MainActivity,
    private val db: AndroidDatabaseManager
) {
    companion object {
        private const val TAG = "AndroidBridge"
    }

    // ----------------------------------------------------
    // Database Operations
    // ----------------------------------------------------

    @JavascriptInterface
    fun database_stmt(jsonStr: String): String {
        return db.executeStmt(jsonStr)
    }

    @JavascriptInterface
    fun database_query(jsonStr: String): String {
        return db.executeQuery(jsonStr)
    }

    // ----------------------------------------------------
    // Settings & Resources
    // ----------------------------------------------------

    @JavascriptInterface
    fun io_getsettings(): String {
        // CSV contract consumed by entry/home.ts + entry/editor.ts doNext:
        //   mediaPath,isTablet,isDebug,isAnalytics
        // isTablet '0' makes PlatformBridge.path = mediaPath + '/' — but that is a
        // device filesystem path, useless as a URL inside the WebView origin, so
        // every PlatformBridge.path consumer would 404 (audit finding: user PNGs
        // broke in the first port). Desktop sends 'false' (path stays undefined and
        // media flows through the base64 getmedia path); Android matches that.
        // Fields 2/3 gate Record/Camera UI availability; PackageManager knows
        // whether the hardware exists.
        val mediaPath = db.mediaDirectory.absolutePath
        val hasCamera = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
        val hasMic = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_MICROPHONE)
        return "$mediaPath,false,${if (hasMic) "YES" else "NO"},${if (hasCamera) "YES" else "NO"}"
    }

    @JavascriptInterface
    fun io_gettextresource(filename: String): String {
        return try {
            // Renderer callers pass app-root-relative paths like "./settings.json"
            // or "svglibrary/Cat.svg"; AssetManager does not normalize "./" or
            // duplicate separators the way Node fs does, so normalize here.
            val normalized = filename.replace("\\", "/")
                .removePrefix("./")
                .removePrefix("/")
            val segments = normalized.split("/").filter { it.isNotEmpty() && it != "." }
            if (segments.isEmpty() || segments.any { it == ".." }) {
                Log.w(TAG, "io_gettextresource rejected traversal path: $filename")
                return ""
            }
            val safePath = "www/${segments.joinToString("/")}"
            activity.assets.open(safePath).bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
        } catch (e: Exception) {
            Log.e(TAG, "io_gettextresource error for $filename", e)
            ""
        }
    }

    @JavascriptInterface
    fun io_getLang(): String? {
        val locale = activity.resources.configuration.locales[0]
        return locale?.language
    }

    // ----------------------------------------------------
    // File I/O
    // ----------------------------------------------------

    @JavascriptInterface
    fun io_setfile(name: String, contents: String): String {
        val success = db.saveProjectFile(name, contents)
        return if (success) name else "-1"
    }

    @JavascriptInterface
    fun io_getfile(name: String): String {
        return db.readProjectFile(name) ?: ""
    }

    @JavascriptInterface
    fun io_remove(name: String): Boolean {
        return db.removeProjectFile(name)
    }

    @JavascriptInterface
    fun io_cleanassets(fileType: String): Boolean {
        return db.cleanProjectFiles(fileType)
    }

    @JavascriptInterface
    fun io_getmd5(content: String): String {
        return CryptoUtils.md5(content)
    }

    // ----------------------------------------------------
    // Media Streaming I/O
    // ----------------------------------------------------

    @JavascriptInterface
    fun io_getmedia(file: String): String {
        return db.readProjectFile(file) ?: ""
    }

    @JavascriptInterface
    fun io_setmedia(base64Str: String, ext: String): String {
        val clean = if (base64Str.contains(",")) base64Str.substringAfter(",") else base64Str
        val md5 = CryptoUtils.md5(clean)
        val filename = "$md5.$ext"
        return if (db.saveProjectFile(filename, clean)) filename else ""
    }

    @JavascriptInterface
    fun io_setmedianame(base64Str: String, name: String, ext: String): String {
        val filename = if (name.endsWith(".$ext", ignoreCase = true)) name else "$name.$ext"
        return if (db.saveProjectFile(filename, base64Str)) filename else ""
    }

    @JavascriptInterface
    fun io_getAudioData(name: String): String? {
        // Desktop contract (ipc-handlers.ts io_getAudioData): resolve from the
        // app's bundled sounds/ first, fall back to user media; return a
        // data: URI that loadSoundFromDataURI can feed to an Audio element.
        // Bundled sounds live in assets/www/sounds/.
        val cleanName = name.replace("\\", "/").removePrefix("./").removePrefix("/")
        if (cleanName.isEmpty() || File(cleanName).name != cleanName || cleanName == "." || cleanName == "..") {
            Log.w(TAG, "io_getAudioData rejected invalid name: $name")
            return null
        }
        val mime = when {
            cleanName.endsWith(".mp3", ignoreCase = true) -> "audio/mp3"
            cleanName.endsWith(".wav", ignoreCase = true) -> "audio/wav"
            cleanName.endsWith(".webm", ignoreCase = true) -> "audio/webm"
            cleanName.endsWith(".ogg", ignoreCase = true) -> "audio/ogg"
            cleanName.endsWith(".m4a", ignoreCase = true) || cleanName.endsWith(".aac", ignoreCase = true) -> "audio/mp4"
            else -> return null
        }
        val bundled = try {
            activity.assets.open("www/sounds/$cleanName").use { it.readBytes() }
        } catch (e: Exception) {
            null
        }
        val bytes = bundled ?: try {
            val rawB64 = db.readProjectFile(cleanName) ?: return null
            val cleanB64 = if (rawB64.contains(",")) rawB64.substringAfter(",") else rawB64
            Base64.decode(cleanB64, Base64.DEFAULT)
        } catch (e: Exception) {
            Log.e(TAG, "io_getAudioData error for $cleanName", e)
            null
        } ?: return null
        return "data:$mime;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
    }

    // ----------------------------------------------------
    // Sound playback (contract: ScratchJrBridge in globals.d.ts;
    // desktop implements these in electronClient.js with HTML Audio)
    // ----------------------------------------------------

    private val audioLock = Any()
    private val currentAudio = mutableMapOf<String, String>()
    private val playingAudio = mutableMapOf<String, android.media.MediaPlayer>()
    private val playingTempFiles = mutableMapOf<String, File>()

    /** Called by ScratchAudio.addSound: preload a sound and cache its data URI. */
    @JavascriptInterface
    fun io_registersound(dir: String, name: String) {
        val cached = synchronized(audioLock) { currentAudio[name] }
        if (cached.isNullOrEmpty()) {
            val dataUri = io_getAudioData(name)
            if (!dataUri.isNullOrEmpty()) {
                synchronized(audioLock) {
                    currentAudio[name] = dataUri
                }
            } else {
                // Desktop tolerates missing sounds: soundDone fires so script
                // blocks keep progressing (electronClient.js io_playsound).
                Log.w(TAG, "io_registersound: no data for $name (will retry on play)")
            }
        }
    }

    /** Play a registered sound; on completion notify the web layer via
     *  PlatformBridge.soundDone so green sound blocks advance. */
    @JavascriptInterface
    fun io_playsound(name: String) {
        var dataUri = synchronized(audioLock) { currentAudio[name] }
        if (dataUri.isNullOrEmpty()) {
            dataUri = io_getAudioData(name)
            if (!dataUri.isNullOrEmpty()) {
                synchronized(audioLock) {
                    currentAudio[name] = dataUri
                }
            }
        }
        if (dataUri.isNullOrEmpty()) {
            Log.w(TAG, "io_playsound: unregistered sound $name - skipping")
            notifySoundDone(name)
            return
        }
        var player: android.media.MediaPlayer? = null
        var tmp: File? = null
        try {
            val prevPair = synchronized(audioLock) {
                Pair(playingAudio.remove(name), playingTempFiles.remove(name))
            }
            prevPair.first?.let {
                try { it.stop() } catch (_: Exception) {}
                it.release()
            }
            prevPair.second?.delete()

            val bytes = Base64.decode(dataUri.substringAfter(","), Base64.DEFAULT)
            val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
            tmp = File(activity.cacheDir, "snd_${safe}_${System.nanoTime()}")
            tmp.writeBytes(bytes)

            val createdPlayer = android.media.MediaPlayer()
            player = createdPlayer
            val capturedTmp = tmp
            createdPlayer.setDataSource(capturedTmp.absolutePath)
            createdPlayer.setOnCompletionListener { mp ->
                mp.release()
                synchronized(audioLock) {
                    if (playingAudio[name] === mp) {
                        playingAudio.remove(name)
                    }
                    if (playingTempFiles[name] === capturedTmp) {
                        playingTempFiles.remove(name)
                    }
                }
                capturedTmp.delete()
                notifySoundDone(name)
            }
            createdPlayer.setOnErrorListener { mp, _, _ ->
                mp.release()
                synchronized(audioLock) {
                    if (playingAudio[name] === mp) {
                        playingAudio.remove(name)
                    }
                    if (playingTempFiles[name] === capturedTmp) {
                        playingTempFiles.remove(name)
                    }
                }
                capturedTmp.delete()
                notifySoundDone(name)
                true
            }
            createdPlayer.setVolume(0.8f, 0.8f)
            createdPlayer.prepare()
            val displacedPair = synchronized(audioLock) {
                val displaced = Pair(playingAudio[name], playingTempFiles[name])
                playingAudio[name] = createdPlayer
                playingTempFiles[name] = capturedTmp
                displaced
            }
            displacedPair.first?.let {
                try { it.stop() } catch (_: Exception) {}
                it.release()
            }
            displacedPair.second?.delete()
            createdPlayer.start()
        } catch (e: Exception) {
            val capturedTmp = tmp
            val createdPlayer = player
            synchronized(audioLock) {
                if (createdPlayer != null && playingAudio[name] === createdPlayer) {
                    playingAudio.remove(name)
                }
                if (capturedTmp != null && playingTempFiles[name] === capturedTmp) {
                    playingTempFiles.remove(name)
                }
            }
            createdPlayer?.let {
                try { it.release() } catch (_: Exception) {}
            }
            capturedTmp?.delete()
            Log.e(TAG, "io_playsound failed for $name", e)
            notifySoundDone(name)
        }
    }

    @JavascriptInterface
    fun io_stopsound(name: String) {
        if (name.isEmpty()) {
            stopAllSounds()
            return
        }
        val pair = synchronized(audioLock) {
            Pair(playingAudio.remove(name), playingTempFiles.remove(name))
        }
        pair.first?.let {
            try { it.stop() } catch (_: Exception) {}
            it.release()
        }
        pair.second?.delete()
        notifySoundDone(name)
    }

    fun stopAllSounds() {
        val entries = synchronized(audioLock) {
            val players = playingAudio.values.toList()
            val files = playingTempFiles.values.toList()
            playingAudio.clear()
            playingTempFiles.clear()
            Pair(players, files)
        }
        for (mp in entries.first) {
            try { mp.stop() } catch (_: Exception) {}
            mp.release()
        }
        for (f in entries.second) {
            f.delete()
        }
    }

    private fun notifySoundDone(name: String) {
        val quotedName = org.json.JSONObject.quote(name)
        activity.webView.post {
            activity.webView.evaluateJavascript(
                "if (window.PlatformBridge && window.PlatformBridge.soundDone) { window.PlatformBridge.soundDone($quotedName); }",
                null
            )
        }
    }

    // ----------------------------------------------------
    // Device & Lifecycle
    // ----------------------------------------------------

    @JavascriptInterface
    fun deviceName(): String {
        return "Android ${Build.MODEL}"
    }

    @JavascriptInterface
    fun sendAppClosedAcked() {
        Log.d(TAG, "Renderer acknowledged app close")
    }

    @JavascriptInterface
    fun analyticsEvent(category: String, action: String, usageLabel: String, value: Int) {
        Log.d(TAG, "Analytics: $category / $action / $usageLabel ($value)")
    }

    // ----------------------------------------------------
    // Camera (renderer-side getUserMedia does the real work via
    // CameraPickerDialog; these feed PlatformBridge state + permission)
    // ----------------------------------------------------

    /** Returns "1"/"0": Paint.ts gates the paint-editor camera tool on this. */
    @JavascriptInterface
    fun scratchjr_cameracheck(): String {
        val hasCamera = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
        return if (hasCamera &&
            ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
        ) "1" else "0"
    }

    @JavascriptInterface
    fun scratchjr_startfeed(str: String) {
        // Feed rendering/preview is renderer-side (CameraPickerDialog).
    }

    @JavascriptInterface
    fun scratchjr_stopfeed() {
        // no-op: renderer-side feed
    }

    @JavascriptInterface
    fun scratchjr_choosecamera(mode: String) {
        // Renderer-side feed switches via getUserMedia constraints; no native
        // camera is held, so nothing to switch.
    }

    /** The renderer captures the frame itself; the callback contract is
     *  honored by CameraPickerDialog calling window.Camera.processimage. */
    @JavascriptInterface
    fun scratchjr_captureimage(whenDone: String) {
        Log.w(TAG, "scratchjr_captureimage: renderer-side capture expected")
    }

    @JavascriptInterface
    fun scratchjr_has_multiple_cameras(): Boolean {
        return try {
            val cameraManager = activity.getSystemService(android.content.Context.CAMERA_SERVICE)
                    as android.hardware.camera2.CameraManager
            cameraManager.cameraIdList.size > 1
        } catch (e: Exception) {
            false
        }
    }

    // ----------------------------------------------------
    // Sound recording (renderer-side MediaRecorder does the work;
    // these answer permission + state for the Record dialog)
    // ----------------------------------------------------

    @JavascriptInterface
    fun recordsound_recordstart(): String {
        activity.checkAndRequestHardwarePermissions()
        return ""
    }

    @JavascriptInterface
    fun recordsound_recordstop() {
        // renderer-side
    }

    @JavascriptInterface
    fun recordsound_volume(): Int {
        // Volume metering is renderer-side (AudioCapture volume meter).
        return 0
    }

    @JavascriptInterface
    fun recordsound_startplay(): Int {
        // renderer-side; duration unknown
        return 0
    }

    @JavascriptInterface
    fun recordsound_stopplay() {
        // renderer-side
    }

    /** keep=YES/NO after the record dialog closes; renderer-side capture
     *  saves via io_setmedianame, so nothing to do natively. */
    @JavascriptInterface
    fun recordsound_recordclose(keep: String) {
        Log.d(TAG, "recordsound_recordclose keep=$keep (renderer-side)")
    }

    // ----------------------------------------------------
    // Lobby share button (shares .sjr via the Android share sheet)
    // ----------------------------------------------------

    private val windowsReservedNames = setOf(
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
    )

    private val maxExportBase64Len: Int = (IoUtils.MAX_SJR_BYTES / 3 + 1) * 4 + 4

    private val strictBase64Regex = Regex("^[A-Za-z0-9+/]*={0,2}$")

    private fun decodeExportBase64Bounded(rawB64: String): ByteArray? {
        val sb = StringBuilder(minOf(rawB64.length, maxExportBase64Len))
        for (i in rawB64.indices) {
            val c = rawB64[i]
            if (c.isWhitespace()) continue
            if (sb.length >= maxExportBase64Len) {
                return null
            }
            sb.append(c)
        }
        val compact = sb.toString()
        if (compact.isEmpty() || compact.length % 4 != 0 || !strictBase64Regex.matches(compact)) {
            return null
        }
        val bytes = Base64.decode(compact, Base64.DEFAULT)
        if (bytes.size > IoUtils.MAX_SJR_BYTES) {
            return null
        }
        return bytes
    }

    private fun sanitizeExportFileName(rawName: String, defaultBase: String, ext: String): String {
        val cleaned = rawName
            .replace(Regex("[\\u0000-\\u001F\\u007F]"), "")
            .replace(Regex("[\\\\/:*?\"<>|]"), "_")
            .trim()
            .trim { it == '.' || it.isWhitespace() }
        var base = File(cleaned).name
            .trim()
            .trim { it == '.' || it.isWhitespace() }
            .ifBlank { defaultBase }
        if (base.endsWith(ext, ignoreCase = true)) {
            base = base.dropLast(ext.length)
                .trim()
                .trim { it == '.' || it.isWhitespace() }
                .ifBlank { defaultBase }
        }
        val stem = base.substringBefore('.').uppercase()
        if (windowsReservedNames.contains(stem)) {
            base = "_$base"
        }
        return "$base$ext"
    }

    @JavascriptInterface
    fun sendSjrUsingShareDialog(
        fileName: String,
        emailSubject: String,
        emailBody: String,
        shareType: String,
        b64data: String
    ) {
        try {
            val bytes = decodeExportBase64Bounded(b64data) ?: run {
                Log.w(TAG, "sendSjrUsingShareDialog rejected empty or oversized payload")
                return
            }
            val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val safeFileName = sanitizeExportFileName(fileName, "Project", ".sjr")
            val target = File(exportDir, safeFileName)
            FileOutputStream(target).use { it.write(bytes) }
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", target)
            val share = Intent(Intent.ACTION_SEND).apply {
                type = "application/x-scratchjr-project"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, emailSubject)
                putExtra(Intent.EXTRA_TEXT, emailBody)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.runOnUiThread {
                activity.startActivity(Intent.createChooser(share, "Share ScratchJr Project"))
            }
        } catch (e: Exception) {
            Log.e(TAG, "sendSjrUsingShareDialog error", e)
        }
    }

    // ----------------------------------------------------
    // Project & Image Export via Android Share Sheet
    // ----------------------------------------------------

    @JavascriptInterface
    fun sendExportedSjr(dataB64: String, suggestedName: String): String? {
        return try {
            val bytes = decodeExportBase64Bounded(dataB64) ?: run {
                Log.w(TAG, "sendExportedSjr rejected empty or oversized payload")
                return null
            }
            val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val fileName = sanitizeExportFileName(suggestedName, "Project", ".sjr")
            val targetFile = File(exportDir, fileName)

            FileOutputStream(targetFile).use { it.write(bytes) }

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                targetFile
            )

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "application/x-scratchjr-project"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            activity.runOnUiThread {
                activity.startActivity(Intent.createChooser(shareIntent, "Share ScratchJr Project"))
            }

            targetFile.absolutePath
        } catch (e: Exception) {
            Log.e(TAG, "sendExportedSjr error", e)
            null
        }
    }

    @JavascriptInterface
    fun sendExportedPng(dataUrl: String, suggestedName: String): String? {
        return try {
            if (!dataUrl.startsWith("data:image/png;base64,")) {
                Log.w(TAG, "sendExportedPng rejected non-PNG data URL")
                return null
            }
            val base64Data = dataUrl.removePrefix("data:image/png;base64,")
            val bytes = decodeExportBase64Bounded(base64Data) ?: run {
                Log.w(TAG, "sendExportedPng rejected empty or oversized payload")
                return null
            }
            val exportDir = File(activity.cacheDir, "exports").apply { mkdirs() }
            val fileName = sanitizeExportFileName(suggestedName, "Stage", ".png")
            val targetFile = File(exportDir, fileName)

            FileOutputStream(targetFile).use { it.write(bytes) }

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                targetFile
            )

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            activity.runOnUiThread {
                activity.startActivity(Intent.createChooser(shareIntent, "Share Stage Image"))
            }

            targetFile.absolutePath
        } catch (e: Exception) {
            Log.e(TAG, "sendExportedPng error", e)
            null
        }
    }
}
