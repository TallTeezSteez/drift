//! The Trash page: what Drift's own folders have in the computer's Recycle Bin, and putting one back where it was.
//! Only things that lived in the notes folder or in a workspace's folder are listed or touched; nothing is ever deleted for good here.
//! A Mac gives apps no way to read its Trash, so there the page only says where to look.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Debug, PartialEq)]
pub struct Gone {
    pub id: String,
    /// Where it was, the way Drift names paths (`Notes/Field/Page.md`, `Spaces/House/Roof.md`).
    pub path: String,
    /// Seconds since 1970.
    pub deleted: i64,
}

/// Windows doesn't care about upper and lower case, and some calls put `\\?\` in front.
#[allow(dead_code)]
fn plain(p: &Path) -> String {
    let s = p.to_string_lossy().replace('\\', "/");
    let s = s.strip_prefix("//?/").unwrap_or(&s).trim_end_matches('/').to_string();
    if cfg!(windows) { s.to_lowercase() } else { s }
}

/// `full` the way Drift names it, when it was inside one of `roots` (name in front, folder on disk). Hidden parts are left out.
#[allow(dead_code)]
pub fn inside(full: &Path, roots: &[(String, PathBuf)]) -> Option<String> {
    let whole = full.to_string_lossy().replace('\\', "/");
    let whole = whole.strip_prefix("//?/").unwrap_or(&whole).to_string();
    let low = plain(full);
    for (front, root) in roots {
        let r = plain(root);
        if r.is_empty() || !low.starts_with(&format!("{r}/")) { continue; }
        // The same letters in the same places, so the original spelling can be cut at the same spot.
        let rest: String = whole.chars().skip(r.chars().count() + 1).collect();
        if rest.split('/').any(|x| x.is_empty() || x.starts_with('.')) { return None; }
        return Some(format!("{front}{rest}"));
    }
    None
}

#[cfg(all(desktop, not(target_os = "macos")))]
fn roots() -> Result<Vec<(String, PathBuf)>, String> {
    // Workspace folders first: one could sit inside the notes folder's parent, and the longer match should win.
    let mut v: Vec<(String, PathBuf)> = crate::spaces::list().into_iter().filter(|s| s.there).map(|s| (format!("{}/{}/", crate::spaces::ROOT, s.name), PathBuf::from(s.folder))).collect();
    let notes = crate::notes_root_path()?;
    if let Ok(real) = notes.canonicalize() { v.push((String::new(), real)); }
    v.push((String::new(), notes));
    Ok(v)
}

#[cfg(all(desktop, not(target_os = "macos")))]
#[tauri::command(async)]
pub fn bin_list() -> Result<Vec<Gone>, String> {
    let roots = roots()?;
    let mut out: Vec<Gone> = trash::os_limited::list().map_err(|e| e.to_string())?.into_iter()
        .filter_map(|i| Some(Gone { path: inside(&i.original_path(), &roots)?, id: i.id.to_string_lossy().to_string(), deleted: i.time_deleted })).collect();
    out.sort_by(|a, b| b.deleted.cmp(&a.deleted));
    out.truncate(500);
    Ok(out)
}

/// Puts one back where it was. Never over something that is there now.
#[cfg(all(desktop, not(target_os = "macos")))]
#[tauri::command(async)]
pub fn bin_restore(id: String) -> Result<String, String> {
    let roots = roots()?;
    let item = trash::os_limited::list().map_err(|e| e.to_string())?.into_iter().find(|i| i.id.to_string_lossy() == id).ok_or("It isn't in the Recycle Bin any more.")?;
    let full = item.original_path();
    let path = inside(&full, &roots).ok_or("That didn't come from your Drift folders.")?;
    // The same check as every other file command: it has to land inside the notes folder or that workspace's folder.
    let to = crate::resolve(&path)?;
    if to.exists() { return Err("Something with that name is there now. Rename it first, then put this one back.".into()); }
    std::fs::create_dir_all(&item.original_parent).map_err(|e| e.to_string())?;
    trash::os_limited::restore_all([item]).map_err(|e| e.to_string())?;
    if !to.exists() { return Err("It didn't come back. Look in the Recycle Bin.".into()); }
    Ok(path)
}

#[cfg(any(mobile, target_os = "macos"))]
#[tauri::command(async)]
pub fn bin_list() -> Result<Vec<Gone>, String> { Err("mac".into()) }
#[cfg(any(mobile, target_os = "macos"))]
#[tauri::command(async)]
pub fn bin_restore(id: String) -> Result<String, String> { let _ = id; Err("mac".into()) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_drifts_own_folders() {
        let roots = vec![("Spaces/House/".to_string(), PathBuf::from("/home/w/Drift workspaces/House")), (String::new(), PathBuf::from("/home/w/Documents/Drift"))];
        let at = |p: &str| inside(Path::new(p), &roots);
        assert_eq!(at("/home/w/Documents/Drift/Notes/Field/Page.md").as_deref(), Some("Notes/Field/Page.md"));
        assert_eq!(at("/home/w/Drift workspaces/House/Roof.md").as_deref(), Some("Spaces/House/Roof.md"));
        assert_eq!(at("/home/w/Documents/Drift Old/Notes/Page.md"), None);
        assert_eq!(at("/home/w/Pictures/cat.png"), None);
        assert_eq!(at("/home/w/Documents/Drift/.drift/history/x.md"), None);
        assert_eq!(at("/home/w/Documents/Drift"), None);
    }

    /// Uses this computer's real Trash, so it only runs when asked for: cargo test --lib bin::tests::there_and_back -- --ignored
    #[cfg(target_os = "linux")]
    #[test]
    #[ignore]
    fn there_and_back() {
        let d = std::env::temp_dir().join(format!("drift-bin-{}", std::process::id()));
        std::fs::create_dir_all(d.join("Notes/Field")).unwrap();
        std::env::set_var("DRIFT_NOTES", &d);
        let f = d.join("Notes/Field/Page.md");
        std::fs::write(&f, "hello").unwrap();
        trash::delete(&f).unwrap();
        std::fs::remove_dir(d.join("Notes/Field")).unwrap();
        let one = bin_list().unwrap().into_iter().find(|g| g.path == "Notes/Field/Page.md").expect("listed");
        std::fs::create_dir_all(d.join("Notes/Field")).unwrap();
        std::fs::write(&f, "newer").unwrap();
        assert!(bin_restore(one.id.clone()).is_err(), "never over something that is there");
        std::fs::remove_dir_all(d.join("Notes/Field")).unwrap();
        assert_eq!(bin_restore(one.id.clone()).unwrap(), "Notes/Field/Page.md");
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "hello");
        assert!(bin_restore(one.id).is_err());
        let _ = std::fs::remove_dir_all(&d);
    }
}
