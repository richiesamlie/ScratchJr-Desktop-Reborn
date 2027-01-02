use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use md5::{Digest, Md5};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

fn escape_like(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn strip_data_url_prefix(raw: &str) -> &str {
    if let Some(idx) = raw.find(";base64,") {
        &raw[idx + 8..]
    } else if let Some(stripped) = raw.strip_prefix("data:") {
        if let Some(idx) = stripped.find(',') {
            &stripped[idx + 1..]
        } else {
            stripped
        }
    } else {
        raw
    }
}

fn audio_mime_for_path(name: &str) -> Option<&'static str> {
    let ext = Path::new(name.trim())
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "mp3" => Some("audio/mp3"),
        "wav" => Some("audio/wav"),
        "webm" => Some("audio/webm"),
        "ogg" => Some("audio/ogg"),
        "m4a" | "aac" => Some("audio/mp4"),
        _ => None,
    }
}

pub struct IoManager {
    pub scratch_dir: PathBuf,
    pub media_dir: PathBuf,
    pub app_root: PathBuf,
}

impl IoManager {
    pub fn new() -> Result<Self, String> {
        let docs = dirs::document_dir().ok_or_else(|| "Could not locate Documents folder".to_string())?;
        let scratch_dir = docs.join("ScratchJR");
        let media_dir = scratch_dir.join("media");
        fs::create_dir_all(&media_dir).map_err(|e| e.to_string())?;

        // Dynamic resolution: check next to executable in release builds;
        // fall back to CARGO_MANIFEST_DIR only in debug/dev builds.
        // Fail closed (empty app_root) if no app asset directory is found.
        let mut app_root = PathBuf::new();
        if let Ok(exe) = std::env::current_exe() {
            if let Some(parent) = exe.parent() {
                let candidate1 = parent.join("resources").join("src").join("app");
                let candidate2 = parent.join("src").join("app");
                if candidate1.exists() {
                    app_root = candidate1;
                } else if candidate2.exists() {
                    app_root = candidate2;
                }
            }
        }
        #[cfg(debug_assertions)]
        if app_root.as_os_str().is_empty() || !app_root.join("index.html").exists() {
            let manifest_app = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("app");
            if manifest_app.exists() {
                app_root = manifest_app;
            }
        }

        Ok(Self {
            scratch_dir,
            media_dir,
            app_root,
        })
    }

    pub fn get_settings(&self) -> String {
        format!("{},false,YES,YES", self.scratch_dir.display())
    }

    pub fn get_md5(data: &str) -> String {
        let mut hasher = Md5::new();
        hasher.update(data.as_bytes());
        hasher.finalize().iter().map(|b| format!("{b:02x}")).collect()
    }

    pub fn safe_app_path(&self, name: &str) -> Option<PathBuf> {
        if self.app_root.as_os_str().is_empty() {
            return None;
        }
        let mut clean = name.trim();
        while clean.starts_with("./") || clean.starts_with(".\\") {
            clean = &clean[2..];
        }
        let normalized = clean.replace('\\', "/");
        if normalized.is_empty()
            || normalized.starts_with('/')
            || normalized.contains("..")
            || normalized.contains(':')
            || normalized.contains('\0')
        {
            return None;
        }
        for comp in Path::new(&normalized).components() {
            if matches!(
                comp,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            ) {
                return None;
            }
        }
        let candidate = self.app_root.join(&normalized);
        if self.app_root.exists() && candidate.exists() {
            let canon_root = fs::canonicalize(&self.app_root).ok()?;
            let canon_target = fs::canonicalize(&candidate).ok()?;
            if !canon_target.starts_with(&canon_root) {
                return None;
            }
        }
        Some(candidate)
    }

    pub fn safe_media_path(&self, name: &str) -> Option<PathBuf> {
        if name.is_empty()
            || name.contains('/')
            || name.contains('\\')
            || name.contains("..")
            || name.contains('\0')
        {
            return None;
        }
        let safe_name = Path::new(name).file_name()?.to_str()?;
        if safe_name != name || safe_name == "." || safe_name == ".." {
            return None;
        }
        let candidate = self.media_dir.join(safe_name);
        if let Ok(meta) = fs::symlink_metadata(&candidate) {
            if meta.file_type().is_symlink() {
                return None;
            }
        }
        if candidate.exists() {
            let canon_media = fs::canonicalize(&self.media_dir).ok()?;
            let canon_target = fs::canonicalize(&candidate).ok()?;
            if !canon_target.starts_with(&canon_media) {
                return None;
            }
        }
        Some(candidate)
    }

