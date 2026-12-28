// Sync safety (Syncthing / OneDrive): the plain parts with no Tauri types, so `cargo test` can check them.
// lib.rs wraps them in commands that go through resolve() first.
use serde::Serialize;
use std::io::Write;
use std::path::Path;
use std::time::UNIX_EPOCH;

/// The first line of Drift's block in `.stignore`. Any version counts as "Drift's lines are there".
pub const IGNORE_MARKER: &str = "// drift-ignore";

/// Files that should stay on each device: Drift's half-written saves, Word / LibreOffice lock files, OS junk,
/// the iPhone / iPad bin and version history. The rest of `.drift/` (tags, notebooks, modes, fonts, progress) syncs on purpose.
pub const IGNORE_BLOCK: &str = "// drift-ignore v2: added by Drift. Files that should stay on each device.\n\
(?d)*.drift-tmp\n\
(?d)~$*\n\
(?d).~lock.*#\n\
(?d).DS_Store\n\
(?d)Thumbs.db\n\
(?d)desktop.ini\n\
(?d)/.drift/trash\n\
(?d)/.drift/history\n";

/// Lines added to Drift's block after v1. A `.stignore` that has Drift's marker but lacks one gets it appended
/// (only appended, at the startup check), so older files catch up without the owner clicking anything.
pub const LATER_LINES: &[&str] = &["(?d)/.drift/history"];

/// What is on disk right now: modified time (ms) and size. Two stamps that differ in either = the file changed.
#[derive(Serialize, serde::Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct Stamp {
    pub modified: u64,
    pub size: u64,
}

/// The stamp of a file, or None when it isn't there (or is a folder).
pub fn stamp(p: &Path) -> Option<Stamp> {
    let meta = std::fs::metadata(p).ok()?;
    if meta.is_dir() {
        return None;
    }
    let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
    Some(Stamp { modified, size: meta.len() })
}

/// Saves by writing a temp file and swapping it in, so a crash mid-save never leaves half a note. Returns the stamp of
/// what was written, taken from the temp file after it is written and closed, before the swap (a rename keeps the time
/// and size), so nothing another device writes afterwards can be mistaken for this save.
pub fn write_atomic_stamped(target: &Path, data: &[u8]) -> Result<Option<Stamp>, String> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = target.with_extension(format!("{}.drift-tmp", target.extension().and_then(|e| e.to_str()).unwrap_or("")));
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    let st = stamp(&tmp);
    std::fs::rename(&tmp, target).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
    Ok(st)
}

/// The text a "write only if unchanged" call gives back when the file changed (or appeared) since it was read: nothing was
/// written. Links panel's Link it and Merge / Split pages (src/ui/LinksPanel.tsx, src/ui/Composer.tsx).
pub const CHANGED: &str = "changed";

/// One guarded write at a time, so two of Drift's own guarded writes can never pass each other's check.
static GUARD: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// The file is still exactly what the caller read: the same stamp, or (`None`) nothing at all there, not even a folder.
fn still(target: &Path, expect: Option<&Stamp>) -> bool {
    match expect {
        Some(e) => stamp(target).as_ref() == Some(e),
        None => std::fs::symlink_metadata(target).is_err(),
    }
}

/// A new file on a drive without hard links: `create_new` (never replaces anything), written and synced. If the write or
/// the sync fails, the file it just made is removed again, so no empty or half page is left behind.
fn create_only(target: &Path, data: &[u8]) -> Result<Option<Stamp>, String> {
    let mut f = match std::fs::OpenOptions::new().write(true).create_new(true).open(target) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => return Err(CHANGED.into()),
        Err(e) => return Err(e.to_string()),
    };
    if let Err(e) = f.write_all(data).and_then(|_| f.sync_all()) {
        drop(f);
        let _ = std::fs::remove_file(target);
        return Err(e.to_string());
    }
    drop(f);
    Ok(stamp(target))
}

