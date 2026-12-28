// Drift's Rust side: file work inside the notes folder, a tiny localhost caller for plugins (Updraft's connector),
// and the app plugins (updater, global hotkey, one-window-only).
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Component, Path, PathBuf};
use std::collections::HashSet;
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

mod harbor;
mod syncsafe;
mod bin;
mod history;
mod spaces;
mod linkcard;
#[cfg(desktop)]
mod hub;
#[cfg(desktop)]
mod updates;
#[cfg(desktop)]
mod voice;
#[cfg(desktop)]
mod aiapps;

/// Names of every font family installed on this PC, for the font pickers (read only; nothing is changed).
#[tauri::command]
async fn system_fonts() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();
        let mut names: Vec<String> = db.faces().filter_map(|f| f.families.first().map(|(n, _)| n.clone())).filter(|n| !n.starts_with('.') && !n.starts_with('@')).collect();
        names.sort_by_key(|n| n.to_lowercase());
        names.dedup();
        names
    })
    .await
    .unwrap_or_default()
}

/// Files outside the notes folder that the owner picked himself in an Open or Save box this session.
/// Only these can be read or written from outside the notes folder (Notepad-style editing in place).
#[derive(Default)]
struct Picked(Mutex<HashSet<PathBuf>>);

/// The notes folder: Documents\Drift (made on first run). DRIFT_NOTES overrides it for testing.
/// Drift's own settings file (only the notes folder location lives here; everything else is in the app).
fn config_file() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("Drift").join("drift-config.json"))
}
fn configured_root() -> Option<PathBuf> {
    let raw = std::fs::read_to_string(config_file()?).ok()?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    v.get("notesFolder")?.as_str().map(PathBuf::from).filter(|p| p.is_absolute())
}

fn notes_root_path() -> Result<PathBuf, String> {
    let root = match std::env::var_os("DRIFT_NOTES") {
        Some(p) => PathBuf::from(p),
        None => match configured_root() {
            Some(p) => p,
            // iPhone / iPad: the app's own Documents folder (shown in the Files app under On My iPhone > Drift).
            None => dirs::document_dir().or_else(|| dirs::home_dir().map(|h| h.join("Documents"))).ok_or("Couldn't find the Documents folder")?.join("Drift"),
        },
    };
    if !root.exists() {
        std::fs::create_dir_all(root.join("Inbox")).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(root.join("Notes")).map_err(|e| e.to_string())?;
        std::fs::write(root.join("Notes").join("Welcome to Drift.md"), include_str!("../welcome.md")).map_err(|e| e.to_string())?;
    }
    Ok(root)
}

/// Turns a relative "Folder/Note.md" into a full path, and refuses anything that tries to leave the notes folder.
fn resolve(rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    if rel_path.is_absolute() || rel_path.components().any(|c| matches!(c, Component::ParentDir | Component::Prefix(_) | Component::RootDir)) {
        return Err("That path isn't inside your notes folder.".into());
    }
    let notes = notes_root_path()?;
    // Pages of a space that lives in its own folder (`Spaces/<name>/...`, see spaces.rs) stay inside that folder instead.
    let (root, rest) = match spaces::split(rel_path, &spaces::list()) {
        Some(found) => found?,
        None => (notes, rel_path.to_path_buf()),
    };
    let full = if rest.as_os_str().is_empty() { root.clone() } else { root.join(&rest) };
    // A shortcut (symlink) inside the notes folder could point somewhere else: check where the path really lands.
    // The nearest part that exists is resolved, so new files and folders still work.
    let real_root = root.canonicalize().map_err(|e| e.to_string())?;
    if let Some(existing) = full.ancestors().find(|a| a.exists()) {
        let real = existing.canonicalize().map_err(|e| e.to_string())?;
        if !real.starts_with(&real_root) {
            return Err("That path isn't inside your notes folder.".into());
        }
    }
    Ok(full)
}

#[derive(Serialize)]
struct Entry {
    path: String,
    name: String,
    dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    children: Option<Vec<Entry>>,
    modified: Option<u64>,
    /// When the file was made (Windows and Mac report it; some Linux file systems don't).
    #[serde(skip_serializing_if = "Option::is_none")]
    created: Option<u64>,
    /// File size in bytes (files only), for the Files library.
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
}

