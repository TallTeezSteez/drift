//! Harbors: a harbor is a folder that holds your notes (Drift's version of an Obsidian vault).
//! The start page lists the harbors you've used, opens one, or makes a new one in Documents, OneDrive or a folder
//! you pick. Nothing is ever moved or deleted: switching just tells Drift which folder to use next.
//! The list lives in Drift's own settings file (drift-config.json), next to `notesFolder`.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
#[cfg(desktop)]
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize, Clone)]
pub struct Harbor {
    name: String,
    path: String,
    opened: u64,
    exists: bool,
}

#[derive(Serialize)]
pub struct HarborList {
    current: String,
    harbors: Vec<Harbor>,
    /// True until a harbor has been picked or made once (shows the start page when Drift opens).
    first_run: bool,
    documents: Option<String>,
    onedrive: Option<String>,
}

pub fn read_config() -> serde_json::Value {
    let v = crate::config_file()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if v.is_object() { v } else { serde_json::json!({}) }
}

pub fn write_config(v: &serde_json::Value) -> Result<(), String> {
    let file = crate::config_file().ok_or("No settings folder")?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&file, v.to_string()).map_err(|e| e.to_string())
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Documents\Drift: where Drift kept notes before harbors.
fn default_root() -> Option<PathBuf> {
    dirs::document_dir().or_else(|| dirs::home_dir().map(|h| h.join("Documents"))).map(|d| d.join("Drift"))
}

/// OneDrive's Documents folder (or OneDrive itself), if OneDrive is set up on this computer.
fn onedrive_docs() -> Option<PathBuf> {
    let base = std::env::var_os("OneDrive").map(PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join("OneDrive")))?;
    if !base.exists() {
        return None;
    }
    let docs = base.join("Documents");
    Some(if docs.exists() { docs } else { base })
}

fn name_of(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.to_string_lossy().to_string())
}