/// Like `write_atomic_stamped`, but only if the file is still exactly what the caller read (`expect`), or, with `None`, only
/// if nothing is there yet (a new page). The new text goes to a temp file of its own (never the normal save's temp name) and
/// is synced first; the target's stamp is compared again right before the swap. A new file is hard-linked into place, which
/// never replaces anything (drives without hard links: `create_new`). Refused = the temp file is removed, nothing changes,
/// and the error is `CHANGED`. What is left: a write by another program between that last look and the rename
/// (microseconds; no file lock is taken, so Syncthing or Obsidian aren't blocked).
pub fn write_if_stamped(target: &Path, data: &[u8], expect: Option<&Stamp>) -> Result<Option<Stamp>, String> {
    let _one = GUARD.lock().unwrap_or_else(|e| e.into_inner());
    if !still(target, expect) {
        return Err(CHANGED.into());
    }
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = target.with_extension(format!("{}.guard.drift-tmp", target.extension().and_then(|e| e.to_str()).unwrap_or("")));
    let drop_tmp = |e: String| {
        let _ = std::fs::remove_file(&tmp);
        e
    };
    {
        let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(&tmp).map_err(|e| drop_tmp(e.to_string()))?;
        f.write_all(data).map_err(|e| drop_tmp(e.to_string()))?;
        f.sync_all().map_err(|e| drop_tmp(e.to_string()))?;
    }
    let st = stamp(&tmp);
    if expect.is_none() {
        let linked = std::fs::hard_link(&tmp, target);
        let _ = std::fs::remove_file(&tmp);
        return match linked {
            Ok(()) => Ok(st),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Err(CHANGED.into()),
            Err(_) => create_only(target, data),
        };
    }
    if !still(target, expect) {
        return Err(drop_tmp(CHANGED.into()));
    }
    std::fs::rename(&tmp, target).map_err(|e| drop_tmp(e.to_string()))?;
    Ok(st)
}

/// Reads a file together with its stamp: stamp, read, stamp again, and try again (a few times) if the file changed
/// while it was being read. If it never settles, the stamp from before the last read is returned: at worst the page
/// reloads once more, never the other way round (new stamp on old text would hide another device's edit).
pub fn read_stamped(p: &Path) -> Result<(Vec<u8>, Option<Stamp>), String> {
    let mut last = None;
    for _ in 0..5 {
        let before = stamp(p);
        let bytes = std::fs::read(p).map_err(|e| e.to_string())?;
        let after = stamp(p);
        if before.is_some() && before == after {
            return Ok((bytes, before));
        }
        last = Some((bytes, before));
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    Ok(last.unwrap_or_default())
}

/// A copy Syncthing, OneDrive, Dropbox or Drift made because a file changed in two places.
pub fn is_conflict_name(name: &str) -> bool {
    name.contains(".sync-conflict-") || name.contains("-conflict") || name.contains("(conflicted copy)")
}

/// Names the notes list never shows: Drift's own half-written saves and Syncthing's temp files on Windows.
/// They are only hidden, never deleted.
pub fn hidden_temp(name: &str) -> bool {
    name.ends_with(".drift-tmp") || name.starts_with("~syncthing~")
}

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct IgnoreStatus {
    /// "ready" (Drift's lines are in), "needs-lines" (the owner's own file without them) or "missing" (couldn't make it).
    pub ignore: &'static str,
    /// True when this call made or added to the file.
    pub made: bool,
}

/// Makes sure `<root>/.stignore` has Drift's lines. A missing file is made with them. A file without them is only
/// added to (at the end, the user's lines untouched) when `add` is true. Nothing is ever removed or rewritten.
pub fn prepare_ignore(root: &Path, add: bool) -> Result<IgnoreStatus, String> {
    let file = root.join(".stignore");
    match std::fs::read(&file) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            // create_new: if something appeared in the meantime, it is left alone.
            match std::fs::OpenOptions::new().write(true).create_new(true).open(&file) {
                Ok(mut f) => {
                    f.write_all(IGNORE_BLOCK.as_bytes()).map_err(|e| e.to_string())?;
                    Ok(IgnoreStatus { ignore: "ready", made: true })
                }
                Err(_) => Ok(IgnoreStatus { ignore: "missing", made: false }),
            }
        }
        Err(e) => Err(e.to_string()),
        Ok(bytes) => {
            let text = String::from_utf8_lossy(&bytes);
            if text.lines().any(|l| l.trim_start().starts_with(IGNORE_MARKER)) {
                // Drift's block is there: add any line that came later, at the end, nothing else touched.
                let missing: Vec<&str> = LATER_LINES.iter().copied().filter(|n| !text.lines().any(|l| l.trim() == *n)).collect();
                if missing.is_empty() {
                    return Ok(IgnoreStatus { ignore: "ready", made: false });
                }
                let mut f = std::fs::OpenOptions::new().append(true).open(&file).map_err(|e| e.to_string())?;
                let lead = if bytes.ends_with(b"\n") { "" } else { "\n" };
                f.write_all(format!("{lead}{}\n", missing.join("\n")).as_bytes()).map_err(|e| e.to_string())?;
                return Ok(IgnoreStatus { ignore: "ready", made: true });
            }
            if !add {
                return Ok(IgnoreStatus { ignore: "needs-lines", made: false });
            }
            let mut f = std::fs::OpenOptions::new().append(true).open(&file).map_err(|e| e.to_string())?;
            let lead = if bytes.is_empty() || bytes.ends_with(b"\n") { "" } else { "\n" };
            f.write_all(format!("{lead}{IGNORE_BLOCK}").as_bytes()).map_err(|e| e.to_string())?;
            Ok(IgnoreStatus { ignore: "ready", made: true })
        }
    }
}

