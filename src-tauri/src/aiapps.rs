//! Settings > Connections > AI apps: sets up Claude (desktop app), Claude Code and Codex on this computer so they can
//! use the Drift connector on the notes folder. Computer only. Changes things only when the owner clicks Connect / Disconnect;
//! opening the AI apps list only reads (and brings Drift's own copy of the connector up to date after a Drift update).
//! The connector is always the file Drift ships (read from the app's own built files), never anything the page sends.
//!
//! What it touches outside the notes folder (CLAUDE.md, rule 4, ninth exception):
//! - Drift's own folder: `<app local data>/connector/drift-connector.mjs` (the connector) and `Drift.mcpb` (Claude's install file).
//! - Codex: one marked block in its `config.toml`, after a dated copy of the old file is kept next to it.
//! - Claude Code: its own `claude mcp add / remove / get` commands (user scope, name "drift").
//! - Claude desktop app: opens `Drift.mcpb`; Claude shows its own install box. Drift never edits Claude's files.

use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Manager;

const NAME: &str = "drift";
const EXT_NAME: &str = "drift-notes";
const START: &str = "# >>> Drift: added by Drift (Settings > Connections > AI apps). Disconnect there removes it.";
const END: &str = "# <<< Drift";

#[derive(Serialize)]
pub struct AppState {
    installed: bool,
    connected: bool,
}

#[derive(Serialize)]
pub struct AiStatus {
    node: bool,
    claude_desktop: AppState,
    claude_code: AppState,
    codex: AppState,
}

fn script_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("connector"))
}

/// The connector Drift ships: `dist/connector/drift-connector.mjs`, built into the app. In `npm run app` (dev) it is read
/// from the dist folder next to src-tauri (run `npm run build` once first).
fn shipped(app: &tauri::AppHandle) -> Result<String, String> {
    let missing = || "Drift's connector file is missing from this copy of Drift.".to_string();
    let text = match app.asset_resolver().get("connector/drift-connector.mjs".into()) {
        Some(a) => String::from_utf8(a.bytes).map_err(|_| missing())?,
        None => {
            #[cfg(debug_assertions)]
            { std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../dist/connector/drift-connector.mjs")).map_err(|_| missing())? }
            #[cfg(not(debug_assertions))]
            { return Err(missing()) }
        }
    };
    check_script(&text)?;
    Ok(text)
}

/// A sanity check on the shipped file (a module that starts with the bundle's banner).
fn check_script(text: &str) -> Result<(), String> {
    if text.len() < 10_000 || text.len() > 20_000_000 || !text.starts_with("import { createRequire as __cr }") {
        return Err("Drift's connector file is missing from this copy of Drift.".into());
    }
    Ok(())
}

/// Writes the connector into Drift's own folder (only when it changed) and returns its path.
fn put_script(app: &tauri::AppHandle, text: &str) -> Result<PathBuf, String> {
    check_script(text)?;
    let dir = script_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("drift-connector.mjs");
    if std::fs::read_to_string(&file).ok().as_deref() != Some(text) {
        let tmp = dir.join("drift-connector.mjs.drift-tmp");
        std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &file).map_err(|e| e.to_string())?;
    }
    Ok(file)
}

