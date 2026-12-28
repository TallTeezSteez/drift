// Version history: older copies of a page, kept as plain files in `<notes>/.drift/history/<page path>/<YYYYMMDD-HHMMSS>.<ext>`.
// Plain functions with no Tauri types, so `cargo test` can check them; lib.rs wraps them in commands that go through
// resolve() first. Copies are only ever made with create_new (never overwrite). `prune` is the ONE place Drift removes
// files without the Recycle Bin, so it only acts on copy-named regular files under the history folder, never follows a
// shortcut (symlink) and always keeps a page's newest copy.
use serde::Serialize;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Biggest page Drift keeps copies of (bigger saves are skipped).
pub const MAX_BYTES: u64 = 2 * 1024 * 1024;
/// Copies kept per page at most: a new copy past this removes that page's oldest ones right away.
pub const MAX_PER_PAGE: usize = 100;

#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct Version {
    /// File name of the copy, e.g. "20261130-101500.md" (time it was kept, this computer's clock).
    pub name: String,
    /// When the copy was written (ms).
    pub modified: u64,
    pub size: u64,
}

/// `<root>/.drift/history`.
pub fn history_root(root: &Path) -> PathBuf {
    root.join(".drift").join("history")
}

/// `<root>/.drift/updates`: the version before each update Claude made to a page it saved ("save this to Drift"). Written only by the
/// home server's script (public/drift-pickup.sh), which also holds it at 50 a page. Unlike `.drift/history` it is synced, so every
/// computer's Version history can show it. Drift only reads it here, and moves it along with its page.
fn updates_dir(root: &Path, rel: &str) -> Result<PathBuf, String> {
    Ok(root.join(".drift").join("updates").join(clean_rel(rel)?))
}

/// A page path ("Notes/Truck list.md") checked: relative, plain parts only, not inside a dot folder (no history of `.drift`).
fn clean_rel(rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::Normal(s) => out.push(s),
            _ => return Err("That page isn't inside your notes folder.".into()),
        }
    }
    let first = out.components().next().ok_or("No page given.")?;
    if first.as_os_str().to_string_lossy().starts_with('.') {
        return Err("Drift keeps no history of its own files.".into());
    }
    Ok(out)
}

/// The page's own folder of copies (may not exist yet).
pub fn page_dir(root: &Path, rel: &str) -> Result<PathBuf, String> {
    Ok(history_root(root).join(clean_rel(rel)?))
}

/// The extension copies of this page get: the page's own, lower case, letters and digits only ("txt" if none).
fn ext_of(rel: &str) -> String {
    let name = rel.rsplit(['/', '\\']).next().unwrap_or(rel);
    match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() && !e.is_empty() && e.len() <= 12 && e.chars().all(|c| c.is_ascii_alphanumeric()) => e.to_ascii_lowercase(),
        _ => "txt".into(),
    }
}

/// "20261130-101500" (and nothing else).
fn is_stamp(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 15 && b[8] == b'-' && b.iter().enumerate().all(|(i, c)| i == 8 || c.is_ascii_digit())
}

/// A copy's name split into its time and same-second number: "20261130-101500.md" = (stamp, 1), "...-3.md" = (stamp, 3).
pub fn parse_copy_name(name: &str) -> Option<(String, u32)> {
    if name.contains('/') || name.contains('\\') {
        return None;
    }
    let (base, _ext) = name.split_once('.')?;
    let (stamp, n) = if base.len() > 15 && base.as_bytes()[15] == b'-' {
        let n: u32 = base[16..].parse().ok()?;
        (&base[..15], n)
    } else {
        (base, 1)
    };
    if !is_stamp(stamp) || n == 0 {
        return None;
    }
    Some((stamp.to_string(), n))
}