    pub fn read_file(&self, name: &str) -> Option<String> {
        let path = self.safe_media_path(name)?;
        if path.exists() {
            let bytes = fs::read(path).ok()?;
            Some(BASE64.encode(&bytes))
        } else {
            None
        }
    }

    pub fn write_file(&self, name: &str, contents_b64: &str) -> Result<String, String> {
        let path = self.safe_media_path(name).ok_or_else(|| "Unsafe filename".to_string())?;
        let safe_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| "Unsafe filename".to_string())?
            .to_string();
        let clean_b64 = strip_data_url_prefix(contents_b64);

        let bytes = BASE64.decode(clean_b64.trim()).map_err(|e| e.to_string())?;
        let counter = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let tmp_path = PathBuf::from(format!("{}.tmp.{}.{}", path.display(), std::process::id(), counter));
        {
            let mut file = File::create(&tmp_path).map_err(|e| e.to_string())?;
            file.write_all(&bytes).map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                e.to_string()
            })?;
            file.sync_all().map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                e.to_string()
            })?;
        }
        if let Err(err) = fs::rename(&tmp_path, &path) {
            if let Ok(meta) = fs::symlink_metadata(&path) {
                if meta.file_type().is_symlink() {
                    let _ = fs::remove_file(&tmp_path);
                    return Err("Refusing to write through symlink".to_string());
                }
            }
            if let Err(copy_err) = fs::copy(&tmp_path, &path) {
                let _ = fs::remove_file(&tmp_path);
                return Err(format!("{err}; fallback copy failed: {copy_err}"));
            }
        }
        let _ = fs::remove_file(&tmp_path);

        Ok(safe_name)
    }

    pub fn set_media(&self, b64_str: &str, ext: &str) -> Result<String, String> {
        let clean = strip_data_url_prefix(b64_str);
        let hash = Self::get_md5(clean);
        let filename = format!("{}.{}", hash, ext);
        self.write_file(&filename, clean)
    }

    pub fn set_media_name(&self, encoded_data: &str, key: &str, ext: &str) -> Result<String, String> {
        let suffix = format!(".{}", ext);
        let filename = if key.to_ascii_lowercase().ends_with(&suffix.to_ascii_lowercase()) {
            key.to_string()
        } else {
            format!("{}{}", key, suffix)
        };
        self.write_file(&filename, encoded_data)
    }

    pub fn remove_file(&self, name: &str) -> bool {
        if let Some(path) = self.safe_media_path(name) {
            if path.exists() {
                return fs::remove_file(path).is_ok();
            }
        }
        false
    }

    pub fn clean_assets(&self, file_type: &str, conn: &rusqlite::Connection) -> bool {
        let ext = if file_type == "wav" { "webm" } else { file_type };
        let entries = match fs::read_dir(&self.media_dir) {
            Ok(e) => e,
            Err(_) => return false,
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.ends_with(&format!(".{}", ext)) {
                    let like_pattern = format!("%{}%", escape_like(name));
                    // Check if in use
                    let in_projects: Result<i64, _> = conn.query_row(
                        "SELECT COUNT(*) FROM PROJECTS WHERE JSON LIKE ? ESCAPE '\\' OR THUMBNAIL LIKE ? ESCAPE '\\'",
                        [&like_pattern, &like_pattern],
                        |r| r.get(0),
                    );
                    let in_shapes: Result<i64, _> = conn.query_row(
                        "SELECT COUNT(*) FROM USERSHAPES WHERE MD5 = ? OR ALTMD5 = ?",
                        [name, name],
                        |r| r.get(0),
                    );
                    let in_bkgs: Result<i64, _> = conn.query_row(
                        "SELECT COUNT(*) FROM USERBKGS WHERE MD5 = ? OR ALTMD5 = ?",
                        [name, name],
                        |r| r.get(0),
                    );

                    let used = in_projects.unwrap_or(1) > 0
                        || in_shapes.unwrap_or(1) > 0
                        || in_bkgs.unwrap_or(1) > 0;

                    if !used {
                        let _ = fs::remove_file(path);
                    }
                }
            }
        }
        true
    }

    pub fn get_text_resource(&self, filename: &str) -> Option<String> {
        let path = self.safe_app_path(filename)?;
        if path.exists() {
            fs::read_to_string(path).ok()
        } else {
            None
        }
    }

    pub fn get_audio_data(&self, audio_name: &str) -> Option<String> {
        // Validate allowed audio extension before touching the filesystem
        let mime = audio_mime_for_path(audio_name)?;

        let mut candidates = Vec::new();
        let trimmed = audio_name.trim();
        let mut clean_rel = trimmed;
        while clean_rel.starts_with("./") || clean_rel.starts_with(".\\") {
            clean_rel = &clean_rel[2..];
        }

        // Check app_root/sounds/<name> FIRST, then app_root/<name>, then media_dir/<name>
        let sound_rel = format!("sounds/{}", clean_rel);
        if let Some(sound_path) = self.safe_app_path(&sound_rel) {
            candidates.push(sound_path);
        }
        if let Some(app_path) = self.safe_app_path(audio_name) {
            candidates.push(app_path);
        }
        if let Some(user_media) = self.safe_media_path(audio_name) {
            candidates.push(user_media);
        }

        for candidate in candidates {
            if candidate.exists() && audio_mime_for_path(&candidate.to_string_lossy()).is_some() {
                if let Ok(bytes) = fs::read(&candidate) {
                    return Some(format!("data:{};base64,{}", mime, BASE64.encode(&bytes)));
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_io_manager() -> IoManager {
        let base = std::env::temp_dir().join(format!("scratchjr_io_test_{}", std::process::id()));
        IoManager {
            scratch_dir: base.clone(),
            media_dir: base.join("media"),
            app_root: base.join("app"),
        }
    }

    #[test]
    fn test_safe_media_path_rejects_traversal_and_separators() {
        let io = dummy_io_manager();
        assert!(io.safe_media_path("valid_file.png").is_some());
        assert_eq!(
            io.safe_media_path("valid_file.png").unwrap(),
            io.media_dir.join("valid_file.png")
        );

        assert!(io.safe_media_path("").is_none());
        assert!(io.safe_media_path(".").is_none());
        assert!(io.safe_media_path("..").is_none());
        assert!(io.safe_media_path("../foo.png").is_none());
        assert!(io.safe_media_path("..\\foo.png").is_none());
        assert!(io.safe_media_path("sub/foo.png").is_none());
        assert!(io.safe_media_path("sub\\foo.png").is_none());
        assert!(io.safe_media_path("/abs/foo.png").is_none());
        assert!(io.safe_media_path("foo..bar.png").is_none());
    }

    #[test]
    fn test_safe_app_path_accepts_relative_and_rejects_traversal() {
        let io = dummy_io_manager();
        assert_eq!(
            io.safe_app_path("./css/base.css"),
            Some(io.app_root.join("css/base.css"))
        );
        assert_eq!(
            io.safe_app_path("sounds/pop.mp3"),
            Some(io.app_root.join("sounds/pop.mp3"))
        );

        assert!(io.safe_app_path("../secret").is_none());
        assert!(io.safe_app_path("C:\\Windows\\win.ini").is_none());
        assert!(io.safe_app_path("a/../../b").is_none());
    }

    #[test]
    fn test_clean_assets_preserves_referenced_and_deletes_orphans() {
        let base = std::env::temp_dir().join(format!("scratchjr_clean_test_{}", std::process::id()));
        let media_dir = base.join("media");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&media_dir).unwrap();

        let io = IoManager {
            scratch_dir: base.clone(),
            media_dir: media_dir.clone(),
            app_root: base.join("app"),
        };

        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE PROJECTS (ID INTEGER PRIMARY KEY, JSON TEXT, THUMBNAIL TEXT);
             CREATE TABLE USERSHAPES (ID INTEGER PRIMARY KEY, MD5 TEXT, ALTMD5 TEXT);
             CREATE TABLE USERBKGS (ID INTEGER PRIMARY KEY, MD5 TEXT, ALTMD5 TEXT);"
        ).unwrap();
        conn.execute(
            "INSERT INTO PROJECTS (JSON, THUMBNAIL) VALUES (?, ?)",
            ["{\"md5\":\"in_json.png\"}", "{\"md5\":\"in_thumb.png\"}"],
        ).unwrap();
        conn.execute(
            "INSERT INTO USERSHAPES (MD5, ALTMD5) VALUES (?, ?)",
            ["shape.svg", "shape_alt.png"],
        ).unwrap();
        conn.execute(
            "INSERT INTO USERBKGS (MD5, ALTMD5) VALUES (?, ?)",
            ["bkg.svg", "bkg_alt.png"],
        ).unwrap();

        for name in ["in_json.png", "in_thumb.png", "shape_alt.png", "bkg_alt.png", "orphan.png", "keep_other.svg"] {
            fs::write(media_dir.join(name), b"data").unwrap();
        }

        assert!(io.clean_assets("png", &conn));

        assert!(media_dir.join("in_json.png").exists());
        assert!(media_dir.join("in_thumb.png").exists());
        assert!(media_dir.join("shape_alt.png").exists());
        assert!(media_dir.join("bkg_alt.png").exists());
        assert!(media_dir.join("keep_other.svg").exists());
        assert!(!media_dir.join("orphan.png").exists());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_safe_app_path_fails_closed_on_empty_root_and_leading_slash() {
        let mut io = dummy_io_manager();
        assert!(io.safe_app_path("/etc/passwd").is_none());
        assert!(io.safe_app_path("\\Windows\\win.ini").is_none());
        assert!(io.safe_app_path("foo\0bar").is_none());
        assert!(io.safe_app_path("").is_none());

        io.app_root = PathBuf::new();
        assert!(io.safe_app_path("index.html").is_none());
    }

    #[test]
    fn test_get_audio_data_validates_extension_and_prefers_sounds_dir() {
        let base = std::env::temp_dir().join(format!("scratchjr_audio_test_{}", std::process::id()));
        let app_root = base.join("app");
        let sounds_dir = app_root.join("sounds");
        let media_dir = base.join("media");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&sounds_dir).unwrap();
        fs::create_dir_all(&media_dir).unwrap();

        fs::write(app_root.join("settings.json"), b"{\"secret\":true}").unwrap();
        fs::write(app_root.join("pop.mp3"), b"root-audio").unwrap();
        fs::write(sounds_dir.join("pop.mp3"), b"sounds-audio").unwrap();

        let io = IoManager {
            scratch_dir: base.clone(),
            media_dir,
            app_root,
        };

        assert!(io.get_audio_data("settings.json").is_none());
        let data_uri = io.get_audio_data("pop.mp3").unwrap();
        assert!(data_uri.starts_with("data:audio/mp3;base64,"));
        let decoded = BASE64.decode(data_uri.split(',').nth(1).unwrap()).unwrap();
        assert_eq!(decoded, b"sounds-audio");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_set_media_strips_prefix_and_dedups_ext() {
        let base = std::env::temp_dir().join(format!("scratchjr_setmedia_test_{}", std::process::id()));
        let media_dir = base.join("media");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&media_dir).unwrap();

        let io = IoManager {
            scratch_dir: base.clone(),
            media_dir: media_dir.clone(),
            app_root: base.join("app"),
        };

        let raw_b64 = BASE64.encode(b"pixel");
        let data_url = format!("data:image/png;base64,{raw_b64}");
        let name1 = io.set_media(&raw_b64, "png").unwrap();
        let name2 = io.set_media(&data_url, "png").unwrap();
        assert_eq!(name1, name2);

        let dedup = io.set_media_name(&data_url, "voice.webm", "webm").unwrap();
        assert_eq!(dedup, "voice.webm");
        let added = io.set_media_name(&data_url, "voice2", "webm").unwrap();
        assert_eq!(added, "voice2.webm");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_clean_assets_escapes_sql_like_wildcards() {
        let base = std::env::temp_dir().join(format!("scratchjr_like_test_{}", std::process::id()));
        let media_dir = base.join("media");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&media_dir).unwrap();

        let io = IoManager {
            scratch_dir: base.clone(),
            media_dir: media_dir.clone(),
            app_root: base.join("app"),
        };

        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE PROJECTS (ID INTEGER PRIMARY KEY, JSON TEXT, THUMBNAIL TEXT);
             CREATE TABLE USERSHAPES (ID INTEGER PRIMARY KEY, MD5 TEXT, ALTMD5 TEXT);
             CREATE TABLE USERBKGS (ID INTEGER PRIMARY KEY, MD5 TEXT, ALTMD5 TEXT);"
        ).unwrap();
        conn.execute(
            "INSERT INTO PROJECTS (JSON, THUMBNAIL) VALUES (?, ?)",
            ["{\"md5\":\"axb.png\"}", ""],
        ).unwrap();

        fs::write(media_dir.join("axb.png"), b"used").unwrap();
        fs::write(media_dir.join("a_b.png"), b"wildcard-orphan").unwrap();

        assert!(io.clean_assets("png", &conn));
        assert!(media_dir.join("axb.png").exists());
        assert!(!media_dir.join("a_b.png").exists());

        let _ = fs::remove_dir_all(&base);
    }

    #[cfg(unix)]
    #[test]
    fn test_safe_media_path_rejects_dangling_symlink() {
        let base = std::env::temp_dir().join(format!("scratchjr_symlink_test_{}", std::process::id()));
        let media_dir = base.join("media");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&media_dir).unwrap();

        let dangling = media_dir.join("dangling.png");
        std::os::unix::fs::symlink(base.join("does_not_exist.png"), &dangling).unwrap();

        let io = IoManager {
            scratch_dir: base.clone(),
            media_dir,
            app_root: base.join("app"),
        };

        assert!(io.safe_media_path("dangling.png").is_none());
        let _ = fs::remove_dir_all(&base);
    }
}