/// Copies a file to a name that must not exist yet (never overwrites anything).
pub fn copy_new(from: &Path, to: &Path) -> Result<(), String> {
    let bytes = std::fs::read(from).map_err(|e| e.to_string())?;
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(to)
        .map_err(|e| if e.kind() == std::io::ErrorKind::AlreadyExists { "Something with that name is already there.".to_string() } else { e.to_string() })?;
    f.write_all(&bytes).map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())
}

/// Conflict copies sitting right inside `.drift/` (settings files), as paths relative to the notes folder.
pub fn hidden_conflicts(root: &Path) -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(root.join(".drift")) else { return vec![] };
    let mut out: Vec<String> = rd
        .flatten()
        .filter(|e| e.path().is_file())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| is_conflict_name(n))
        .map(|n| format!(".drift/{n}"))
        .collect();
    out.sort();
    out
}

/// The newest modified time (ms) among the settings files that only load at startup (0 when none are there).
pub fn stores_time(root: &Path) -> u64 {
    ["tags.json", "notebooks.json", "modes.json", "collections.json"].iter().filter_map(|n| stamp(&root.join(".drift").join(n))).map(|s| s.modified).max().unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("drift-syncsafe-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn write_if_unchanged_only() {
        let d = temp("writeif");
        let f = d.join("C.md");
        std::fs::write(&f, "The boiler.").unwrap();
        let read = stamp(&f).unwrap();
        // Unchanged since the read: written, and the stamp given back is the new file's.
        let st = write_if_stamped(&f, b"The [[Boiler|boiler]].", Some(&read)).unwrap();
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "The [[Boiler|boiler]].");
        assert_eq!(st, stamp(&f));
        // Changed by someone else since that read (other size): refused, their text stays, no temp file left.
        std::fs::write(&f, "Changed on the phone, the boiler.").unwrap();
        assert_eq!(write_if_stamped(&f, b"old view", st.as_ref()), Err(CHANGED.to_string()));
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "Changed on the phone, the boiler.");
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "no temp file left behind");
        // Same size, other time: refused too.
        let now = stamp(&f).unwrap();
        let older = Stamp { modified: now.modified.saturating_sub(5000), size: now.size };
        assert_eq!(write_if_stamped(&f, b"x", Some(&older)), Err(CHANGED.to_string()));
        // Gone: refused, nothing made.
        let g = d.join("Gone.md");
        assert_eq!(write_if_stamped(&g, b"x", Some(&now)), Err(CHANGED.to_string()));
        assert!(!g.exists());
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "no temp file left behind");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn create_only_never_replaces() {
        // The no-hard-link path on its own (it can't be forced through write_if_stamped on a drive that has hard links).
        let d = temp("createonly");
        let p = d.join("N.md");
        let st = create_only(&p, b"new page").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "new page");
        assert_eq!(st, stamp(&p));
        assert_eq!(create_only(&p, b"again"), Err(CHANGED.to_string()));
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "new page");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn write_if_new_never_replaces() {
        // `None` = a new page (Move to a new page): made when nothing is there, refused over a file or a folder.
        let d = temp("writenew");
        let p = d.join("B.md");
        let st = write_if_stamped(&p, b"first", None).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "first");
        assert_eq!(st, stamp(&p));
        assert_eq!(write_if_stamped(&p, b"second", None), Err(CHANGED.to_string()));
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "first");
        std::fs::create_dir_all(d.join("Folder.md")).unwrap();
        assert_eq!(write_if_stamped(&d.join("Folder.md"), b"x", None), Err(CHANGED.to_string()));
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 2, "no temp file left behind");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn ignore_file_missing_is_made() {
        let d = temp("missing");
        let st = prepare_ignore(&d, false).unwrap();
        assert_eq!(st, IgnoreStatus { ignore: "ready", made: true });
        let text = std::fs::read_to_string(d.join(".stignore")).unwrap();
        assert_eq!(text, IGNORE_BLOCK);
        assert!(!text.contains('\r'));
        assert!(text.contains("(?d)*.drift-tmp") && text.lines().any(|l| l == "(?d)/.drift/trash") && text.lines().any(|l| l == "(?d)/.drift/history"));
        assert!(!text.lines().any(|l| l.trim() == ".drift" || l.trim() == ".drift/"));
        // A second call leaves it alone.
        assert_eq!(prepare_ignore(&d, true).unwrap(), IgnoreStatus { ignore: "ready", made: false });
        assert_eq!(std::fs::read_to_string(d.join(".stignore")).unwrap(), IGNORE_BLOCK);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn ignore_file_with_marker_is_untouched() {
        let d = temp("marker");
        let mine = "// my own\n*.bak\n// drift-ignore v1: added by Drift.\n(?d)*.drift-tmp\n(?d)/.drift/history\n";
        std::fs::write(d.join(".stignore"), mine).unwrap();
        assert_eq!(prepare_ignore(&d, true).unwrap(), IgnoreStatus { ignore: "ready", made: false });
        assert_eq!(prepare_ignore(&d, false).unwrap(), IgnoreStatus { ignore: "ready", made: false });
        assert_eq!(std::fs::read_to_string(d.join(".stignore")).unwrap(), mine);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn ignore_file_with_marker_gets_later_lines_appended_once() {
        let d = temp("later");
        // A v1 block (made before version history) plus the owner's own line after it, no line break at the end.
        let mine = "// drift-ignore v1: added by Drift.\n(?d)*.drift-tmp\n(?d)/.drift/trash\n// mine\nPrivate";
        std::fs::write(d.join(".stignore"), mine).unwrap();
        // Even without `add` (the startup check): Drift's own block catches up.
        assert_eq!(prepare_ignore(&d, false).unwrap(), IgnoreStatus { ignore: "ready", made: true });
        let text = std::fs::read_to_string(d.join(".stignore")).unwrap();
        assert_eq!(text, format!("{mine}\n(?d)/.drift/history\n"));
        assert!(text.starts_with(mine));
        // Only once.
        assert_eq!(prepare_ignore(&d, false).unwrap(), IgnoreStatus { ignore: "ready", made: false });
        assert_eq!(std::fs::read_to_string(d.join(".stignore")).unwrap(), text);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn ignore_file_without_marker_only_changes_when_asked() {
        let d = temp("nomarker");
        let mine = "// my own lines\n*.bak\nPrivate";
        std::fs::write(d.join(".stignore"), mine).unwrap();
        assert_eq!(prepare_ignore(&d, false).unwrap(), IgnoreStatus { ignore: "needs-lines", made: false });
        assert_eq!(std::fs::read_to_string(d.join(".stignore")).unwrap(), mine);
        assert_eq!(prepare_ignore(&d, true).unwrap(), IgnoreStatus { ignore: "ready", made: true });
        let text = std::fs::read_to_string(d.join(".stignore")).unwrap();
        assert!(text.starts_with(mine));
        assert_eq!(text, format!("{mine}\n{IGNORE_BLOCK}"));
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn stamp_of_missing_file_is_none() {
        let d = temp("stamp");
        assert_eq!(stamp(&d.join("nope.md")), None);
        assert_eq!(stamp(&d), None); // a folder has no stamp
        std::fs::write(d.join("a.md"), "hello").unwrap();
        let s = stamp(&d.join("a.md")).unwrap();
        assert_eq!(s.size, 5);
        assert!(s.modified > 0);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn copy_never_overwrites() {
        let d = temp("copy");
        std::fs::write(d.join("a.md"), "mine").unwrap();
        std::fs::write(d.join("b.md"), "theirs").unwrap();
        assert!(copy_new(&d.join("a.md"), &d.join("b.md")).is_err());
        assert_eq!(std::fs::read_to_string(d.join("b.md")).unwrap(), "theirs");
        copy_new(&d.join("a.md"), &d.join("c.md")).unwrap();
        assert_eq!(std::fs::read_to_string(d.join("c.md")).unwrap(), "mine");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn write_returns_the_final_files_stamp() {
        let d = temp("write");
        let f = d.join("Notes").join("a.md");
        let st = write_atomic_stamped(&f, b"hello there").unwrap().unwrap();
        assert_eq!(Some(st), stamp(&f));
        assert_eq!(st.size, 11);
        assert!(!d.join("Notes").join("a.md.drift-tmp").exists());
        // Writing again over it: the new stamp is the final file's again.
        std::thread::sleep(std::time::Duration::from_millis(15));
        let st2 = write_atomic_stamped(&f, b"hi").unwrap().unwrap();
        assert_eq!(Some(st2), stamp(&f));
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "hi");
        let (bytes, rs) = read_stamped(&f).unwrap();
        assert_eq!(bytes, b"hi");
        assert_eq!(rs, Some(st2));
        assert!(read_stamped(&d.join("nope.md")).is_err());
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn names() {
        assert!(is_conflict_name("Note.sync-conflict-20261130-101500-DRIFT.md"));
        assert!(is_conflict_name("tags.sync-conflict-20261130-101500-ABCDEFG.json"));
        assert!(is_conflict_name("Note (conflicted copy).md"));
        assert!(!is_conflict_name("Note.md"));
        assert!(hidden_temp("Note.md.drift-tmp") && hidden_temp("~syncthing~Note.md.tmp"));
        assert!(!hidden_temp("Note.md"));
    }

    #[test]
    fn hidden_and_stores() {
        let d = temp("hidden");
        std::fs::create_dir_all(d.join(".drift")).unwrap();
        assert_eq!(stores_time(&d), 0);
        std::fs::write(d.join(".drift").join("tags.json"), "{}").unwrap();
        std::fs::write(d.join(".drift").join("tags.sync-conflict-20261130-101500-ABC.json"), "{}").unwrap();
        assert!(stores_time(&d) > 0);
        assert_eq!(hidden_conflicts(&d), vec![".drift/tags.sync-conflict-20261130-101500-ABC.json".to_string()]);
        let _ = std::fs::remove_dir_all(&d);
    }
}
