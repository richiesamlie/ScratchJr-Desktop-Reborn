use crate::db::{DatabaseManager, DbIntent};
use crate::io::IoManager;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde_json::Value;
use std::fs;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

pub struct AppState {
    pub db: Arc<DatabaseManager>,
    pub io: Arc<IoManager>,
}

fn parse_db_intent(raw: Value) -> Result<DbIntent, ()> {
    let val = if let Some(s) = raw.as_str() {
        serde_json::from_str::<Value>(s).map_err(|_| ())?
    } else {
        raw
    };
    crate::db::parse_and_validate_intent(&val)
}

#[tauri::command]
pub fn database_stmt(state: State<'_, AppState>, raw: Value) -> i64 {
    let intent = match parse_db_intent(raw) {
        Ok(i) => i,
        Err(_) => return -2,
    };

    match state.db.execute_stmt(intent) {
        Ok(res) => {
            if !state.db.save_backup_throttled() {
                eprintln!("Warning: database backup failed after execute_stmt");
            }
            res
        }
        Err(code) => code,
    }
}

#[tauri::command]
pub fn database_query(state: State<'_, AppState>, raw: Value) -> String {
    let intent = match parse_db_intent(raw) {
        Ok(i) => i,
        Err(_) => return "[]".to_string(),
    };

    state.db.execute_query(intent).unwrap_or_else(|_| "[]".to_string())
}

#[tauri::command]
pub fn io_getsettings(state: State<'_, AppState>) -> String {
    state.io.get_settings()
}

#[tauri::command]
pub fn io_gettextresource(state: State<'_, AppState>, filename: String) -> Option<String> {
    state.io.get_text_resource(&filename)
}

fn parse_cli_lang_from_args<I, S>(args: I) -> Option<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let args: Vec<String> = args.into_iter().map(|s| s.as_ref().to_string()).collect();
    for (i, arg) in args.iter().enumerate() {
        if let Some(stripped) = arg.strip_prefix("--lang=") {
            if !stripped.is_empty() {
                return Some(stripped.to_string());
            }
        } else if arg == "--lang" {
            if let Some(next_arg) = args.get(i + 1) {
                if !next_arg.starts_with('-') && !next_arg.is_empty() {
                    return Some(next_arg.clone());
                }
            }
        }
    }
    None
}

#[tauri::command]
pub fn io_get_lang() -> Option<String> {
    parse_cli_lang_from_args(std::env::args())
}

#[tauri::command]
pub fn io_getfile(state: State<'_, AppState>, name: String) -> Option<String> {
    state.io.read_file(&name)
}

#[tauri::command]
pub fn io_getmedia(state: State<'_, AppState>, name: String) -> Option<String> {
    state.io.read_file(&name)
}

#[tauri::command]
pub fn io_setfile(state: State<'_, AppState>, name: String, contents: String) -> Result<String, String> {
    state.io.write_file(&name, &contents)
}

#[tauri::command]
pub fn io_setmedia(state: State<'_, AppState>, base64_content_str: String, ext: String) -> Result<String, String> {
    state.io.set_media(&base64_content_str, &ext)
}

#[tauri::command]
pub fn io_setmedianame(state: State<'_, AppState>, encoded_data: String, key: String, ext: String) -> Result<String, String> {
    state.io.set_media_name(&encoded_data, &key, &ext)
}

#[tauri::command]
pub fn io_getmd5(data: String) -> String {
    IoManager::get_md5(&data)
}

#[tauri::command]
pub fn io_remove(state: State<'_, AppState>, filename: String) -> bool {
    state.io.remove_file(&filename)
}

#[tauri::command]
pub fn io_cleanassets(state: State<'_, AppState>, file_type: String) -> bool {
    if let Ok(conn) = state.db.conn.lock() {
        state.io.clean_assets(&file_type, &conn)
    } else {
        false
    }
}

#[tauri::command]
pub fn io_get_audio_data(state: State<'_, AppState>, audio_name: String) -> Option<String> {
    state.io.get_audio_data(&audio_name)
}

#[tauri::command]
pub fn app_closed_acked(app: AppHandle, state: State<'_, AppState>) {
    if !state.db.save_backup() {
        eprintln!("Warning: database backup failed on app close");
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.destroy();
    }
    app.exit(0);
}

const MAX_EXPORT_BYTES: usize = 50 * 1024 * 1024;
const MAX_EXPORT_BASE64_LEN: usize = (MAX_EXPORT_BYTES / 3 + 1) * 4 + 4;