/// Finds a program the way a terminal would: every folder on PATH, plus the usual install folders
/// (apps started from the Start menu or the Dock don't always get the terminal's PATH).
fn find(name: &str) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    if let Some(h) = dirs::home_dir() {
        dirs.push(h.join(".local").join("bin"));
        dirs.push(h.join(".npm-global").join("bin"));
        #[cfg(windows)]
        if let Some(a) = std::env::var_os("APPDATA") { dirs.push(PathBuf::from(a).join("npm")); }
    }
    #[cfg(windows)]
    dirs.push(PathBuf::from(r"C:\Program Files\nodejs"));
    #[cfg(not(windows))]
    { dirs.push(PathBuf::from("/opt/homebrew/bin")); dirs.push(PathBuf::from("/usr/local/bin")); }
    // Node must be the real node.exe (the apps start it without a shell); `claude` is usually an npm .cmd shim.
    let names: Vec<String> = if !cfg!(windows) { vec![name.to_string()] }
        else if name == "node" { vec!["node.exe".into()] } else { vec![format!("{name}.exe"), format!("{name}.cmd")] };
    dirs.iter().flat_map(|d| names.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

/// Runs a program with no window flashing up, and gives back (worked, what it printed).
fn run(prog: &Path, args: &[&str]) -> Result<(bool, String), String> {
    let mut c = Command::new(prog);
    c.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = c.output().map_err(|e| format!("Couldn't start {}: {e}", prog.display()))?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    Ok((out.status.success(), text.trim().chars().take(600).collect()))
}

fn notes() -> Result<String, String> {
    let root = crate::notes_root_path()?;
    let real = root.canonicalize().map_err(|e| e.to_string())?;
    Ok(plain(&real))
}

/// Windows' canonical paths start with \\?\ (or \\?\UNC\ for a network share), which Node and the AI apps don't want.
fn plain(p: &Path) -> String {
    dunce::simplified(p).to_string_lossy().to_string()
}

// ---------- Claude desktop app ----------

fn claude_dir() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("Claude"))
}

fn claude_desktop_state() -> AppState {
    let dir = claude_dir();
    #[allow(unused_mut)]
    let mut installed = dir.as_ref().map(|d| d.is_dir()).unwrap_or(false);
    #[cfg(windows)]
    if let Some(l) = dirs::data_local_dir() { installed |= l.join("AnthropicClaude").is_dir(); }
    #[cfg(target_os = "macos")]
    { installed |= Path::new("/Applications/Claude.app").is_dir(); }
    let connected = dir
        .and_then(|d| std::fs::read_dir(d.join("Claude Extensions")).ok())
        .map(|rd| rd.flatten().any(|e| e.file_name().to_string_lossy().to_lowercase().contains(EXT_NAME)))
        .unwrap_or(false);
    AppState { installed, connected }
}

/// Claude's install file: the manifest plus the connector. Claude runs it with its own built-in Node.js.
pub fn mcpb_manifest(notes: &str, version: &str) -> String {
    serde_json::json!({
        "manifest_version": "0.3",
        "name": EXT_NAME,
        "display_name": "Drift",
        "version": version,
        "description": "Search, read and write your Drift notes: pages, quick notes, journal, docs, tables and whiteboards.",
        "author": { "name": "Drift" },
        "server": {
            "type": "node",
            "entry_point": "server/index.js",
            "mcp_config": {
                "command": "node",
                "args": ["${__dirname}/server/index.js"],
                "env": { "DRIFT_NOTES": notes }
            }
        },
        "compatibility": { "platforms": ["win32", "darwin"], "runtimes": { "node": ">=20.0.0" } }
    })
    .to_string()
}

fn make_mcpb(dir: &Path, script: &str, notes: &str, version: &str) -> Result<PathBuf, String> {
    use zip::write::SimpleFileOptions;
    let file = dir.join("Drift.mcpb");
    let tmp = dir.join("Drift.mcpb.drift-tmp");
    {
        let f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        let mut z = zip::ZipWriter::new(f);
        let o = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        z.start_file("manifest.json", o).map_err(|e| e.to_string())?;
        z.write_all(mcpb_manifest(notes, version).as_bytes()).map_err(|e| e.to_string())?;
        // .mjs content under a .js name: tell Node it is a module.
        z.start_file("server/package.json", o).map_err(|e| e.to_string())?;
        z.write_all(br#"{"type":"module"}"#).map_err(|e| e.to_string())?;
        z.start_file("server/index.js", o).map_err(|e| e.to_string())?;
        z.write_all(script.as_bytes()).map_err(|e| e.to_string())?;
        z.finish().map_err(|e| e.to_string())?;
    }
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())?;
    Ok(file)
}

// ---------- Codex ----------

fn codex_config() -> Option<PathBuf> {
    let home = std::env::var_os("CODEX_HOME").map(PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join(".codex")))?;
    Some(home.join("config.toml"))
}

fn codex_state() -> AppState {
    let cfg = codex_config();
    let installed = find("codex").is_some() || cfg.as_ref().and_then(|c| c.parent()).map(|d| d.is_dir()).unwrap_or(false);
    let connected = cfg.and_then(|c| std::fs::read_to_string(c).ok()).map(|t| t.contains(START)).unwrap_or(false);
    AppState { installed, connected }
}