fn list_from(v: &serde_json::Value) -> Vec<Harbor> {
    v.get("harbors")
        .and_then(|h| h.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|h| {
                    let path = h.get("path")?.as_str()?.to_string();
                    Some(Harbor {
                        name: h.get("name").and_then(|n| n.as_str()).unwrap_or("Harbor").to_string(),
                        exists: Path::new(&path).exists(),
                        opened: h.get("opened").and_then(|o| o.as_u64()).unwrap_or(0),
                        path,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Makes `path` the harbor Drift uses: puts it at the top of the list and makes the main folders if missing.
fn use_harbor(path: &Path, name: &str) -> Result<String, String> {
    for d in ["Inbox", "Notes", "Docs", "Files"] {
        std::fs::create_dir_all(path.join(d)).map_err(|e| e.to_string())?;
    }
    let mut v = read_config();
    let p = path.to_string_lossy().to_string();
    let mut list: Vec<serde_json::Value> = list_from(&v)
        .into_iter()
        .filter(|h| h.path != p)
        .map(|h| serde_json::json!({ "name": h.name, "path": h.path, "opened": h.opened }))
        .collect();
    list.insert(0, serde_json::json!({ "name": name, "path": p, "opened": now() }));
    list.truncate(20);
    v["notesFolder"] = serde_json::json!(p);
    v["harbors"] = serde_json::Value::Array(list);
    v["setupDone"] = serde_json::json!(true);
    write_config(&v)?;
    Ok(p)
}

/// The harbors you've used, which one is open, and whether this is the very first start.
#[tauri::command]
pub fn harbor_list() -> Result<HarborList, String> {
    let v = read_config();
    let mut harbors = list_from(&v);
    let current = crate::configured_root().or_else(default_root).map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    // Notes from before harbors (Documents\Drift) show up as a harbor you can keep using.
    if let Some(d) = default_root() {
        let ds = d.to_string_lossy().to_string();
        if d.exists() && !harbors.iter().any(|h| h.path == ds) {
            harbors.push(Harbor { name: "Drift".into(), path: ds, opened: 0, exists: true });
        }
    }
    Ok(HarborList {
        current,
        harbors,
        first_run: v.get("setupDone").and_then(|b| b.as_bool()) != Some(true),
        documents: dirs::document_dir().map(|d| d.to_string_lossy().to_string()),
        onedrive: onedrive_docs().map(|d| d.to_string_lossy().to_string()),
    })
}

/// Opens a harbor from the list (only folders already in the list, or Documents\Drift).
#[tauri::command]
pub fn harbor_open(path: String) -> Result<String, String> {
    let v = read_config();
    let known = list_from(&v).into_iter().find(|h| h.path == path).map(|h| h.name);
    let is_default = default_root().map(|d| d.to_string_lossy() == path.as_str()).unwrap_or(false);
    let name = match (known, is_default) {
        (Some(n), _) => n,
        (None, true) => "Drift".to_string(),
        _ => return Err("Use \"Open a folder\" to add that folder first.".into()),
    };
    let p = PathBuf::from(&path);
    if !p.exists() && !is_default {
        return Err("That harbor's folder isn't there anymore (moved, renamed, or on a drive that isn't plugged in).".into());
    }
    use_harbor(&p, &name)
}

/// Takes a harbor off the list. The folder and the notes in it stay exactly where they are.
#[tauri::command]
pub fn harbor_forget(path: String) -> Result<(), String> {
    let mut v = read_config();
    let list: Vec<serde_json::Value> = list_from(&v)
        .into_iter()
        .filter(|h| h.path != path)
        .map(|h| serde_json::json!({ "name": h.name, "path": h.path, "opened": h.opened }))
        .collect();
    v["harbors"] = serde_json::Value::Array(list);
    write_config(&v)
}

/// Open a folder you already have as a harbor (you pick it in the folder box).
#[cfg(desktop)]
#[tauri::command]
pub async fn harbor_pick_open(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title("Pick a folder to open as a harbor").blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(fp) = chosen else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    let name = name_of(&path);
    use_harbor(&path, &name).map(Some)
}

/// Make a new harbor called `name` in Documents, OneDrive, or a folder you pick ("pick").
#[cfg(desktop)]
#[tauri::command]
pub async fn harbor_create(app: tauri::AppHandle, name: String, place: String) -> Result<Option<String>, String> {
    let clean: String = name
        .chars()
        .filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect::<String>()
        .trim()
        .trim_matches('.')
        .to_string();
    if clean.is_empty() {
        return Err("Give your harbor a name.".into());
    }
    let base: PathBuf = match place.as_str() {
        "documents" => dirs::document_dir().ok_or("Couldn't find the Documents folder")?,
        "onedrive" => onedrive_docs().ok_or("OneDrive isn't set up on this computer")?,
        _ => {
            let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title("Where should the new harbor go?").blocking_pick_folder())
                .await
                .map_err(|e| e.to_string())?;
            let Some(fp) = chosen else { return Ok(None) };
            fp.into_path().map_err(|e| e.to_string())?
        }
    };
    let path = base.join(&clean);
    let has_stuff = std::fs::read_dir(&path).map(|mut d| d.next().is_some()).unwrap_or(false);
    if has_stuff {
        return Err(format!("There's already a folder named \"{clean}\" there. Pick another name, or use Open a folder to use it as it is."));
    }
    let p = use_harbor(&path, &clean)?;
    let welcome = path.join("Notes").join("Welcome to Drift.md");
    if !welcome.exists() {
        let _ = std::fs::write(welcome, include_str!("../welcome.md"));
    }
    Ok(Some(p))
}

#[cfg(mobile)]
#[tauri::command]
pub async fn harbor_pick_open() -> Result<Option<String>, String> {
    Err("On iPhone and iPad, Drift keeps one harbor in its own folder (Files app > On My iPhone > Drift).".into())
}
#[cfg(mobile)]
#[tauri::command]
pub async fn harbor_create(name: String, place: String) -> Result<Option<String>, String> {
    let _ = (name, place);
    Err("On iPhone and iPad, Drift keeps one harbor in its own folder (Files app > On My iPhone > Drift).".into())
}
