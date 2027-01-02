package org.scratchjr.android.database

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.util.Base64
import android.util.Log
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.StandardCopyOption

class AndroidDatabaseManager(private val context: Context) {

    companion object {
        private const val TAG = "AndroidDatabaseManager"
        private val TABLE_COLUMNS: Map<String, Set<String>> = mapOf(
            "PROJECTS" to setOf(
                "ID", "CTIME", "MTIME", "ALTMD5", "POS", "NAME", "JSON", "THUMBNAIL",
                "OWNER", "GALLERY", "DELETED", "VERSION", "ISGIFT"
            ),
            "USERSHAPES" to setOf(
                "ID", "CTIME", "MD5", "ALTMD5", "WIDTH", "HEIGHT", "EXT", "NAME",
                "OWNER", "SCALE", "VERSION"
            ),
            "USERBKGS" to setOf(
                "ID", "CTIME", "MD5", "ALTMD5", "WIDTH", "HEIGHT", "EXT", "OWNER", "VERSION"
            )
        )
        private val ALLOWED_TABLES = TABLE_COLUMNS.keys
        private val SELECT_KEYS = setOf("op", "table", "items", "where", "order")
        private val WRITE_KEYS = setOf("op", "table", "row", "id")
        private val ORDER_KEYS = setOf("col", "dir")
        private val WHERE_KEYS = setOf("col", "op", "value")

        private fun escapeLike(value: String): String {
            return value
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
        }
    }

    private val dbHelper = DbOpenHelper(context)
    private val db: SQLiteDatabase get() = dbHelper.writableDatabase
    val mediaDirectory: File = File(context.filesDir, "media").apply {
        if (!exists()) {
            mkdirs()
        }
    }

    init {
        // Startup integrity check
        checkIntegrity()
        cleanOrphanedTmpFiles()
    }

    private val backupLock = Any()
    @Volatile
    private var lastBackupElapsedMs: Long = 0L

    private fun saveBackup(force: Boolean = false): Boolean {
        val now = android.os.SystemClock.elapsedRealtime()
        if (!force && lastBackupElapsedMs > 0L && (now - lastBackupElapsedMs) < 2000L) {
            return true
        }
        synchronized(backupLock) {
            val checkNow = android.os.SystemClock.elapsedRealtime()
            if (!force && lastBackupElapsedMs > 0L && (checkNow - lastBackupElapsedMs) < 2000L) {
                return true
            }
            return try {
                val dbFile = context.getDatabasePath(DbOpenHelper.DATABASE_NAME)
                if (!dbFile.exists()) return false
                // Checkpoint WAL into the main DB file before copying so .bak is self-consistent
                db.rawQuery("PRAGMA wal_checkpoint(TRUNCATE);", null).use { it.moveToFirst() }
                val bakFile = File(dbFile.parentFile, "${dbFile.name}.bak")
                val tmpBak = File(dbFile.parentFile, "${dbFile.name}.bak.tmp.${System.nanoTime()}")
                try {
                    dbFile.inputStream().use { input ->
                        FileOutputStream(tmpBak).use { output ->
                            input.copyTo(output)
                            output.flush()
                            output.fd.sync()
                        }
                    }
                    Files.move(
                        tmpBak.toPath(),
                        bakFile.toPath(),
                        StandardCopyOption.REPLACE_EXISTING
                    )
                    lastBackupElapsedMs = android.os.SystemClock.elapsedRealtime()
                    true
                } catch (e: Exception) {
                    tmpBak.delete()
                    Log.w(TAG, "saveBackup failed", e)
                    false
                }
            } catch (e: Exception) {
                Log.w(TAG, "saveBackup checkpoint failed", e)
                false
            }
        }
    }