fn walk(dir: &Path, rel: &str, depth: usize) -> Vec<Entry> {
    let mut out = Vec::new();
    let Ok(read) = std::fs::read_dir(dir) else { return out };
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        // Dot folders, node_modules, and half-written saves / Syncthing temp files (hidden, never deleted).
        if name.starts_with('.') || name == "node_modules" || syncsafe::hidden_temp(&name) {
            continue;
        }
        let Ok(meta) = item.metadata() else { continue };
        let path = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64);
        let created = meta.created().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64);
        let is_dir = meta.is_dir();
        let size = if is_dir { None } else { Some(meta.len()) };
        let children = if is_dir && depth < 12 { Some(walk(&item.path(), &path, depth + 1)) } else if is_dir { Some(vec![]) } else { None };
        out.push(Entry { path, name, dir: is_dir, children, modified, created, size });
    }
    out
}

#[tauri::command]
fn notes_root() -> Result<String, String> {
    Ok(notes_root_path()?.to_string_lossy().to_string())
}

#[tauri::command]
fn notes_tree() -> Result<Vec<Entry>, String> {
    let root = notes_root_path()?;
    let mut tree = walk(&root, "", 0);
    let own = spaces::list();
    if !own.is_empty() {
        tree.retain(|e| e.path != spaces::ROOT);
        let children = own.iter().map(|s| {
            let path = format!("{}/{}", spaces::ROOT, s.name);
            let children = Some(if s.there { walk(Path::new(&s.folder), &path, 1) } else { vec![] });
            Entry { path, name: s.name.clone(), dir: true, children, modified: None, created: None, size: None }
        }).collect();
        tree.push(Entry { path: spaces::ROOT.into(), name: spaces::ROOT.into(), dir: true, children: Some(children), modified: None, created: None, size: None });
    }
    Ok(tree)
}

#[tauri::command]
fn read_text(path: String) -> Result<String, String> {
    let bytes = std::fs::read(resolve(&path)?).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).to_string())
}

/// Saves by writing a temp file and swapping it in, so a crash mid-save never leaves half a note.
fn write_atomic(target: &Path, data: &[u8]) -> Result<(), String> {
    syncsafe::write_atomic_stamped(target, data).map(|_| ())
}

#[derive(Serialize)]
struct StampedText {
    text: String,
    stamp: Option<syncsafe::Stamp>,
}

/// Reads a note with the stamp of exactly what was read (for open pages: the sync check and the save compare against it).
#[tauri::command]
fn read_text_stamped(path: String) -> Result<StampedText, String> {
    let (bytes, stamp) = syncsafe::read_stamped(&resolve(&path)?)?;
    Ok(StampedText { text: String::from_utf8_lossy(&bytes).to_string(), stamp })
}

/// Saves a note and returns the stamp of exactly what was written.
#[tauri::command]
fn write_text_stamped(path: String, text: String) -> Result<Option<syncsafe::Stamp>, String> {
    syncsafe::write_atomic_stamped(&resolve(&path)?, text.as_bytes())
}

/// Saves a note only if it is still exactly what was read (`expect`); `null` = only if nothing is there yet (a new page).
/// Else the error is "changed" and nothing is written. Links panel's Link it, Merge / Split pages (LinksPanel.tsx, Composer.tsx).
#[tauri::command]
fn write_text_if(path: String, text: String, expect: Option<syncsafe::Stamp>) -> Result<Option<syncsafe::Stamp>, String> {
    syncsafe::write_if_stamped(&resolve(&path)?, text.as_bytes(), expect.as_ref())
}

/// What is on disk right now (modified time in ms + size), or nothing when the file isn't there.
/// Drift compares it with what it last read or wrote to spot changes from another device, even older-dated ones.
#[tauri::command]
fn file_stamp(path: String) -> Result<Option<syncsafe::Stamp>, String> {
    Ok(syncsafe::stamp(&resolve(&path)?))
}

/// Copies a file to a new name next to it (the conflict copy). Refuses to overwrite anything.
#[tauri::command]
fn copy_path(from: String, to: String) -> Result<(), String> {
    syncsafe::copy_new(&resolve(&from)?, &resolve(&to)?)
}

