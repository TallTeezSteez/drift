//! Spaces that live outside the notes folder: only on this computer, in a folder the owner picked (his work OneDrive), or shared.
//! Pages in one have paths like `Spaces/<name>/...`. `resolve()` in lib.rs turns those into the space's own folder and keeps
//! them inside it, with the same checks as the notes folder. Which folder belongs to which space is per computer
//! (drift-config.json, `spaces`). A folder only gets on that list through `space_make` (Drift picks the spot) or `space_pick`
//! (the folder box): a path never comes from the page. Taking a space off the list never touches its files.

use serde::Serialize;
use std::path::{Component, Path, PathBuf};

/// The folder name these pages are listed under. Not a real folder.
pub const ROOT: &str = "Spaces";

/// Windows' canonical paths start with \\?\ (C:\ becomes \\?\C:\). They look odd in the list, so plain drive paths drop it.
pub fn plain(p: &Path) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => p.to_path_buf(),
    }
}

/// A drive root or the whole user folder: never a workspace.
pub fn too_wide(p: &Path) -> bool {
    p.parent().is_none() || dirs::home_dir().and_then(|h| h.canonicalize().ok()).as_deref() == Some(p)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Space {
    pub name: String,
    pub folder: String,
    /// "here" (only this computer), "folder" (picked), "shared".
    pub kind: String,
    /// False = the folder isn't there right now (OneDrive signed out, a drive unplugged).
    pub there: bool,
}

/// Spaces on this computer that belong to the open notes folder.
pub fn list_in(v: &serde_json::Value, notes: &Path) -> Vec<Space> {
    let notes = notes.to_string_lossy();
    v.get("spaces").and_then(|s| s.as_array()).map(|a| {
        a.iter().filter_map(|s| {
            if s.get("notes")?.as_str()? != notes { return None; }
            let name = s.get("name")?.as_str()?.to_string();
            let folder = s.get("folder")?.as_str()?.to_string();
            if !good_name(&name) || !Path::new(&folder).is_absolute() { return None; }
            Some(Space { there: Path::new(&folder).is_dir(), kind: s.get("kind").and_then(|k| k.as_str()).unwrap_or("folder").to_string(), name, folder })
        }).collect()
    }).unwrap_or_default()
}

pub fn list() -> Vec<Space> {
    match crate::notes_root_path() {
        Ok(n) => list_in(&crate::harbor::read_config(), &n),
        Err(_) => vec![],
    }
}

/// A plain folder name that works on every device.
pub fn good_name(n: &str) -> bool {
    !n.is_empty() && n.len() <= 80 && n.trim() == n && !n.starts_with('.') && !n.ends_with('.') && !n.chars().any(|c| c.is_control() || matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
}

/// `Spaces/<name>/rest` -> the space's folder and the rest. `None` = not a space path. An unknown space, or one whose folder
/// isn't there, is an error, so nothing is ever made in the wrong spot.
pub fn split(rel: &Path, spaces: &[Space]) -> Option<Result<(PathBuf, PathBuf), String>> {
    let mut parts = rel.components();
    match parts.next() { Some(Component::Normal(c)) if c == ROOT => {} , _ => return None }
    let Some(Component::Normal(name)) = parts.next() else { return Some(Err("Pick a workspace first.".into())) };
    let name = name.to_string_lossy();
    Some(match spaces.iter().find(|s| s.name == name) {
        None => Err(format!("The workspace \"{name}\" isn't on this computer.")),
        Some(s) if !s.there => Err(format!("The folder for \"{name}\" isn't there right now.")),
        Some(s) => Ok((PathBuf::from(&s.folder), parts.as_path().to_path_buf())),
    })
}

/// `Spaces` or `Spaces/<name>` itself: never renamed, moved or deleted as if it were an ordinary folder.
pub fn is_root(rel: &str) -> bool {
    let mut c = Path::new(rel).components();
    matches!(c.next(), Some(Component::Normal(x)) if x == ROOT) && c.nth(1).is_none()
}

/// Is `a` the same folder as `b`, inside it, or around it?
fn overlaps(a: &Path, b: &Path) -> bool {
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    let (a, b) = (real(a), real(b));
    a.starts_with(&b) || b.starts_with(&a)
}

/// Where Drift makes folders for "only this computer" and shared spaces: next to the notes folder, unless something syncs that
/// spot (OneDrive, Syncthing): then the user folder, so nothing else copies them around.
#[cfg(desktop)]
fn base_dir(notes: &Path) -> Result<PathBuf, String> {
    let next = notes.parent().map(Path::to_path_buf);
    let synced = |p: &Path| p.to_string_lossy().to_lowercase().contains("onedrive") || p.ancestors().any(|a| a.join(".stfolder").exists());
    let spot = match next { Some(p) if !synced(&p) && p.parent().is_some() => p, _ => dirs::home_dir().ok_or("Couldn't find your user folder")? };
    Ok(spot.join("Drift workspaces"))
}

#[cfg(desktop)]
fn add(name: &str, folder: &Path, kind: &str) -> Result<Space, String> {
    let notes = crate::notes_root_path()?;
    if !good_name(name) { return Err("That name can't be used for a folder. Try plain letters and numbers.".into()); }
    if notes.join(ROOT).exists() { return Err("Your notes folder has a folder called Spaces, and Drift needs that name. Rename it first.".into()); }
    let have = list();
    if have.iter().any(|s| s.name.to_lowercase() == name.to_lowercase()) { return Err(format!("There's already a workspace folder called \"{name}\".")); }
    if overlaps(folder, &notes) { return Err("That folder is part of your notes folder. Pick one outside it.".into()); }
    if let Some(s) = have.iter().find(|s| overlaps(folder, Path::new(&s.folder))) { return Err(format!("That folder already belongs to \"{}\".", s.name)); }
    let mut v = crate::harbor::read_config();
    let mut all = v.get("spaces").and_then(|s| s.as_array()).cloned().unwrap_or_default();
    all.push(serde_json::json!({ "name": name, "folder": folder.to_string_lossy(), "kind": kind, "notes": notes.to_string_lossy() }));
    v["spaces"] = serde_json::Value::Array(all);
    crate::harbor::write_config(&v)?;
    Ok(Space { name: name.into(), folder: folder.to_string_lossy().into_owned(), kind: kind.into(), there: true })
}

#[tauri::command]
pub fn space_list() -> Vec<Space> { list() }

/// Makes a folder for a space (never uses one that has things in it) and puts it on the list.
#[cfg(desktop)]
#[tauri::command]
pub fn space_make(name: String, kind: String) -> Result<Space, String> {
    if kind != "here" && kind != "shared" { return Err("Unknown kind of workspace.".into()); }
    if !good_name(&name) { return Err("That name can't be used for a folder. Try plain letters and numbers.".into()); }
    let base = base_dir(&crate::notes_root_path()?)?;
    let used = |p: &Path| std::fs::read_dir(p).map(|mut d| d.next().is_some()).unwrap_or(p.exists());
    let mut folder = base.join(&name);
    let mut n = 2;
    while used(&folder) { folder = base.join(format!("{name} {n}")); n += 1; }
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    add(&name, &folder, &kind)
}

/// A space in a folder the owner picks himself, like one in his work OneDrive. What's already in it shows up as pages.
#[cfg(desktop)]
#[tauri::command]
pub async fn space_pick(app: tauri::AppHandle, name: String) -> Result<Option<Space>, String> {
    use tauri_plugin_dialog::DialogExt;
    let title = if name.is_empty() { "Pick a folder to open as a workspace".to_string() } else { format!("Pick the folder for {name}") };
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_title(title).blocking_pick_folder()).await.map_err(|e| e.to_string())?;
    let Some(fp) = chosen else { return Ok(None) };
    let p = fp.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    if too_wide(&p) { return Err("Pick one folder, not a whole drive or your whole user folder.".into()); }
    // No name = called what the folder is called (with a number when that's taken).
    let name = if name.is_empty() {
        let raw: String = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let base = if good_name(&raw) { raw } else { "Workspace".into() };
        let have: Vec<String> = list().iter().map(|s| s.name.to_lowercase()).collect();
        (1..).map(|n| if n == 1 { base.clone() } else { format!("{base} {n}") }).find(|n| !have.contains(&n.to_lowercase())).unwrap()
    } else { name };
    add(&name, &plain(&p), "folder").map(Some)
}

/// Takes a space off this computer's list. The folder and everything in it stay exactly where they are.
#[tauri::command]
pub fn space_forget(name: String) -> Result<(), String> {
    let notes = crate::notes_root_path()?.to_string_lossy().into_owned();
    let mut v = crate::harbor::read_config();
    let mut all = v.get("spaces").and_then(|s| s.as_array()).cloned().unwrap_or_default();
    all.retain(|s| !(s.get("name").and_then(|n| n.as_str()) == Some(name.as_str()) && s.get("notes").and_then(|n| n.as_str()) == Some(notes.as_str())));
    v["spaces"] = serde_json::Value::Array(all);
    crate::harbor::write_config(&v)
}

/// Moves a file or folder. Between drives (or into a synced folder that counts as one) a plain rename can't: then everything is
/// copied to the new spot, checked, and the old one goes to the Recycle Bin. If the copy fails, the original is untouched.
pub fn move_any(a: &Path, b: &Path) -> Result<(), String> {
    match std::fs::rename(a, b) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::CrossesDevices => copy_then_bin(a, b),
        Err(e) => Err(e.to_string()),
    }
}