    private fun checkIntegrity() {
        var isCorrupt = false
        try {
            db.rawQuery("PRAGMA integrity_check;", null).use { cursor ->
                if (cursor.moveToFirst()) {
                    val result = cursor.getString(0)
                    if (!"ok".equals(result, ignoreCase = true)) {
                        Log.w(TAG, "PRAGMA integrity_check failed: $result")
                        isCorrupt = true
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error checking database integrity", e)
            isCorrupt = true
        }
        if (isCorrupt) {
            recoverOrQuarantineCorruptDb()
        } else {
            saveBackup(force = true)
        }
    }

    private fun recoverOrQuarantineCorruptDb() {
        try {
            dbHelper.close()
        } catch (_: Exception) {}
        val dbFile = context.getDatabasePath(DbOpenHelper.DATABASE_NAME)
        val bakFile = File(dbFile.parentFile, "${dbFile.name}.bak")
        if (bakFile.exists() && isValidSqliteFile(bakFile)) {
            val tmpFile = File(dbFile.parentFile, "${dbFile.name}.restore.tmp.${System.nanoTime()}")
            try {
                bakFile.copyTo(tmpFile, overwrite = true)
                Files.move(
                    tmpFile.toPath(),
                    dbFile.toPath(),
                    StandardCopyOption.REPLACE_EXISTING
                )
                File("${dbFile.absolutePath}-wal").delete()
                File("${dbFile.absolutePath}-shm").delete()
                Log.w(TAG, "Recovered corrupt database from backup")
                return
            } catch (e: Exception) {
                tmpFile.delete()
                Log.e(TAG, "Failed to restore database from backup", e)
            }
        }
        try {
            val corruptFile = File(dbFile.parentFile, "${dbFile.name}.corrupt.${System.currentTimeMillis()}")
            val quarantined = if (dbFile.exists()) {
                dbFile.renameTo(corruptFile)
            } else {
                true
            }
            if (quarantined) {
                File("${dbFile.absolutePath}-wal").delete()
                File("${dbFile.absolutePath}-shm").delete()
                Log.w(TAG, "Quarantined corrupt database to ${corruptFile.name}")
            } else {
                Log.e(TAG, "Failed to rename corrupt database; preserving WAL/SHM files")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to quarantine corrupt database", e)
        }
    }

    private fun isValidSqliteFile(file: File): Boolean {
        return try {
            SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READONLY).use { candidate ->
                candidate.rawQuery("PRAGMA integrity_check;", null).use { cursor ->
                    cursor.moveToFirst() && "ok".equals(cursor.getString(0), ignoreCase = true)
                }
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun cleanOrphanedTmpFiles() {
        try {
            mediaDirectory.listFiles { file ->
                file.name.endsWith(".tmp") || file.name.contains(".tmp.")
            }?.forEach { tmpFile ->
                tmpFile.delete()
                Log.d(TAG, "Cleaned orphaned media tmp file: ${tmpFile.name}")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error cleaning orphaned tmp files", e)
        }
    }

    /**
     * Resolves a media name to a File inside mediaDirectory, rejecting names
     * that attempt path traversal (parity with desktop mediaFilePath,
     * src/main/database.ts: basename must equal the requested name).
     */
    private fun mediaFilePath(name: String): File? {
        if (name.isEmpty() ||
            name.contains('/') ||
            name.contains('\\') ||
            name.contains("..") ||
            name.contains('\u0000')
        ) {
            return null
        }
        val base = File(name).name
        if (base != name || base == "." || base == ".." || base.isEmpty()) return null
        return File(mediaDirectory, base)
    }

    private fun hasOnlyAllowedKeys(json: JSONObject, allowed: Set<String>): Boolean {
        val keys = json.keys()
        while (keys.hasNext()) {
            if (!allowed.contains(keys.next())) {
                return false
            }
        }
        return true
    }

    private fun isValidRowId(id: Any?): Boolean {
        return id is String || id is Number
    }

    /**
     * Executes structured database statement intent (insert, update, delete)
     * Returns JSON string with result (e.g. affected rows or new row id)
     */
    fun executeStmt(jsonStr: String): String {
        return try {
            val json = JSONObject(jsonStr)
            if (!hasOnlyAllowedKeys(json, WRITE_KEYS)) {
                Log.w(TAG, "executeStmt: rejected unexpected top-level key")
                return "-2"
            }

            val rawOp = if (json.has("op")) json.get("op") else return "-2"
            if (rawOp !is String) return "-2"
            val op = rawOp.lowercase()

            val rawTable = if (json.has("table")) json.get("table") else return "-2"
            if (rawTable !is String) return "-2"
            val table = rawTable.uppercase()
            val allowedCols = TABLE_COLUMNS[table]
            if (allowedCols == null) {
                Log.w(TAG, "executeStmt: rejected unknown table: $table")
                return "-2"
            }

            when (op) {
                "insert" -> {
                    if (json.has("id")) {
                        Log.w(TAG, "executeStmt: insert rejects id key")
                        return "-2"
                    }
                    val rawRow = if (json.has("row")) json.get("row") else return "-2"
                    val row = rawRow as? JSONObject ?: return "-2"
                    if (row.length() == 0) {
                        Log.w(TAG, "executeStmt: insert requires non-empty row")
                        return "-2"
                    }
                    val values = contentValuesFrom(row, allowedCols) ?: return "-2"
                    val id = db.insert(table, null, values)
                    if (id < 0L) {
                        "-3"
                    } else {
                        saveBackup(force = false)
                        id.toString()
                    }
                }
                "update" -> {
                    val rawRow = if (json.has("row")) json.get("row") else return "-2"
                    val row = rawRow as? JSONObject ?: return "-2"
                    if (row.length() == 0) {
                        Log.w(TAG, "executeStmt: update requires non-empty row")
                        return "-2"
                    }
                    if (!json.has("id")) {
                        Log.w(TAG, "executeStmt: update without id rejected")
                        return "-2"
                    }
                    val id = json.get("id")
                    if (!isValidRowId(id)) {
                        Log.w(TAG, "executeStmt: update rejected invalid id type")
                        return "-2"
                    }
                    val values = contentValuesFrom(row, allowedCols) ?: return "-2"
                    val changes = db.update(table, values, "ID = ?", arrayOf(id.toString()))
                    if (changes > 0) saveBackup(force = false)
                    changes.toString()
                }
                "delete" -> {
                    if (json.has("row")) {
                        Log.w(TAG, "executeStmt: delete rejects row key")
                        return "-2"
                    }
                    if (!json.has("id")) {
                        Log.w(TAG, "executeStmt: delete without id rejected")
                        return "-2"
                    }
                    val id = json.get("id")
                    if (!isValidRowId(id)) {
                        Log.w(TAG, "executeStmt: delete rejected invalid id type")
                        return "-2"
                    }
                    val changes = db.delete(table, "ID = ?", arrayOf(id.toString()))
                    if (changes > 0) saveBackup(force = false)
                    changes.toString()
                }
                else -> "-2"
            }
        } catch (e: JSONException) {
            Log.w(TAG, "executeStmt rejected malformed JSON: $jsonStr", e)
            "-2"
        } catch (e: Exception) {
            Log.e(TAG, "executeStmt error with JSON: $jsonStr", e)
            "-3"
        }
    }

    private fun contentValuesFrom(row: JSONObject, allowedCols: Set<String>): ContentValues? {
        val values = ContentValues()
        val keys = row.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            val colUpper = key.uppercase()
            if (!allowedCols.contains(colUpper)) {
                Log.w(TAG, "contentValuesFrom: rejected unknown column: $key")
                return null
            }
            val value = row.opt(key)
            if (value == null || value == JSONObject.NULL) {
                values.putNull(colUpper)
            } else when (value) {
                is JSONArray, is JSONObject -> {
                    Log.w(TAG, "contentValuesFrom: rejected non-primitive value for $key")
                    return null
                }
                is Int -> values.put(colUpper, value.toLong())
                is Long -> values.put(colUpper, value.toLong())
                is Number -> values.put(colUpper, value.toDouble())
                is Boolean -> values.put(colUpper, if (value) 1 else 0)
                else -> values.put(colUpper, value.toString())
            }
        }
        return values
    }

    /**
     * Executes structured select intent and returns JSON string array of row objects
     */
    fun executeQuery(jsonStr: String): String {
        return try {
            val json = JSONObject(jsonStr)
            if (!hasOnlyAllowedKeys(json, SELECT_KEYS)) {
                Log.w(TAG, "executeQuery: rejected unexpected top-level key")
                return "[]"
            }

            val rawOp = if (json.has("op")) json.get("op") else return "[]"
            if (rawOp !is String) return "[]"
            val op = rawOp.lowercase()
            if (op != "select") {
                Log.w(TAG, "executeQuery: rejected non-select op: $op")
                return "[]"
            }

            val rawTable = if (json.has("table")) json.get("table") else return "[]"
            if (rawTable !is String) return "[]"
            val table = rawTable.uppercase()
            val allowedCols = TABLE_COLUMNS[table]
            if (allowedCols == null) {
                Log.w(TAG, "executeQuery: rejected unknown table: $table")
                return "[]"
            }

            val columns = if (json.has("items")) {
                val items = json.get("items") as? JSONArray ?: return "[]"
                if (items.length() == 0) {
                    null
                } else {
                    val arr = Array(items.length()) { i ->
                        val item = items.get(i)
                        if (item !is String) {
                            Log.w(TAG, "executeQuery: non-string item in items array")
                            return "[]"
                        }
                        item.uppercase()
                    }
                    for (col in arr) {
                        if (!allowedCols.contains(col)) {
                            Log.w(TAG, "executeQuery: rejected unknown select column: $col")
                            return "[]"
                        }
                    }
                    arr
                }
            } else {
                null
            }

            var selection: String? = null
            val selectionArgsList = mutableListOf<String>()

            if (json.has("where")) {
                val where = json.get("where") as? JSONArray ?: return "[]"
                if (where.length() > 0) {
                    val clauses = mutableListOf<String>()
                    for (i in 0 until where.length()) {
                        val clause = where.get(i) as? JSONObject ?: return "[]"
                        if (!hasOnlyAllowedKeys(clause, WHERE_KEYS)) {
                            Log.w(TAG, "executeQuery: rejected unexpected key in where clause")
                            return "[]"
                        }
                        val rawCol = if (clause.has("col")) clause.get("col") else return "[]"
                        if (rawCol !is String) return "[]"
                        val col = rawCol.uppercase()
                        if (!allowedCols.contains(col)) {
                            Log.w(TAG, "executeQuery: rejected unknown where column: $col")
                            return "[]"
                        }
                        val rawWhereOp = if (clause.has("op")) clause.get("op") else return "[]"
                        if (rawWhereOp !is String) return "[]"
                        val whereOp = rawWhereOp.uppercase()
                        if (whereOp == "IS NULL") {
                            if (clause.has("value")) {
                                Log.w(TAG, "executeQuery: IS NULL takes no value")
                                return "[]"
                            }
                            clauses.add("$col IS NULL")
                        } else if (whereOp == "=" || whereOp == "!=") {
                            if (!clause.has("value")) {
                                Log.w(TAG, "executeQuery: where value required for $whereOp")
                                return "[]"
                            }
                            val v = clause.get("value")
                            when (v) {
                                is JSONArray, is JSONObject -> return "[]"
                                JSONObject.NULL -> {
                                    // Preserve SQLite semantics: comparing with NULL via = or != evaluates UNKNOWN/false
                                    clauses.add("$col $whereOp NULL")
                                }
                                is Boolean -> {
                                    clauses.add("$col $whereOp ?")
                                    selectionArgsList.add(if (v) "1" else "0")
                                }
                                else -> {
                                    clauses.add("$col $whereOp ?")
                                    selectionArgsList.add(v.toString())
                                }
                            }
                        } else {
                            Log.w(TAG, "executeQuery: rejected invalid where op: $whereOp")
                            return "[]"
                        }
                    }
                    selection = clauses.joinToString(" AND ")
                }
            }

            var orderBy: String? = null
            if (json.has("order")) {
                val order = json.get("order") as? JSONObject ?: return "[]"
                if (!hasOnlyAllowedKeys(order, ORDER_KEYS)) {
                    Log.w(TAG, "executeQuery: rejected unexpected key in order clause")
                    return "[]"
                }
                val rawCol = if (order.has("col")) order.get("col") else return "[]"
                if (rawCol !is String) return "[]"
                val col = rawCol.uppercase()
                if (!allowedCols.contains(col)) {
                    Log.w(TAG, "executeQuery: rejected unknown order column: $col")
                    return "[]"
                }
                val dir = if (order.has("dir")) {
                    val rawDir = order.get("dir")
                    if (rawDir !is String) return "[]"
                    rawDir.uppercase()
                } else {
                    "ASC"
                }
                if (dir != "ASC" && dir != "DESC") {
                    Log.w(TAG, "executeQuery: rejected invalid order dir: $dir")
                    return "[]"
                }
                orderBy = "$col $dir"
            }

            val cursor = db.query(
                table,
                columns,
                selection,
                if (selectionArgsList.isEmpty()) null else selectionArgsList.toTypedArray(),
                null,
                null,
                orderBy
            )

            cursorToJsonArray(cursor).toString()
        } catch (e: Exception) {
            Log.e(TAG, "executeQuery error with JSON: $jsonStr", e)
            "[]"
        }
    }

    private fun cursorToJsonArray(cursor: Cursor): JSONArray {
        val result = JSONArray()
        cursor.use { c ->
            val columnNames = c.columnNames
            while (c.moveToNext()) {
                val row = JSONObject()
                for (i in columnNames.indices) {
                    val colName = columnNames[i].lowercase()
                    when (c.getType(i)) {
                        Cursor.FIELD_TYPE_NULL -> row.put(colName, JSONObject.NULL)
                        Cursor.FIELD_TYPE_INTEGER -> row.put(colName, c.getLong(i))
                        Cursor.FIELD_TYPE_FLOAT -> row.put(colName, c.getDouble(i))
                        Cursor.FIELD_TYPE_STRING -> row.put(colName, c.getString(i))
                        Cursor.FIELD_TYPE_BLOB -> {
                            val blob = c.getBlob(i)
                            row.put(colName, Base64.encodeToString(blob, Base64.NO_WRAP))
                        }
                    }
                }
                result.put(row)
            }
        }
        return result
    }

    /**
     * Save base64 encoded project file to media folder.
     * Atomic, crash-safe write: tmp file -> fsync -> rotate previous good copy
     * to .bak -> Files.move(REPLACE_EXISTING) into place (no delete-first
     * window; parity with desktop database.ts persistence model).
     */
    fun saveProjectFile(name: String, base64Content: String): Boolean {
        val targetFile = mediaFilePath(name) ?: return false
        val nonce = System.nanoTime()
        val tmpFile = File(mediaDirectory, "${targetFile.name}.tmp.$nonce")
        return try {
            val cleanBase64 = if (base64Content.contains(",")) {
                base64Content.substringAfter(",")
            } else {
                base64Content
            }
            val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
            FileOutputStream(tmpFile).use { fos ->
                fos.write(bytes)
                fos.flush()
                fos.fd.sync()
            }

            val bakFile = File(mediaDirectory, "${targetFile.name}.bak")
            if (targetFile.exists()) {
                // Copy (never move) existing targetFile to temp backup before replacing it
                val bakTmpFile = File(mediaDirectory, "${targetFile.name}.bak.tmp.$nonce")
                try {
                    targetFile.copyTo(bakTmpFile, overwrite = true)
                    Files.move(
                        bakTmpFile.toPath(),
                        bakFile.toPath(),
                        StandardCopyOption.REPLACE_EXISTING
                    )
                } catch (e: Exception) {
                    bakTmpFile.delete()
                    Log.w(TAG, "saveProjectFile: bak copy failed for ${targetFile.name}", e)
                }
            }

            Files.move(
                tmpFile.toPath(),
                targetFile.toPath(),
                StandardCopyOption.REPLACE_EXISTING
            )
            true
        } catch (e: Exception) {
            tmpFile.delete()
            Log.e(TAG, "saveProjectFile failed for $name", e)
            false
        }
    }

    /**
     * Read project file as base64 string
     */
    fun readProjectFile(name: String): String? {
        val file = mediaFilePath(name) ?: return null
        if (file.exists()) {
            return try {
                val bytes = file.readBytes()
                Base64.encodeToString(bytes, Base64.NO_WRAP)
            } catch (e: Exception) {
                Log.e(TAG, "readProjectFile error for $name", e)
                null
            }
        }

        // Fallback to PROJECTFILES table for legacy database migration
        try {
            db.query(
                "PROJECTFILES",
                arrayOf("CONTENTS"),
                "MD5 = ?",
                arrayOf(name),
                null,
                null,
                null
            ).use { cursor ->
                if (cursor.moveToFirst()) {
                    return cursor.getString(0)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "PROJECTFILES fallback read error for $name", e)
        }
        return null
    }

    /**
     * Remove project file from media directory and database
     */
    fun removeProjectFile(name: String): Boolean {
        val file = mediaFilePath(name) ?: return false
        var removed = false
        if (file.exists()) {
            removed = file.delete()
            File(mediaDirectory, "${file.name}.bak").delete()
        }
        val deletedRows = try {
            db.delete("PROJECTFILES", "MD5 = ?", arrayOf(name))
        } catch (e: Exception) {
            Log.e(TAG, "removeProjectFile error for $name", e)
            0
        }
        return removed || deletedRows > 0
    }

    /**
     * Clean unused project files of given extension (e.g. 'png', 'svg', 'webm').
     * Media-in-use rules mirror desktop mediaInUse (database.ts:298-327):
     * PROJECTS json/thumbnail LIKE, USERSHAPES/USERBKGS md5/altmd5 equality.
     */
    fun cleanProjectFiles(fileType: String): Boolean {
        return try {
            var type = fileType
            if (type == "wav") {
                type = "webm"
            }
            val extension = if (type.startsWith(".")) type else ".$type"
            val files = mediaDirectory.listFiles { f -> f.name.endsWith(extension) } ?: return true

            for (file in files) {
                val filename = file.name
                if (!isMediaInUse(filename)) {
                    file.delete()
                    File(mediaDirectory, "${file.name}.bak").delete()
                    Log.d(TAG, "cleanProjectFiles: deleted unused file $filename")
                }
            }
            true
        } catch (e: Exception) {
            Log.e(TAG, "cleanProjectFiles error", e)
            false
        }
    }

    /**
     * Check if a media file is in use (desktop parity: LIKE on PROJECTS
     * json/thumbnail; exact match on USERSHAPES/USERBKGS md5/altmd5)
     */
    private fun isMediaInUse(filename: String): Boolean {
        val pattern = "%${escapeLike(filename)}%"

        db.rawQuery(
            "SELECT 1 FROM PROJECTS WHERE (JSON LIKE ? ESCAPE '\\' OR THUMBNAIL LIKE ? ESCAPE '\\') LIMIT 1",
            arrayOf(pattern, pattern)
        ).use { cursor ->
            if (cursor.moveToFirst()) return true
        }

        db.rawQuery(
            "SELECT 1 FROM USERSHAPES WHERE (MD5 = ? OR ALTMD5 = ?) LIMIT 1",
            arrayOf(filename, filename)
        ).use { cursor ->
            if (cursor.moveToFirst()) return true
        }

        db.rawQuery(
            "SELECT 1 FROM USERBKGS WHERE (MD5 = ? OR ALTMD5 = ?) LIMIT 1",
            arrayOf(filename, filename)
        ).use { cursor ->
            if (cursor.moveToFirst()) return true
        }

        return false
    }

    fun close() {
        dbHelper.close()
    }
}