/// Makes sure Syncthing's ignore list (.stignore in the notes folder) has Drift's lines. A missing file is made;
/// The owner's own file is only added to (at the end) when `add` is true (the button in Settings > Sync).
#[tauri::command]
fn sync_prepare(add: bool) -> Result<syncsafe::IgnoreStatus, String> {
    syncsafe::prepare_ignore(&notes_root_path()?, add)
}

#[tauri::command]
fn write_text(path: String, text: String) -> Result<(), String> {
    write_atomic(&resolve(&path)?, text.as_bytes())
}

#[tauri::command]
fn read_b64(path: String) -> Result<String, String> {
    Ok(B64.encode(std::fs::read(resolve(&path)?).map_err(|e| e.to_string())?))
}

#[tauri::command]
fn write_b64(path: String, data: String) -> Result<(), String> {
    let bytes = B64.decode(data).map_err(|e| e.to_string())?;
    write_atomic(&resolve(&path)?, &bytes)
}

#[tauri::command]
fn make_dir(path: String) -> Result<(), String> {
    std::fs::create_dir_all(resolve(&path)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn rename_path(from: String, to: String) -> Result<(), String> {
    if spaces::is_root(&from) || spaces::is_root(&to) {
        return Err("That's a workspace's own folder, so it stays where it is.".into());
    }
    let (a, b) = (resolve(&from)?, resolve(&to)?);
    if b.exists() {
        return Err("Something with that name is already there.".into());
    }
    if let Some(parent) = b.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    spaces::move_any(&a, &b)?;
    // Version history follows the page (or folder). A problem there never fails the rename: the old copies just age out.
    let _ = history::move_page(&notes_root_path()?, &from, &to);
    Ok(())
}

// ---- Version history (history.rs): every page path goes through resolve() first ---------------------------------

#[derive(Serialize)]
struct HistVersion {
    name: String,
    modified: u64,
    size: u64,
}

/// Keeps `text` as a new copy of the page (`stamp` = "YYYYMMDD-HHMMSS", local time). Never overwrites; returns its name.
#[tauri::command]
fn history_save(path: String, stamp: String, text: String) -> Result<String, String> {
    resolve(&path)?;
    history::save(&notes_root_path()?, &path, &stamp, text.as_bytes())
}

/// A page with no copies yet gets one of what is on disk now (called before its first save of the run).
#[tauri::command]
fn history_seed(path: String, stamp: String) -> Result<bool, String> {
    let page = resolve(&path)?;
    history::seed(&notes_root_path()?, &path, &page, &stamp)
}

/// A page's copies, newest first.
#[tauri::command]
fn history_list(path: String) -> Result<Vec<HistVersion>, String> {
    resolve(&path)?;
    Ok(history::list(&notes_root_path()?, &path)?.into_iter().map(|v| HistVersion { name: v.name, modified: v.modified, size: v.size }).collect())
}

/// One copy's text.
#[tauri::command]
fn history_read(path: String, name: String) -> Result<String, String> {
    resolve(&path)?;
    Ok(String::from_utf8_lossy(&history::read(&notes_root_path()?, &path, &name)?).to_string())
}

/// Removes copies older than `keep_days` and past `max` per page (the newest of each page always stays).
/// Only ever acts inside <notes folder>/.drift/history (see history::prune).
#[tauri::command]
async fn history_prune(keep_days: u32, max: u32) -> Result<usize, String> {
    let root = notes_root_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
        history::prune(&root, keep_days.max(1) as u64 * 86_400_000, max.max(1) as usize, now)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pages that still have copies but are gone from the notes folder.
#[tauri::command]
fn history_gone() -> Result<Vec<String>, String> {
    // Pages in a space's own folder aren't under the notes folder: ask where they really live. A space that isn't here right now isn't "gone".
    let own = spaces::list();
    Ok(history::gone(&notes_root_path()?).into_iter().filter(|p| match spaces::split(Path::new(p), &own) { Some(Ok((root, rest))) => !root.join(rest).exists(), Some(Err(_)) => false, None => true }).collect())
}

/// Never deletes for good: everything goes to the Recycle Bin (Trash on a Mac).
#[tauri::command]
fn trash_path(path: String) -> Result<(), String> {
    if spaces::is_root(&path) {
        return Err("That's a workspace's own folder, so it can't be deleted from here.".into());
    }
    #[cfg(desktop)]
    return trash::delete(resolve(&path)?).map_err(|e| e.to_string());
    // iPhone / iPad have no Recycle Bin an app can use: deleted things go to the notes folder's .drift/trash.
    #[cfg(mobile)]
    {
        let from = resolve(&path)?;
        let bin = notes_root_path()?.join(".drift").join("trash");
        std::fs::create_dir_all(&bin).map_err(|e| e.to_string())?;
        let name = from.file_name().ok_or("Nothing to delete")?.to_string_lossy().to_string();
        let stamp = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        std::fs::rename(&from, bin.join(format!("{stamp} {name}"))).map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn path_exists(path: String) -> Result<bool, String> {
    Ok(resolve(&path)?.exists())
}

#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let full = resolve(&path)?;
    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer").arg(format!("/select,{}", full.display())).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg("-R").arg(&full).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open").arg(full.parent().unwrap_or(&full)).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// PDF viewer's "Open in the default app": a .pdf in the notes folder (`resolve`), or one the owner picked himself this session
/// (`Picked`: the Open box or File Explorer). Only PDFs, so this can never start a program.
#[tauri::command]
fn open_pdf_default(app: tauri::AppHandle, picked: tauri::State<'_, Picked>, path: String, outside: bool) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let full = if outside { picked_path(&picked, &path)? } else { resolve(&path)? };
    // The name as given and the real file behind it (a shortcut / link named x.pdf) must both be PDFs.
    let pdf = |p: &std::path::Path| p.extension().map(|x| x.eq_ignore_ascii_case("pdf")).unwrap_or(false);
    let real = full.canonicalize().map_err(|_| "That PDF isn't there any more.".to_string())?;
    if !pdf(&full) || !pdf(&real) || !real.is_file() { return Err("That isn't a PDF file.".into()); }
    app.opener().open_path(real.to_string_lossy().to_string(), None::<&str>).map_err(|e| e.to_string())
}

/// POSTs one JSON-RPC message to an MCP server on this computer (127.0.0.1 only) and returns the reply body.
/// Used by the Updraft plugin; Updraft's connector refuses calls from web pages, so it can't come from the page.
#[tauri::command]
async fn local_mcp_post(port: u16, key: String, body: String) -> Result<String, String> {
    // The key goes into a header, so a line break in it could sneak in extra headers: refuse that.
    if key.contains('\r') || key.contains('\n') {
        return Err("That key has a line break in it. Copy it again from the app.".into());
    }
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let addr = format!("127.0.0.1:{port}");
        let mut stream = TcpStream::connect_timeout(&addr.parse().map_err(|_| "bad port")?, Duration::from_secs(3))
            .map_err(|_| "Couldn't reach the app on this PC. Is it running?".to_string())?;
        stream.set_read_timeout(Some(Duration::from_secs(20))).ok();
        let req = format!(
            "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {key}\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(req.as_bytes()).map_err(|e| e.to_string())?;
        let mut raw = Vec::new();
        stream.read_to_end(&mut raw).map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&raw).to_string();
        let (head, rest) = text.split_once("\r\n\r\n").ok_or("Odd reply from the app")?;
        let status = head.lines().next().unwrap_or("");
        if status.contains(" 401") || status.contains(" 403") {
            return Err("The app said the key is wrong. Copy it again from the app.".into());
        }
        let body = if head.to_ascii_lowercase().contains("transfer-encoding: chunked") { dechunk(rest) } else { rest.to_string() };
        Ok(body.trim().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn dechunk(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some((size_line, after)) = rest.split_once("\r\n") {
        let size = usize::from_str_radix(size_line.trim(), 16).unwrap_or(0);
        if size == 0 || after.len() < size {
            break;
        }
        out.push_str(&after[..size]);
        rest = after[size..].trim_start_matches("\r\n");
    }
    out
}


/// Change where notes live (for example a folder Syncthing syncs to the home server). Nothing is moved or deleted:
/// Drift just starts using the folder you pick (it makes Inbox / Notes / Docs / Files inside if they're missing).
#[cfg(mobile)]
#[tauri::command]
async fn pick_notes_folder() -> Result<Option<String>, String> {
    Err("On iPhone and iPad, Drift keeps notes in its own folder (Files app > On My iPhone > Drift). Sync it with Möbius Sync.".into())
}
#[cfg(desktop)]
#[tauri::command]
async fn pick_notes_folder(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title("Pick the folder for your Drift notes").blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(fp) = chosen else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    let mut v = harbor::read_config(); // keep everything else in there (harbors, code folders, spaces)
    v["notesFolder"] = serde_json::json!(path.to_string_lossy());
    harbor::write_config(&v)?;
    for d in ["Inbox", "Notes", "Docs", "Files"] {
        let _ = std::fs::create_dir_all(path.join(d));
    }
    Ok(Some(path.to_string_lossy().to_string()))
}

#[derive(Serialize)]
struct SyncInfo {
    root: String,
    syncthing: bool,  // the folder (or a parent) has Syncthing's .stfolder marker
    onedrive: bool,
    conflicts: Vec<String>,
    /// Conflict copies of Drift's own settings files, right inside .drift/ (hidden from the notes list).
    hidden: Vec<String>,
    /// Newest modified time (ms) of .drift/tags.json, notebooks.json and modes.json: a change = reload them.
    stores: u64,
    /// Syncthing's .stfolder is in the notes folder itself (false = Syncthing syncs a folder above it).
    at_root: bool,
}

/// What's syncing the notes folder, and any "sync conflict" copies Syncthing or OneDrive left behind.
#[tauri::command]
fn sync_info() -> Result<SyncInfo, String> {
    let root = notes_root_path()?;
    let syncthing = root.ancestors().any(|a| a.join(".stfolder").exists());
    let lower = root.to_string_lossy().to_lowercase();
    let onedrive = lower.contains("onedrive");
    let mut conflicts = Vec::new();
    fn walk_c(dir: &Path, rel: &str, out: &mut Vec<String>, depth: usize) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || syncsafe::hidden_temp(&name) { continue; }
            let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if e.path().is_dir() { if depth < 12 { walk_c(&e.path(), &r, out, depth + 1); } }
            else if syncsafe::is_conflict_name(&name) { out.push(r); }
        }
    }
    walk_c(&root, "", &mut conflicts, 0);
    for s in spaces::list().iter().filter(|s| s.there) { walk_c(Path::new(&s.folder), &format!("{}/{}", spaces::ROOT, s.name), &mut conflicts, 1); }
    let hidden = syncsafe::hidden_conflicts(&root);
    let stores = syncsafe::stores_time(&root);
    let at_root = root.join(".stfolder").exists();
    Ok(SyncInfo { root: root.to_string_lossy().to_string(), syncthing, onedrive, conflicts, hidden, stores, at_root })
}

#[derive(Serialize)]
struct OpenedFile {
    path: String,
    name: String,
    b64: String,
}

/// Open box (Ctrl+O). Returns the file's bytes; .md/.txt are then edited right where they are, like Notepad.
#[tauri::command]
async fn pick_open_file(app: tauri::AppHandle, picked: tauri::State<'_, Picked>) -> Result<Option<OpenedFile>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .add_filter("Notes and documents", &["md", "markdown", "txt", "log", "csv", "json", "docx", "ddoc", "pdf"])
            .add_filter("All files", &["*"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(fp) = chosen else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    picked.0.lock().unwrap().insert(path.clone());
    Ok(Some(OpenedFile {
        name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
        path: path.to_string_lossy().to_string(),
        b64: B64.encode(bytes),
    }))
}

/// Save box ("Save a copy…" / Save As outside the notes folder). Windows asks before replacing a file.
#[cfg(mobile)]
#[tauri::command]
async fn pick_save_path() -> Result<Option<String>, String> {
    Err("Save a copy isn't on iPhone and iPad yet. Use Export, then Share.".into())
}
#[cfg(desktop)]
#[tauri::command]
async fn pick_save_path(app: tauri::AppHandle, picked: tauri::State<'_, Picked>, name: String, ext: String) -> Result<Option<String>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(move || {
        let label = match ext.as_str() { "docx" => "Word document", "md" => "Markdown", "txt" => "Text", "html" => "Web page", _ => "File" };
        app.dialog().file().set_file_name(name).add_filter(label, &[ext.as_str()]).blocking_save_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(fp) = chosen else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    picked.0.lock().unwrap().insert(path.clone());
    Ok(Some(path.to_string_lossy().to_string()))
}

fn picked_path(picked: &Picked, path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if picked.0.lock().unwrap().contains(&p) { Ok(p) } else { Err("Drift can only change files you opened or saved yourself.".into()) }
}

#[tauri::command]
fn read_external(picked: tauri::State<'_, Picked>, path: String) -> Result<String, String> {
    let bytes = std::fs::read(picked_path(&picked, &path)?).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).to_string())
}

#[tauri::command]
fn write_external(picked: tauri::State<'_, Picked>, path: String, data: String, base64: bool) -> Result<(), String> {
    let target = picked_path(&picked, &path)?;
    let bytes = if base64 { B64.decode(data).map_err(|e| e.to_string())? } else { data.into_bytes() };
    write_atomic(&target, &bytes)
}

/// Files Windows handed Drift ("Open with" / double-click in File Explorer), waiting for the page to take them.
/// They count as picked, like the Open box, so .md/.txt can be edited where they are.
#[derive(Default)]
struct Launch(Mutex<Vec<PathBuf>>);

/// True for an argument that is an address with a scheme (`drift://…`, `drift:x/../…`, `file:…`), not a file path.
/// A drive letter (`C:\notes\a.md`) is one letter before the colon, so it stays a path; so do `\\server\share` paths.
fn has_scheme(arg: &str) -> bool {
    match arg.split_once(':') {
        Some((s, _)) => s.len() > 1 && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.')),
        None => false,
    }
}

/// The file paths in a command line (skips the program itself and switches like --flag).
/// Since `drift://` links are registered, a web page can start Drift with one argument it picked: anything that looks like
/// an address is never treated as a file (Windows would resolve `drift:x/../../…` as a path), so a link can't put a file
/// on the `Picked` list. Links are handled by the deep-link plugin and the page's own checks only.
fn launch_paths(args: &[String]) -> Vec<PathBuf> {
    args.iter().skip(1).filter(|a| !a.starts_with('-') && !has_scheme(a)).map(PathBuf::from).filter(|p| p.is_file()).collect()
}

fn queue_launch(app: &tauri::AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() { return; }
    if let Some(picked) = app.try_state::<Picked>() { picked.0.lock().unwrap().extend(paths.iter().cloned()); }
    if let Some(l) = app.try_state::<Launch>() { l.0.lock().unwrap().extend(paths); }
}

/// The page asks for the waiting files once it's ready (and again on the "drift-open-files" nudge).
#[tauri::command]
fn launch_files(launch: tauri::State<'_, Launch>) -> Vec<OpenedFile> {
    let paths: Vec<PathBuf> = std::mem::take(&mut *launch.0.lock().unwrap());
    paths.into_iter().filter_map(|path| {
        let bytes = std::fs::read(&path).ok()?;
        Some(OpenedFile {
            name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
            path: path.to_string_lossy().to_string(),
            b64: B64.encode(bytes),
        })
    }).collect()
}

/// Opens the system print box for the window (the page shows only the document while printing).
#[tauri::command]
fn print_window(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(desktop)]
    return window.print().map_err(|e| e.to_string());
    #[cfg(mobile)]
    {
        let _ = window;
        Err("Printing from iPhone and iPad isn't ready yet. Export to PDF, then Share > Print.".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(Picked::default())
        .manage(Launch::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init());

    // Computer-only parts: one window at a time, updates and the global hotkeys.
    #[cfg(desktop)]
    let builder = builder
        .manage(updates::Pending::default())
        .manage(hub::Hub::default())
        .manage(voice::Voice::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Drift is already open and a file was double-clicked: hand it to the open window.
            let paths = launch_paths(&args);
            if !paths.is_empty() {
                queue_launch(app, paths);
                let _ = tauri::Emitter::emit(app, "drift-open-files", ());
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // drift:// links (Links into Drift): the plugin hands the raw link to the page (src/lib/driftLinks.ts), which checks it.
        // A second start with a link comes through single-instance above (its deep-link feature) and brings the window forward.
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            // Started by double-clicking a file in File Explorer: keep it until the page asks (launch_files).
            queue_launch(app.handle(), launch_paths(&std::env::args().collect::<Vec<_>>()));
            Ok(())
        })
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            notes_root, notes_tree, read_text, write_text, read_b64, write_b64, make_dir, rename_path, trash_path, bin::bin_list, bin::bin_restore,
            path_exists, reveal_path, local_mcp_post, pick_open_file, launch_files, pick_save_path, read_external, write_external,
            open_pdf_default,
            print_window, pick_notes_folder, sync_info, system_fonts, file_stamp, copy_path, sync_prepare, read_text_stamped, write_text_stamped, write_text_if,
            history_save, history_seed, history_list, history_read, history_prune, history_gone,
            hub::hub_share, spaces::space_list, spaces::space_make, spaces::space_pick, spaces::space_forget,
            harbor::harbor_list, harbor::harbor_open, harbor::harbor_forget, harbor::harbor_pick_open, harbor::harbor_create,
            updates::update_check, updates::update_install,
            voice::voice_status, voice::voice_install, voice::voice_remove, voice::voice_file,
            aiapps::ai_status, aiapps::ai_connect, aiapps::ai_disconnect, aiapps::ai_refresh, linkcard::link_card
        ]);
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        notes_root, notes_tree, read_text, write_text, read_b64, write_b64, make_dir, rename_path, trash_path, bin::bin_list, bin::bin_restore,
        path_exists, reveal_path, local_mcp_post, pick_open_file, launch_files, pick_save_path, read_external, write_external,
        open_pdf_default,
        print_window, pick_notes_folder, sync_info, system_fonts, file_stamp, copy_path, sync_prepare, read_text_stamped, write_text_stamped, write_text_if,
        history_save, history_seed, history_list, history_read, history_prune, history_gone,
        spaces::space_list, spaces::space_forget,
        harbor::harbor_list, harbor::harbor_open, harbor::harbor_forget, harbor::harbor_pick_open, harbor::harbor_create, linkcard::link_card
    ]);

    builder
        .build(tauri::generate_context!())
        .expect("error while running Drift")
        .run(|_app, _event| {
            // Stop sharing a workspace from this computer when Drift closes, so nothing keeps running in the background.
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                _app.state::<hub::Hub>().stop();
            }
        });
}