fn copy_tree(a: &Path, b: &Path) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(a).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() { return Err("There's a shortcut in that folder, so it can't be moved to another drive.".into()); }
    if meta.is_dir() {
        std::fs::create_dir(b).map_err(|e| e.to_string())?;
        for e in std::fs::read_dir(a).map_err(|e| e.to_string())? {
            let e = e.map_err(|e| e.to_string())?;
            copy_tree(&e.path(), &b.join(e.file_name()))?;
        }
        return Ok(());
    }
    crate::syncsafe::copy_new(a, b)?;
    if std::fs::metadata(b).map_err(|e| e.to_string())?.len() != meta.len() { return Err("The copy didn't come out the same size.".into()); }
    if let (Ok(t), Ok(f)) = (meta.modified(), std::fs::File::options().write(true).open(b)) { let _ = f.set_modified(t); }
    Ok(())
}

fn bin(p: &Path) -> Result<(), String> {
    #[cfg(desktop)]
    return trash::delete(p).map_err(|e| e.to_string());
    #[cfg(mobile)]
    { let _ = p; Err("Not on this device.".into()) }
}

fn copy_then_bin(a: &Path, b: &Path) -> Result<(), String> {
    if let Err(e) = copy_tree(a, b) {
        if b.exists() { let _ = bin(b); } // only the half copy Drift just made
        return Err(e);
    }
    bin(a).map_err(|e| format!("It was copied, but the old one couldn't go to the Recycle Bin: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("drift-spaces-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    fn space(name: &str, folder: &Path) -> Space {
        Space { name: name.into(), folder: folder.to_string_lossy().into_owned(), kind: "here".into(), there: folder.is_dir() }
    }

    #[test]
    fn paths_go_to_their_own_space() {
        let d = temp("split");
        let l = [space("Home", &d), space("Gone", &d.join("nope"))];
        assert!(split(Path::new("Notes/a.md"), &l).is_none());
        assert!(split(Path::new("Spaces2/Home/a.md"), &l).is_none());
        assert_eq!(split(Path::new("Spaces/Home/Trips/a.md"), &l).unwrap().unwrap(), (d.clone(), PathBuf::from("Trips/a.md")));
        assert_eq!(split(Path::new("Spaces/Home"), &l).unwrap().unwrap(), (d.clone(), PathBuf::new()));
        for p in ["Spaces", "Spaces/Other/a.md", "Spaces/Gone/a.md", "Spaces/home/a.md"] { assert!(split(Path::new(p), &l).unwrap().is_err(), "{p}"); }
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn the_list_belongs_to_one_notes_folder() {
        let d = temp("list");
        let f = d.to_string_lossy();
        let v = serde_json::json!({ "spaces": [
            { "name": "Home", "folder": f, "kind": "shared", "notes": "/n/a" }, { "name": "Work", "folder": f, "kind": "folder", "notes": "/n/b" },
            { "name": "../x", "folder": f, "kind": "here", "notes": "/n/a" }, { "name": "Rel", "folder": "x/y", "kind": "here", "notes": "/n/a" }, { "name": "Half" } ] });
        assert_eq!(list_in(&v, Path::new("/n/a")).iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Home"]);
        assert!(list_in(&serde_json::json!({}), Path::new("/n/a")).is_empty());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn the_space_folder_itself_is_fixed() {
        for p in ["Spaces", "Spaces/Home", "Spaces/Home/"] { assert!(is_root(p), "{p}"); }
        for p in ["Spaces/Home/a.md", "Notes", "Notes/Spaces"] { assert!(!is_root(p), "{p}"); }
    }

    #[test]
    fn names() {
        for n in ["Home", "Sam and me", "Work 2"] { assert!(good_name(n), "{n}"); }
        for n in ["", " x", "x ", ".x", "x.", "a/b", "a\\b", "..", "c:", "a\nb"] { assert!(!good_name(n), "{n:?}"); }
    }

    #[test]
    fn overlapping_folders_are_spotted() {
        let d = temp("over");
        std::fs::create_dir_all(d.join("a/b")).unwrap();
        std::fs::create_dir_all(d.join("ab")).unwrap();
        assert!(overlaps(&d.join("a"), &d.join("a/b")) && overlaps(&d.join("a/b"), &d.join("a")) && overlaps(&d.join("a"), &d.join("a")));
        assert!(!overlaps(&d.join("a"), &d.join("ab")));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn copies_a_folder_whole_and_never_over_something() {
        let d = temp("copy");
        std::fs::create_dir_all(d.join("a/in")).unwrap();
        std::fs::write(d.join("a/in/x.md"), "hello").unwrap();
        std::fs::write(d.join("a/y.txt"), "there").unwrap();
        copy_tree(&d.join("a"), &d.join("b")).unwrap();
        assert_eq!(std::fs::read_to_string(d.join("b/in/x.md")).unwrap(), "hello");
        assert_eq!(std::fs::metadata(d.join("a/y.txt")).unwrap().modified().unwrap(), std::fs::metadata(d.join("b/y.txt")).unwrap().modified().unwrap());
        assert!(copy_tree(&d.join("a"), &d.join("b")).is_err());
        let _ = std::fs::remove_dir_all(&d);
    }
}