fn mtime(meta: &std::fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// The copies right inside one folder (regular files with a copy name; shortcuts are skipped), newest first.
fn copies_in(dir: &Path) -> Vec<(PathBuf, Version, (String, u32))> {
    let Ok(rd) = std::fs::read_dir(dir) else { return vec![] };
    let mut out: Vec<(PathBuf, Version, (String, u32))> = rd
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let key = parse_copy_name(&name)?;
            let meta = std::fs::symlink_metadata(e.path()).ok()?;
            if !meta.file_type().is_file() {
                return None;
            }
            Some((e.path(), Version { name, modified: mtime(&meta), size: meta.len() }, key))
        })
        .collect();
    out.sort_by(|a, b| b.2.cmp(&a.2));
    out
}

/// True when a folder on the way is a shortcut (symlink): history never goes through one.
fn through_link(root: &Path, dir: &Path) -> bool {
    let Ok(rest) = dir.strip_prefix(root) else { return true };
    let mut at = root.to_path_buf();
    for c in rest.components() {
        at.push(c);
        match std::fs::symlink_metadata(&at) {
            Ok(m) if m.file_type().is_symlink() => return true,
            _ => {}
        }
    }
    false
}

/// Keeps `data` as a new copy of the page. `stamp` = "YYYYMMDD-HHMMSS" (UTC, from the app). Never overwrites:
/// a copy from the same second gets "-2", "-3"... Then the page is held at MAX_PER_PAGE copies (oldest go).
/// Returns the copy's name.
pub fn save(root: &Path, rel: &str, stamp: &str, data: &[u8]) -> Result<String, String> {
    if !is_stamp(stamp) {
        return Err("Bad time for a version.".into());
    }
    if data.len() as u64 > MAX_BYTES {
        return Err("Too big for version history.".into());
    }
    let dir = page_dir(root, rel)?;
    if through_link(root, &dir) {
        return Err("Version history doesn't follow shortcuts.".into());
    }
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let ext = ext_of(rel);
    for n in 1..1000u32 {
        let name = if n == 1 { format!("{stamp}.{ext}") } else { format!("{stamp}-{n}.{ext}") };
        match std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&name)) {
            Ok(mut f) => {
                f.write_all(data).map_err(|e| e.to_string())?;
                drop(f);
                // Never fails the save: the daily prune catches anything left over.
                let _ = trim_page(root, rel, MAX_PER_PAGE, Some(&name));
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Too many versions in one second.".into())
}

/// Rule 1: a page with no copies yet gets one of what is on disk now (before the first save of this run).
/// Returns true when a copy was made.
/// `page` = where the page really is (a space can live in its own folder).
pub fn seed(root: &Path, rel: &str, page: &Path, stamp: &str) -> Result<bool, String> {
    let dir = page_dir(root, rel)?;
    if !copies_in(&dir).is_empty() {
        return Ok(false);
    }
    let Ok(meta) = std::fs::metadata(page) else { return Ok(false) };
    if !meta.is_file() || meta.len() > MAX_BYTES || meta.len() == 0 {
        return Ok(false);
    }
    let data = std::fs::read(page).map_err(|e| e.to_string())?;
    save(root, rel, stamp, &data).map(|_| true)
}

/// A page's copies, newest first: this computer's own, and the versions from before Claude's updates.
pub fn list(root: &Path, rel: &str) -> Result<Vec<Version>, String> {
    let mut all = vec![];
    for dir in [page_dir(root, rel)?, updates_dir(root, rel)?] {
        if !through_link(root, &dir) {
            all.extend(copies_in(&dir));
        }
    }
    all.sort_by(|a, b| b.2.cmp(&a.2));
    all.dedup_by(|a, b| a.1.name == b.1.name); // the same name twice: `read` gives this computer's own
    Ok(all.into_iter().map(|(_, v, _)| v).collect())
}

/// One copy's bytes.
pub fn read(root: &Path, rel: &str, name: &str) -> Result<Vec<u8>, String> {
    if parse_copy_name(name).is_none() {
        return Err("That isn't a version.".into());
    }
    let mut file = page_dir(root, rel)?.join(name);
    if std::fs::symlink_metadata(&file).is_err() {
        file = updates_dir(root, rel)?.join(name);
    }
    if through_link(root, &file) {
        return Err("Version history doesn't follow shortcuts.".into());
    }
    std::fs::read(file).map_err(|e| e.to_string())
}

/// The real history folder (`<root>/.drift/history`, canonical), or None when there is none yet. Refuses when `.drift`
/// or the history folder is a shortcut, isn't a folder, or doesn't land at `<real root>/.drift/history`.
fn checked_history(root: &Path) -> Result<Option<PathBuf>, String> {
    let hist = history_root(root);
    for p in [root.join(".drift"), hist.clone()] {
        match std::fs::symlink_metadata(&p) {
            Ok(m) if m.file_type().is_symlink() || !m.is_dir() => return Err("The history folder isn't a plain folder.".into()),
            Err(_) => return Ok(None),
            _ => {}
        }
    }
    let real_root = root.canonicalize().map_err(|e| e.to_string())?;
    let real_hist = hist.canonicalize().map_err(|e| e.to_string())?;
    if !real_hist.starts_with(&real_root) || real_hist != real_root.join(".drift").join("history") {
        return Err("The history folder isn't inside the notes folder.".into());
    }
    Ok(Some(real_hist))
}

/// Removes the copies right inside one folder that are past `max` or older than `cutoff` (ms), never the newest, only
/// copy-named regular files whose real folder is under `real_hist`. Returns how many went.
fn prune_dir(dir: &Path, real_hist: &Path, cutoff: u64, max: usize, keep: Option<&str>) -> usize {
    let mut removed = 0;
    for (i, (path, v, _)) in copies_in(dir).into_iter().enumerate() {
        if i == 0 || (i < max && v.modified >= cutoff) {
            continue;
        }
        // The copy that was just written always stays, even if the clock went back and its name sorts oldest.
        if keep.is_some() && path.file_name().and_then(|n| n.to_str()) == keep {
            continue;
        }
        // Where it really is: right inside a folder under the history folder.
        let inside = path.parent().and_then(|p| p.canonicalize().ok()).map(|p| p.starts_with(real_hist)).unwrap_or(false);
        if inside && std::fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    removed
}

/// Holds one page at `max` copies (the oldest go; the newest always stays, and so does `keep`, the copy just written).
/// Same safety checks as `prune`.
pub fn trim_page(root: &Path, rel: &str, max: usize, keep: Option<&str>) -> Result<usize, String> {
    let Some(real_hist) = checked_history(root)? else { return Ok(0) };
    let dir = page_dir(root, rel)?;
    if through_link(root, &dir) {
        return Ok(0);
    }
    Ok(prune_dir(&dir, &real_hist, 0, max.max(1), keep))
}

/// Removes copies older than `keep_ms` (by when they were written, compared with `now_ms`) and all but the newest
/// `max_per_page` of each page. The newest copy of a page is never removed. Only copy-named regular files under
/// `<root>/.drift/history` are touched, nothing is followed through a shortcut, and folders left empty are removed.
/// Returns how many copies were removed.
pub fn prune(root: &Path, keep_ms: u64, max_per_page: usize, now_ms: u64) -> Result<usize, String> {
    let Some(real_hist) = checked_history(root)? else { return Ok(0) };
    let cutoff = now_ms.saturating_sub(keep_ms);
    let max = max_per_page.max(1);
    let mut removed = 0;
    fn walk(dir: &Path, real_hist: &Path, cutoff: u64, max: usize, removed: &mut usize, depth: usize) {
        if depth > 40 {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        let subdirs: Vec<PathBuf> = rd
            .flatten()
            .filter(|e| std::fs::symlink_metadata(e.path()).map(|m| m.file_type().is_dir()).unwrap_or(false))
            .map(|e| e.path())
            .collect();
        *removed += prune_dir(dir, real_hist, cutoff, max, None);
        for d in subdirs {
            walk(&d, real_hist, cutoff, max, removed, depth + 1);
            // Only removes a folder that is empty (a page with no copies left).
            let _ = std::fs::remove_dir(&d);
        }
    }
    walk(&history_root(root), &real_hist, cutoff, max, &mut removed, 0);
    Ok(removed)
}

/// A page (or a folder of pages) was renamed or moved: its copies go along. Does nothing when there are none, or when
/// something is already at the new place (then the old copies stay and age out).
pub fn move_page(root: &Path, from: &str, to: &str) -> Result<(), String> {
    let _ = move_copies(root, &updates_dir(root, from)?, &updates_dir(root, to)?); // never holds up the rename
    move_copies(root, &page_dir(root, from)?, &page_dir(root, to)?)
}
fn move_copies(root: &Path, a: &Path, b: &Path) -> Result<(), String> {
    let is_dir = std::fs::symlink_metadata(a).map(|m| m.file_type().is_dir()).unwrap_or(false);
    if !is_dir || b.exists() || through_link(root, a) || through_link(root, b.parent().unwrap_or(b)) {
        return Ok(());
    }
    if let Some(parent) = b.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::rename(a, b).map_err(|e| e.to_string())
}

/// Pages that have copies but are no longer in the notes folder (deleted or moved outside Drift), as page paths.
pub fn gone(root: &Path) -> Vec<String> {
    let hist = history_root(root);
    let mut out = vec![];
    fn walk(dir: &Path, rel: &str, root: &Path, out: &mut Vec<String>, depth: usize) {
        if depth > 40 {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        if !rel.is_empty() && !copies_in(dir).is_empty() && !root.join(rel).exists() {
            out.push(rel.to_string());
        }
        for e in rd.flatten() {
            if !std::fs::symlink_metadata(e.path()).map(|m| m.file_type().is_dir()).unwrap_or(false) {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            let r = if rel.is_empty() { name } else { format!("{rel}/{name}") };
            walk(&e.path(), &r, root, out, depth + 1);
        }
    }
    if std::fs::symlink_metadata(&hist).map(|m| m.file_type().is_dir()).unwrap_or(false) {
        walk(&hist, "", root, &mut out, 0);
    }
    out.sort();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("drift-history-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("Notes")).unwrap();
        d
    }
    const DAY: u64 = 86_400_000;

    #[test]
    fn names() {
        assert_eq!(parse_copy_name("20261130-101500.md"), Some(("20261130-101500".into(), 1)));
        assert_eq!(parse_copy_name("20261130-101500-3.ddoc"), Some(("20261130-101500".into(), 3)));
        assert_eq!(parse_copy_name("20261130-101500.drift-tmp"), Some(("20261130-101500".into(), 1)));
        assert_eq!(parse_copy_name("Truck list.md"), None);
        assert_eq!(parse_copy_name("2026113-101500.md"), None);
        assert_eq!(parse_copy_name("../20261130-101500.md"), None);
        assert_eq!(parse_copy_name("20261130-101500"), None);
        assert_eq!(ext_of("Notes/Truck list.md"), "md");
        assert_eq!(ext_of("Docs/Wiring.drawio.svg"), "svg");
        assert_eq!(ext_of("Files/README"), "txt");
        assert_eq!(ext_of("Notes/.hidden"), "txt");
        assert!(clean_rel("../x.md").is_err());
        assert!(clean_rel("/etc/passwd").is_err());
        assert!(clean_rel(".drift/tags.json").is_err());
        assert!(clean_rel("").is_err());
        assert!(clean_rel("Notes/a.md").is_ok());
    }

    #[test]
    fn save_never_overwrites() {
        let d = temp("save");
        let a = save(&d, "Notes/a.md", "20261130-101500", b"one").unwrap();
        let b = save(&d, "Notes/a.md", "20261130-101500", b"two").unwrap();
        let c = save(&d, "Notes/a.md", "20261130-101500", b"three").unwrap();
        assert_eq!((a.as_str(), b.as_str(), c.as_str()), ("20261130-101500.md", "20261130-101500-2.md", "20261130-101500-3.md"));
        assert_eq!(read(&d, "Notes/a.md", &a).unwrap(), b"one");
        assert_eq!(read(&d, "Notes/a.md", &b).unwrap(), b"two");
        // Newest first: the same-second ones count as newer.
        let names: Vec<String> = list(&d, "Notes/a.md").unwrap().into_iter().map(|v| v.name).collect();
        assert_eq!(names, vec![c.clone(), b.clone(), a.clone()]);
        assert!(save(&d, "Notes/a.md", "nope", b"x").is_err());
        assert!(save(&d, "../a.md", "20261130-101500", b"x").is_err());
        assert!(save(&d, "Notes/big.md", "20261130-101500", &vec![b'x'; (MAX_BYTES + 1) as usize]).is_err());
        assert!(read(&d, "Notes/a.md", "../../../Notes/a.md").is_err());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn a_page_never_holds_more_than_the_cap() {
        let d = temp("cap");
        for i in 0..(MAX_PER_PAGE + 3) {
            save(&d, "Notes/a.md", &format!("20261130-{:02}{:02}00", 8 + i / 60, i % 60), format!("v{i}").as_bytes()).unwrap();
        }
        let l = list(&d, "Notes/a.md").unwrap();
        assert_eq!(l.len(), MAX_PER_PAGE);
        // The newest stays; the three oldest went.
        assert_eq!(read(&d, "Notes/a.md", &l[0].name).unwrap(), format!("v{}", MAX_PER_PAGE + 2).as_bytes());
        assert_eq!(read(&d, "Notes/a.md", &l[MAX_PER_PAGE - 1].name).unwrap(), b"v3");
        // The clock went back: a copy whose name sorts oldest is still kept when it is the one just written.
        let late = save(&d, "Notes/a.md", "20200101-000000", b"just now").unwrap();
        let l = list(&d, "Notes/a.md").unwrap();
        assert!(l.iter().any(|v| v.name == late));
        assert_eq!(read(&d, "Notes/a.md", &late).unwrap(), b"just now");
        // Other pages are untouched.
        save(&d, "Notes/b.md", "20261130-080000", b"b").unwrap();
        assert_eq!(trim_page(&d, "Notes/b.md", 1, None).unwrap(), 0);
        assert_eq!(list(&d, "Notes/b.md").unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn seed_only_once_and_only_existing_files() {
        let d = temp("seed");
        std::fs::write(d.join("Notes/a.md"), "before today").unwrap();
        assert!(seed(&d, "Notes/a.md", &d.join("Notes/a.md"), "20261130-090000").unwrap());
        assert!(!seed(&d, "Notes/a.md", &d.join("Notes/a.md"), "20261130-090001").unwrap()); // has history now
        assert_eq!(list(&d, "Notes/a.md").unwrap().len(), 1);
        assert_eq!(read(&d, "Notes/a.md", "20261130-090000.md").unwrap(), b"before today");
        assert!(!seed(&d, "Notes/new.md", &d.join("Notes/new.md"), "20261130-090000").unwrap()); // nothing on disk yet
        std::fs::write(d.join("Notes/empty.md"), "").unwrap();
        assert!(!seed(&d, "Notes/empty.md", &d.join("Notes/empty.md"), "20261130-090000").unwrap());
        let _ = std::fs::remove_dir_all(&d);
    }

    fn age(p: &Path, ms_ago: u64) {
        let t = std::time::SystemTime::now() - std::time::Duration::from_millis(ms_ago);
        std::fs::File::options().write(true).open(p).unwrap().set_modified(t).unwrap();
    }

    #[test]
    fn prune_by_age_and_count_keeps_newest() {
        let d = temp("prune");
        let dir = page_dir(&d, "Notes/a.md").unwrap();
        // Three old copies (10 days) on a page: the newest of them stays, the other two go.
        for (i, s) in ["20261101-080000", "20261102-080000", "20261103-080000"].iter().enumerate() {
            save(&d, "Notes/a.md", s, format!("v{i}").as_bytes()).unwrap();
            age(&dir.join(format!("{s}.md")), 10 * DAY);
        }
        // A page with only one very old copy keeps it.
        save(&d, "Notes/b.md", "20260101-080000", b"old").unwrap();
        age(&page_dir(&d, "Notes/b.md").unwrap().join("20260101-080000.md"), 300 * DAY);
        // A page with 5 fresh copies and a limit of 3: the 2 oldest go.
        for s in ["20261130-080000", "20261130-080100", "20261130-080200", "20261130-080300", "20261130-080400"] {
            save(&d, "Notes/c.md", s, b"x").unwrap();
        }
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        let n = prune(&d, 7 * DAY, 3, now).unwrap();
        assert_eq!(n, 4);
        assert_eq!(list(&d, "Notes/a.md").unwrap().iter().map(|v| v.name.as_str()).collect::<Vec<_>>(), vec!["20261103-080000.md"]);
        assert_eq!(list(&d, "Notes/b.md").unwrap().len(), 1);
        assert_eq!(list(&d, "Notes/c.md").unwrap().iter().map(|v| v.name.as_str()).collect::<Vec<_>>(), vec!["20261130-080400.md", "20261130-080300.md", "20261130-080200.md"]);
        // Running again changes nothing.
        assert_eq!(prune(&d, 7 * DAY, 3, now).unwrap(), 0);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn prune_touches_nothing_outside_history() {
        let d = temp("outside");
        // Copy-named files in the notes folder itself and in .drift: never history, never touched.
        std::fs::write(d.join("Notes/20260101-080000.md"), "a real page with a date name").unwrap();
        std::fs::create_dir_all(d.join(".drift")).unwrap();
        std::fs::write(d.join(".drift/20260101-080000.json"), "{}").unwrap();
        age(&d.join("Notes/20260101-080000.md"), 300 * DAY);
        age(&d.join(".drift/20260101-080000.json"), 300 * DAY);
        // Inside history: a file that isn't a copy name is never removed either.
        save(&d, "Notes/a.md", "20260101-080000", b"x").unwrap();
        save(&d, "Notes/a.md", "20260102-080000", b"y").unwrap();
        let dir = page_dir(&d, "Notes/a.md").unwrap();
        std::fs::write(dir.join("notes to self.txt"), "keep").unwrap();
        age(&dir.join("20260101-080000.md"), 300 * DAY);
        age(&dir.join("20260102-080000.md"), 300 * DAY);
        age(&dir.join("notes to self.txt"), 300 * DAY);
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        assert_eq!(prune(&d, DAY, 100, now).unwrap(), 1);
        assert!(d.join("Notes/20260101-080000.md").exists());
        assert!(d.join(".drift/20260101-080000.json").exists());
        assert!(dir.join("notes to self.txt").exists());
        assert!(dir.join("20260102-080000.md").exists()); // newest kept
        assert!(!dir.join("20260101-080000.md").exists());
        // No history folder at all: nothing to do.
        let e = temp("nohist");
        assert_eq!(prune(&e, DAY, 100, now).unwrap(), 0);
        let _ = std::fs::remove_dir_all(&d);
        let _ = std::fs::remove_dir_all(&e);
    }

    #[cfg(unix)]
    #[test]
    fn prune_never_follows_shortcuts() {
        let base = temp("links");
        let d = base.join("notes");
        let outside = base.join("outside");
        std::fs::create_dir_all(d.join("Notes")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("20260101-080000.md"), "not Drift's").unwrap();
        std::fs::write(outside.join("20260102-080000.md"), "not Drift's either").unwrap();
        age(&outside.join("20260101-080000.md"), 300 * DAY);
        age(&outside.join("20260102-080000.md"), 300 * DAY);
        // A shortcut inside the history folder pointing outside: skipped.
        save(&d, "Notes/a.md", "20261130-080000", b"x").unwrap();
        std::os::unix::fs::symlink(&outside, history_root(&d).join("Notes").join("link.md")).unwrap();
        let now = std::time::SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        prune(&d, DAY, 1, now).unwrap();
        assert!(outside.join("20260101-080000.md").exists() && outside.join("20260102-080000.md").exists());
        assert!(save(&d, "Notes/link.md/x.md", "20261130-080000", b"x").is_err());
        assert!(list(&d, "Notes/link.md").unwrap().is_empty());
        // The whole history folder being a shortcut: refused.
        let e = base.join("notes2");
        std::fs::create_dir_all(e.join(".drift")).unwrap();
        std::os::unix::fs::symlink(&outside, history_root(&e)).unwrap();
        assert!(prune(&e, DAY, 1, now).is_err());
        assert!(outside.join("20260101-080000.md").exists());
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn move_and_gone() {
        let d = temp("move");
        std::fs::write(d.join("Notes/a.md"), "x").unwrap();
        save(&d, "Notes/a.md", "20261130-080000", b"x").unwrap();
        save(&d, "Notes/gone.md", "20261130-080000", b"bye").unwrap();
        assert_eq!(gone(&d), vec!["Notes/gone.md".to_string()]);
        // Page renamed: its copies follow.
        std::fs::rename(d.join("Notes/a.md"), d.join("Notes/b.md")).unwrap();
        move_page(&d, "Notes/a.md", "Notes/b.md").unwrap();
        assert_eq!(list(&d, "Notes/b.md").unwrap().len(), 1);
        assert!(list(&d, "Notes/a.md").unwrap().is_empty());
        // Folder moved: everything under it follows.
        std::fs::create_dir_all(d.join("Notes/Jobs")).unwrap();
        std::fs::write(d.join("Notes/Jobs/c.md"), "c").unwrap();
        save(&d, "Notes/Jobs/c.md", "20261130-080000", b"c").unwrap();
        std::fs::rename(d.join("Notes/Jobs"), d.join("Notes/Work")).unwrap();
        move_page(&d, "Notes/Jobs", "Notes/Work").unwrap();
        assert_eq!(list(&d, "Notes/Work/c.md").unwrap().len(), 1);
        // Nothing to move / something already there: no error, nothing changes.
        move_page(&d, "Notes/none.md", "Notes/other.md").unwrap();
        save(&d, "Notes/x.md", "20261130-080000", b"1").unwrap();
        save(&d, "Notes/y.md", "20261130-080000", b"2").unwrap();
        move_page(&d, "Notes/x.md", "Notes/y.md").unwrap();
        assert_eq!(read(&d, "Notes/y.md", "20261130-080000.md").unwrap(), b"2");
        assert_eq!(read(&d, "Notes/x.md", "20261130-080000.md").unwrap(), b"1");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn updates_from_claude_show_with_the_rest() {
        let d = temp("updates");
        let up = d.join(".drift/updates/Notes/Deer.md");
        std::fs::create_dir_all(&up).unwrap();
        std::fs::write(up.join("20261228-120000.md"), "before the update").unwrap();
        std::fs::write(up.join("notes.txt"), "not a copy").unwrap();
        save(&d, "Notes/Deer.md", "20261228-110000", b"older").unwrap();
        save(&d, "Notes/Deer.md", "20261228-130000", b"newer").unwrap();
        let names: Vec<String> = list(&d, "Notes/Deer.md").unwrap().into_iter().map(|v| v.name).collect();
        assert_eq!(names, ["20261228-130000.md", "20261228-120000.md", "20261228-110000.md"]);
        assert_eq!(read(&d, "Notes/Deer.md", "20261228-120000.md").unwrap(), b"before the update");
        assert_eq!(read(&d, "Notes/Deer.md", "20261228-110000.md").unwrap(), b"older");
        assert!(read(&d, "Notes/Deer.md", "../x.md").is_err());
        move_page(&d, "Notes/Deer.md", "Notes/Elk.md").unwrap();
        assert_eq!(list(&d, "Notes/Elk.md").unwrap().len(), 3);
        assert!(list(&d, "Notes/Deer.md").unwrap().is_empty());
        prune(&d, 0, 1, u64::MAX).unwrap(); // Drift's housekeeping leaves them to the server
        assert!(d.join(".drift/updates/Notes/Elk.md/20261228-120000.md").exists());
        let _ = std::fs::remove_dir_all(&d);
    }
}