/// A TOML "basic string": quotes and backslashes escaped, no control characters.
pub fn toml_str(s: &str) -> String {
    let mut o = String::from("\"");
    for ch in s.chars() {
        match ch {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            c if (c as u32) < 0x20 || c as u32 == 0x7f => o.push_str(&format!("\\u{:04X}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

pub fn codex_block(node: &str, script: &str, notes: &str) -> String {
    format!(
        "{START}\n[mcp_servers.{NAME}]\ncommand = {}\nargs = [{}]\nenv = {{ DRIFT_NOTES = {} }}\n{END}\n",
        toml_str(node), toml_str(script), toml_str(notes)
    )
}

/// The file with Drift's block taken out (and the blank line Drift put before it). A block whose end line is gone
/// was edited by hand: refuse rather than guess where it ends.
pub fn without_block(text: &str) -> Result<String, String> {
    let Some(a) = text.find(START) else { return Ok(text.to_string()) };
    let b = text[a..].find(END).map(|i| a + i + END.len())
        .ok_or("Drift's part of Codex's config.toml looks edited (its end line is gone). Fix or remove it by hand; nothing was changed.")?;
    let mut head = text[..a].to_string();
    let mut tail = &text[b..];
    if tail.starts_with("\r\n") { tail = &tail[2..]; } else if tail.starts_with('\n') { tail = &tail[1..]; }
    if head.ends_with("\n\n") { head.pop(); }
    Ok(head + tail)
}

/// Someone (the owner, or another tool) already has a Codex connection called "drift" outside Drift's block.
/// `base` is the file without Drift's block. A file Codex couldn't read either is refused too (adding to it can't help).
pub fn has_other_drift(base: &str) -> Result<bool, String> {
    let v: toml::Table = base.parse().map_err(|_| "Codex's config.toml has a mistake in it, so Drift left it alone. Fix it first, then click Connect again.".to_string())?;
    Ok(v.get("mcp_servers").and_then(|m| m.get(NAME)).is_some())
}

/// Keeps the old file next to it as `config.toml.before-drift-<date>` (never over another copy), then swaps in the new text.
fn write_kept(file: &Path, old: Option<&str>, new: &str) -> Result<(), String> {
    let dir = file.parent().ok_or("Codex's folder is missing.")?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    if let Some(old) = old {
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let mut n = 0;
        loop {
            let name = if n == 0 { format!("config.toml.before-drift-{stamp}") } else { format!("config.toml.before-drift-{stamp}-{n}") };
            let copy = dir.join(name);
            match std::fs::OpenOptions::new().write(true).create_new(true).open(&copy) {
                Ok(mut f) => { f.write_all(old.as_bytes()).map_err(|e| e.to_string())?; break; }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 50 => n += 1,
                Err(e) => return Err(format!("Couldn't keep a copy of Codex's settings, so nothing was changed: {e}")),
            }
        }
    }
    let tmp = dir.join("config.toml.drift-tmp");
    std::fs::write(&tmp, new).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, file).map_err(|e| e.to_string())
}

fn codex_connect(node: &Path, script: &Path, notes: &str) -> Result<String, String> {
    let file = codex_config().ok_or("Couldn't find your user folder.")?;
    let old = match std::fs::read_to_string(&file) {
        Ok(t) => Some(t),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(format!("Couldn't read Codex's config.toml, so nothing was changed: {e}")),
    };
    let base = match old.as_deref() { Some(t) => without_block(t)?, None => String::new() };
    if has_other_drift(&base)? {
        return Err("Codex already has a connection called \"drift\" that Drift didn't add. Remove it from Codex's config.toml first.".into());
    }
    let block = codex_block(&plain(node), &plain(script), notes);
    let sep = if base.is_empty() || base.ends_with("\n\n") { "" } else if base.ends_with('\n') { "\n" } else { "\n\n" };
    write_kept(&file, old.as_deref(), &format!("{base}{sep}{block}"))?;
    Ok("Codex is connected. Start a new Codex session and ask it about your notes.".into())
}

fn codex_disconnect() -> Result<String, String> {
    let file = codex_config().ok_or("Couldn't find your user folder.")?;
    let old = match std::fs::read_to_string(&file) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok("Codex wasn't connected.".into()),
        Err(e) => return Err(format!("Couldn't read Codex's config.toml, so nothing was changed: {e}")),
    };
    if !old.contains(START) { return Ok("Codex wasn't connected.".into()); }
    let new = without_block(&old)?;
    write_kept(&file, Some(&old), &new)?;
    Ok("Codex is disconnected.".into())
}

// ---------- Claude Code ----------

/// Claude Code keeps user-scope connections in `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`) under `mcpServers`.
/// Read only: None = no "drift" there, Some(true) = Drift's own (it runs Drift's connector file), Some(false) = someone else's.
fn claude_code_entry(ours: &Path) -> Option<bool> {
    let file = std::env::var_os("CLAUDE_CONFIG_DIR").map(|d| PathBuf::from(d).join(".claude.json"))
        .or_else(|| dirs::home_dir().map(|h| h.join(".claude.json")))?;
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
    let e = v.get("mcpServers")?.get(NAME)?;
    let me = plain(ours);
    Some(e.get("args").and_then(|a| a.as_array()).map(|a| a.iter().any(|x| x.as_str() == Some(me.as_str()))).unwrap_or(false))
}

fn claude_code_state(ours: &Path) -> AppState {
    if find("claude").is_none() { return AppState { installed: false, connected: false } }
    AppState { installed: true, connected: claude_code_entry(ours) == Some(true) }
}

fn claude_code_connect(node: &Path, script: &Path, notes: &str) -> Result<String, String> {
    let cli = find("claude").ok_or("Claude Code isn't installed on this computer.")?;
    match claude_code_entry(script) {
        Some(true) => return Ok("Claude Code was already connected.".into()),
        Some(false) => return Err("Claude Code already has a connection called \"drift\" that Drift didn't add, so Drift left it alone.".into()),
        None => {}
    }
    let env = format!("DRIFT_NOTES={notes}");
    let node = plain(node);
    let script = plain(script);
    let (ok, said) = run(&cli, &["mcp", "add", "--scope", "user", NAME, "-e", &env, "--", &node, &script])?;
    if !ok { return Err(format!("Claude Code said: {said}")); }
    Ok("Claude Code is connected. Start a new Claude Code session and ask it about your notes.".into())
}

fn claude_code_disconnect(ours: &Path) -> Result<String, String> {
    let cli = find("claude").ok_or("Claude Code isn't installed on this computer.")?;
    match claude_code_entry(ours) {
        None => return Ok("Claude Code wasn't connected.".into()),
        Some(false) => return Err("That \"drift\" connection in Claude Code wasn't added by Drift, so Drift left it alone.".into()),
        Some(true) => {}
    }
    let (ok, said) = run(&cli, &["mcp", "remove", "--scope", "user", NAME])?;
    if !ok && claude_code_entry(ours).is_some() { return Err(format!("Claude Code said: {said}")); }
    Ok("Claude Code is disconnected.".into())
}

// ---------- commands ----------

#[tauri::command]
pub async fn ai_status(app: tauri::AppHandle) -> AiStatus {
    let ours = script_dir(&app).map(|d| d.join("drift-connector.mjs")).unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || AiStatus {
        node: find("node").is_some(),
        claude_desktop: claude_desktop_state(),
        claude_code: claude_code_state(&ours),
        codex: codex_state(),
    })
    .await
    .unwrap_or(AiStatus {
        node: false,
        claude_desktop: AppState { installed: false, connected: false },
        claude_code: AppState { installed: false, connected: false },
        codex: AppState { installed: false, connected: false },
    })
}

/// `which` = "claude_desktop" | "claude_code" | "codex".
#[tauri::command]
pub async fn ai_connect(app: tauri::AppHandle, which: String) -> Result<String, String> {
    let script = shipped(&app)?;
    let file = put_script(&app, &script)?;
    let notes = notes()?;
    match which.as_str() {
        "claude_desktop" => {
            use tauri_plugin_opener::OpenerExt;
            let version = app.package_info().version.to_string();
            let mcpb = make_mcpb(&script_dir(&app)?, &script, &notes, &version)?;
            app.opener().open_path(mcpb.to_string_lossy().to_string(), None::<&str>)
                .map_err(|_| "Couldn't open Claude's install box. Is the Claude desktop app installed?".to_string())?;
            Ok("Claude is asking you to install Drift: click Install there.".into())
        }
        "codex" | "claude_code" => {
            let node = find("node").ok_or("This needs Node.js. Install it from nodejs.org (the LTS button), then click Connect again.")?;
            let (n, f) = (node, file);
            tauri::async_runtime::spawn_blocking(move || {
                if which == "codex" { codex_connect(&n, &f, &notes) } else { claude_code_connect(&n, &f, &notes) }
            })
            .await
            .map_err(|e| e.to_string())?
        }
        _ => Err("Unknown app.".into()),
    }
}

#[tauri::command]
pub async fn ai_disconnect(app: tauri::AppHandle, which: String) -> Result<String, String> {
    let ours = script_dir(&app)?.join("drift-connector.mjs");
    tauri::async_runtime::spawn_blocking(move || match which.as_str() {
        "codex" => codex_disconnect(),
        "claude_code" => claude_code_disconnect(&ours),
        "claude_desktop" => Ok("In Claude: Settings > Extensions > Drift > Uninstall.".into()),
        _ => Err("Unknown app.".into()),
    })
    .await
    .map_err(|e| e.to_string())?
}

/// After a Drift update: the connected apps use the connector file in Drift's folder, so bring it up to date.
#[tauri::command]
pub fn ai_refresh(app: tauri::AppHandle) -> Result<(), String> {
    if script_dir(&app)?.join("drift-connector.mjs").is_file() { put_script(&app, &shipped(&app)?)?; }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codex_block_round_trip() {
        let mine = "model = \"o3\"\n\n[mcp_servers.other]\ncommand = \"x\"\n";
        let block = codex_block(r"C:\Program Files\nodejs\node.exe", r"C:\Users\proje\AppData\Local\x\drift-connector.mjs", r#"C:\Users\proje\Documents\Drift "a""#);
        assert!(block.contains(r#"command = "C:\\Program Files\\nodejs\\node.exe""#));
        assert!(block.contains(r#"DRIFT_NOTES = "C:\\Users\\proje\\Documents\\Drift \"a\"""#));
        let joined = format!("{mine}\n{block}");
        assert_eq!(without_block(&joined).unwrap(), mine);
        assert!(!has_other_drift(&without_block(&joined).unwrap()).unwrap());
        // What Drift writes must be valid TOML that Codex reads as mcp_servers.drift.
        assert!(has_other_drift(&joined).unwrap());
        assert!(has_other_drift("[mcp_servers.drift]\ncommand='x'\n").unwrap());
        assert!(has_other_drift("[ mcp_servers.drift.env ]\nA='1'\n").unwrap());
        assert!(has_other_drift("[mcp_servers]\ndrift = { command = 'x' }\n").unwrap());
        assert!(has_other_drift("mcp_servers.\"drift\".command = 'x'\n").unwrap());
        assert!(!has_other_drift("[mcp_servers.drifting]\n").unwrap());
        assert!(has_other_drift("[broken\n").is_err());
        assert_eq!(without_block(mine).unwrap(), mine);
        // A block whose end line is gone is refused, never cut to the end of the file.
        assert!(without_block(&format!("{mine}\n{START}\n[mcp_servers.drift]\nlater = 1\n")).is_err());
    }

    #[test]
    fn toml_strings_escape() {
        assert_eq!(toml_str("a\"b\\c\nd"), "\"a\\\"b\\\\c\\u000Ad\"");
    }

    #[test]
    fn manifest_is_json_with_the_folder() {
        let m: serde_json::Value = serde_json::from_str(&mcpb_manifest(r#"C:\Notes "x""#, "0.2.23")).unwrap();
        assert_eq!(m["server"]["mcp_config"]["env"]["DRIFT_NOTES"], r#"C:\Notes "x""#);
        assert_eq!(m["name"], "drift-notes");
    }
}