#[cfg(all(test, unix))]
mod tests {
    #[test]
    fn a_link_is_never_a_launch_file() {
        // Addresses are not file paths, whatever comes after the scheme.
        for a in ["drift://open?page=a.md", "drift:x/../../../Windows/win.ini", "DRIFT:x/../a.md", "file:///C:/Users/x/a.md", "https://example.com/a.md", "ms-settings:x"] {
            assert!(super::has_scheme(a), "{a}");
        }
        // Real paths stay paths: drive letters, UNC, Mac / Linux paths (also with a colon in a file name), plain names.
        for a in ["C:\\Users\\x\\a.md", "c:/notes/a.md", "\\\\server\\share\\a.md", "/Users/x/Notes/plan: draft.md", "a.md", "Notes/a.md", ".\\a.md"] {
            assert!(!super::has_scheme(a), "{a}");
        }
        // And launch_paths drops them even when a file by that odd name exists.
        let dir = std::env::temp_dir().join(format!("drift-launch-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let real = dir.join("a.md");
        std::fs::write(&real, b"x").unwrap();
        let args = vec!["Drift.exe".to_string(), "drift://open?page=a.md".to_string(), format!("drift:x/../{}", real.display()), real.to_string_lossy().to_string()];
        assert_eq!(super::launch_paths(&args), vec![real.clone()]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    use super::*;

    /// resolve() keeps paths inside the notes folder, even through a shortcut (symlink) that points outside it.
    #[test]
    fn resolve_stays_in_notes_folder() {
        let base = std::env::temp_dir().join(format!("drift-resolve-{}", std::process::id()));
        let notes = base.join("notes");
        let outside = base.join("outside");
        std::fs::create_dir_all(notes.join("Notes")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, notes.join("Notes").join("link")).unwrap();
        std::env::set_var("DRIFT_NOTES", &notes);
        assert!(resolve("Notes/new page.md").is_ok());
        assert!(resolve("Notes/new folder/deeper/page.md").is_ok());
        assert!(resolve("../outside/x.md").is_err());
        assert!(resolve("Notes/link/x.md").is_err());
        let _ = std::fs::remove_dir_all(&base);
    }
}