fn is_windows_reserved_name(stem: &str) -> bool {
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn sanitize_export_filename(suggested_name: &str, ext: &str) -> String {
    let cleaned: String = suggested_name
        .chars()
        .filter(|c| !c.is_control())
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches(|c: char| c == '.' || c.is_whitespace());
    let default_base = if ext.eq_ignore_ascii_case("png") {
        "stage"
    } else {
        "project"
    };
    let ext_dot = format!(".{}", ext);
    let mut base = if trimmed.is_empty() {
        default_base.to_string()
    } else {
        trimmed.to_string()
    };
    if base.to_ascii_lowercase().ends_with(&ext_dot.to_ascii_lowercase()) {
        let new_len = base.len().saturating_sub(ext_dot.len());
        base.truncate(new_len);
        base = base.trim().trim_matches(|c: char| c == '.' || c.is_whitespace()).to_string();
        if base.is_empty() {
            base = default_base.to_string();
        }
    }
    let stem = base.split('.').next().unwrap_or(&base);
    if is_windows_reserved_name(stem) {
        base = format!("_{}", base);
    }
    format!("{}{}", base, ext_dot)
}

fn clean_base64_decode(raw: &str) -> Result<Vec<u8>, String> {
    let clean = if let Some(idx) = raw.find(";base64,") {
        &raw[idx + 8..]
    } else if let Some(stripped) = raw.strip_prefix("data:") {
        if let Some(idx) = stripped.find(',') {
            &stripped[idx + 1..]
        } else {
            stripped
        }
    } else {
        raw
    };

    let mut sanitized = String::with_capacity(clean.len().min(MAX_EXPORT_BASE64_LEN + 1));
    for c in clean.chars() {
        if !c.is_whitespace() {
            sanitized.push(c);
            if sanitized.len() > MAX_EXPORT_BASE64_LEN {
                return Err(format!("Export exceeds maximum allowed size of {} bytes", MAX_EXPORT_BYTES));
            }
        }
    }
    let base64_err = match BASE64.decode(&sanitized) {
        Ok(bytes) => {
            if bytes.len() > MAX_EXPORT_BYTES {
                return Err(format!("Export exceeds maximum allowed size of {} bytes", MAX_EXPORT_BYTES));
            }
            return Ok(bytes);
        }
        Err(e) => e,
    };
    use base64::engine::general_purpose::URL_SAFE;
    if let Ok(bytes) = URL_SAFE.decode(&sanitized) {
        if bytes.len() > MAX_EXPORT_BYTES {
            return Err(format!("Export exceeds maximum allowed size of {} bytes", MAX_EXPORT_BYTES));
        }
        return Ok(bytes);
    }
    Err(format!("Base64 decode error: {base64_err}"))
}

async fn save_file_helper(
    app: AppHandle,
    data: String,
    suggested_name: String,
    ext: &'static str,
    filter_label: &'static str,
) -> Result<Option<String>, String> {
    let default_file = sanitize_export_filename(&suggested_name, ext);

    tauri::async_runtime::spawn_blocking(move || {
        let bytes = clean_base64_decode(&data)?;
        let file_path = if let Some(w) = app.get_webview_window("main") {
            app.dialog()
                .file()
                .set_parent(&w)
                .add_filter(filter_label, &[ext])
                .set_file_name(&default_file)
                .blocking_save_file()
        } else {
            app.dialog()
                .file()
                .add_filter(filter_label, &[ext])
                .set_file_name(&default_file)
                .blocking_save_file()
        };

        if let Some(path) = file_path {
            let path_buf = path.into_path().map_err(|e| e.to_string())?;
            fs::write(&path_buf, bytes).map_err(|e| e.to_string())?;
            Ok(Some(path_buf.to_string_lossy().to_string()))
        } else {
            Ok(None)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn validate_png_data_url(data_url: &str) -> Result<&str, String> {
    match data_url.strip_prefix("data:image/png;base64,") {
        Some(b64) if !b64.trim().is_empty() => Ok(b64),
        _ => Err("Invalid PNG data URL: must start with data:image/png;base64,".to_string()),
    }
}

#[tauri::command]
pub async fn save_sjr_file(app: AppHandle, data_b64: String, suggested_name: String) -> Result<Option<String>, String> {
    if data_b64.trim().is_empty() {
        return Ok(None);
    }
    save_file_helper(app, data_b64, suggested_name, "sjr", "ScratchJr Project (*.sjr)").await
}

#[tauri::command]
pub async fn save_stage_png(app: AppHandle, data_url: String, suggested_name: String) -> Result<Option<String>, String> {
    let b64 = validate_png_data_url(&data_url)?.to_string();
    save_file_helper(app, b64, suggested_name, "png", "PNG Image (*.png)").await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_cli_lang() {
        assert_eq!(
            parse_cli_lang_from_args(["scratchjr", "--lang=fr"]),
            Some("fr".to_string())
        );
        assert_eq!(
            parse_cli_lang_from_args(["scratchjr", "--lang", "de"]),
            Some("de".to_string())
        );
        assert_eq!(
            parse_cli_lang_from_args(["scratchjr", "--lang="]),
            None
        );
        assert_eq!(
            parse_cli_lang_from_args(["scratchjr", "--lang", "--flag"]),
            None
        );
        assert_eq!(
            parse_cli_lang_from_args(["scratchjr"]),
            None
        );
    }

    #[test]
    fn test_validate_png_data_url() {
        assert_eq!(
            validate_png_data_url("data:image/png;base64,iVBORw0KGgo="),
            Ok("iVBORw0KGgo=")
        );
        assert!(validate_png_data_url("data:image/jpeg;base64,abc").is_err());
        assert!(validate_png_data_url("data:image/png;base64,   ").is_err());
        assert!(validate_png_data_url("iVBORw0KGgo=").is_err());
    }

    #[test]
    fn test_sanitize_export_filename_hardened() {
        assert_eq!(sanitize_export_filename("CON", "sjr"), "_CON.sjr");
        assert_eq!(sanitize_export_filename("lpt1.txt", "png"), "_lpt1.txt.png");
        assert_eq!(sanitize_export_filename("..  my\x00proj.. .", "sjr"), "myproj.sjr");
        assert_eq!(sanitize_export_filename("   ...  ", "png"), "stage.png");
        assert_eq!(sanitize_export_filename("cool.SJR", "sjr"), "cool.sjr");
    }

    #[test]
    fn test_clean_base64_decode_enforces_max_size() {
        let oversized = "A".repeat(MAX_EXPORT_BASE64_LEN + 4);
        assert!(clean_base64_decode(&oversized).is_err());
    }
}
