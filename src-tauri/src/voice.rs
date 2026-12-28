// Read aloud: the Kokoro-82M voice (Apache-2.0, by hexgrad; ONNX copy by onnx-community on Hugging Face), downloaded once
// into Drift's app data on this computer and handed to the page's voice worker through `voice_file`.
//
// Network: only when the owner clicks "Get the voice" (Settings > Editor > Read aloud), only to Hugging Face's own hosts
// (`allowed()`: huggingface.co, hf.co and their subdomains, which is where its downloads redirect), redirects checked one
// by one, every file capped by size. Every file after the first comes from the exact commit the first one came from
// (Hugging Face says which in `X-Repo-Commit`), so the set always matches; the voice files are also checked byte for byte.
// Files: this module only writes inside <app local data>/voice, never the notes folder. Nothing is served on a port:
// the page asks for a file by its name from the fixed list below and gets the bytes back.
use serde::Serialize;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::Manager;

pub const REPO: &str = "onnx-community/Kokoro-82M-v1.0-ONNX";
/// The exact commit of the repo Drift downloads (pinned Dec 20, 2026). Hugging Face must answer every file from it.
pub const REVISION: &str = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";

/// (file in the repo, biggest size accepted, SHA-256 it must have or "" when it's only recorded)
/// The voice files' hashes are those of kokoro-js 1.2.1's copies on npm (the same files), so they are pinned.
pub const FILES: &[(&str, u64, &str)] = &[
    ("config.json", 1 << 20, ""),
    ("tokenizer.json", 8 << 20, ""),
    ("tokenizer_config.json", 1 << 20, ""),
    ("onnx/model_quantized.onnx", 200 << 20, ""),
    ("voices/af_heart.bin", 1 << 20, "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b"),
    ("voices/af_bella.bin", 1 << 20, "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b"),
    ("voices/am_michael.bin", 1 << 20, "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1"),
    ("voices/am_fenrir.bin", 1 << 20, "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43"),
];

pub fn allowed(host: &str) -> bool {
    host == "huggingface.co" || host == "hf.co" || host.ends_with(".huggingface.co") || host.ends_with(".hf.co")
}
fn host_of(url: &str) -> Option<String> {
    let rest = url.strip_prefix("https://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    if host.contains('@') {
        return None; // no user:password@ tricks
    }
    Some(host.split(':').next()?.to_ascii_lowercase())
}
fn is_commit(s: &str) -> bool {
    s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit())
}
/// A name from the fixed list, or nothing. The page can never ask for any other file.
pub fn known(name: &str) -> Option<&'static (&'static str, u64, &'static str)> {
    FILES.iter().find(|f| f.0 == name)
}

#[derive(Default)]
pub struct Voice {
    busy: Mutex<bool>,
}

fn home(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("voice"))
}
fn model_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(home(app)?.join("kokoro"))
}
fn complete(dir: &Path) -> bool {
    FILES.iter().all(|(n, _, _)| dir.join(n).is_file())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    installed: bool,
    /// The Hugging Face commit the files came from.
    version: Option<String>,
    size_mb: Option<u64>,
}

fn dir_size(p: &Path) -> u64 {
    let mut total = 0;
    if let Ok(rd) = std::fs::read_dir(p) {
        for e in rd.flatten() {
            let path = e.path();
            if path.is_dir() {
                total += dir_size(&path);
            } else if let Ok(m) = e.metadata() {
                total += m.len();
            }
        }
    }
    total
}

#[tauri::command]
pub fn voice_status(app: tauri::AppHandle) -> Result<Status, String> {
    let dir = model_dir(&app)?;
    if !complete(&dir) {
        return Ok(Status { installed: false, version: None, size_mb: None });
    }
    let version = std::fs::read_to_string(home(&app)?.join("version.txt")).ok().map(|s| s.trim().to_string());
    Ok(Status { installed: true, version, size_mb: Some((dir_size(&dir) + 512 * 1024) / (1024 * 1024)) })
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Progress {
    /// `index` of `count` files; `done` / `total` bytes of this file; `all` = bytes so far of every file.
    Download { file: String, index: usize, count: usize, done: u64, total: Option<u64>, all: u64 },
    Done { version: String },
}

/// Downloads the voice from Hugging Face into a fresh folder, checks it, then swaps it in.
#[tauri::command]
pub async fn voice_install(app: tauri::AppHandle, on_event: Channel<Progress>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let state = app.state::<Voice>();
        {
            let mut b = state.busy.lock().map_err(|e| e.to_string())?;
            if *b {
                return Err("Already getting it.".into());
            }
            *b = true;
        }
        let out = (|| {
            let base = home(&app)?;
            let fresh = base.join("kokoro.new");
            let _ = std::fs::remove_dir_all(&fresh);
            std::fs::create_dir_all(&fresh).map_err(|e| e.to_string())?;
            let r = fetch_all(&fresh, &mut |p| {
                let _ = on_event.send(p);
            });
            let commit = match r {
                Ok(c) => c,
                Err(e) => {
                    let _ = std::fs::remove_dir_all(&fresh);
                    return Err(e);
                }
            };
            let live = base.join("kokoro");
            let old = base.join("kokoro.old");
            let _ = std::fs::remove_dir_all(&old);
            if live.exists() {
                std::fs::rename(&live, &old).map_err(|e| e.to_string())?;
            }
            std::fs::rename(&fresh, &live).map_err(|e| e.to_string())?;
            let _ = std::fs::remove_dir_all(&old);
            std::fs::write(base.join("version.txt"), &commit).map_err(|e| e.to_string())?;
            let _ = on_event.send(Progress::Done { version: commit.clone() });
            Ok(commit)
        })();
        if let Ok(mut b) = state.busy.lock() {
            *b = false;
        }
        out
    })
    .await
    .map_err(|e| e.to_string())?
}

fn fetch_all(into: &Path, tell: &mut dyn FnMut(Progress)) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(60))
        .redirects(0)
        .user_agent("Drift notes app (read aloud)")
        .build();
    let mut rev = REVISION.to_string();
    let mut all = 0u64;
    for (i, (name, cap, sha)) in FILES.iter().enumerate() {
        let url = format!("https://huggingface.co/{REPO}/resolve/{rev}/{name}");
        let out = into.join(name);
        if let Some(p) = out.parent() {
            std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let (commit, hash) = download(&agent, &url, &out, *cap, &mut |done, total| {
            tell(Progress::Download { file: name.to_string(), index: i, count: FILES.len(), done, total, all: all + done });
        })?;
        all += std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
        if !sha.is_empty() && !hash.eq_ignore_ascii_case(sha) {
            return Err(format!("{name} from Hugging Face isn't the file Drift expects, so it wasn't kept."));
        }
        // Lock every later file to the commit this one came from.
        if let Some(c) = commit.filter(|c| is_commit(c)) {
            if !is_commit(&rev) {
                rev = c.to_ascii_lowercase();
            } else if !c.eq_ignore_ascii_case(&rev) {
                return Err("Hugging Face answered from a different version partway through. Try again.".into());
            }
        }
    }
    Ok(rev)
}

/// One file: follows redirects by hand (each host checked), writes at most `cap` bytes. Returns (X-Repo-Commit, SHA-256).
fn download(agent: &ureq::Agent, url: &str, to: &Path, cap: u64, tell: &mut dyn FnMut(u64, Option<u64>)) -> Result<(Option<String>, String), String> {
    use sha2::{Digest, Sha256};
    let mut url = url.to_string();
    let mut commit: Option<String> = None;
    for _ in 0..8 {
        let host = host_of(&url).ok_or("Not a secure web address.")?;
        if !allowed(&host) {
            return Err(format!("Drift doesn't download the voice from {host}."));
        }
        let resp = match agent.get(&url).call() {
            Ok(r) => r,
            Err(ureq::Error::Status(code, r)) if (300..400).contains(&code) => r,
            Err(ureq::Error::Status(404, _)) => return Err("That voice isn't on Hugging Face any more.".into()),
            Err(ureq::Error::Status(code, _)) => return Err(format!("Hugging Face said {code}.")),
            Err(e) => return Err(format!("Couldn't reach Hugging Face: {e}")),
        };
        if commit.is_none() {
            commit = resp.header("x-repo-commit").map(|s| s.trim().to_string());
        }
        if (300..400).contains(&resp.status()) {
            let next = resp.header("location").ok_or("Bad redirect.")?.to_string();
            url = if next.starts_with("https://") {
                next
            } else if next.starts_with('/') && !next.starts_with("//") {
                format!("https://{host}{next}")
            } else {
                return Err("Bad redirect.".into());
            };
            continue;
        }
        let total = resp.header("content-length").and_then(|s| s.parse::<u64>().ok());
        if total.is_some_and(|t| t > cap) {
            return Err("That download is too big.".into());
        }
        let mut reader = resp.into_reader().take(cap + 1);
        let mut file = std::fs::File::create(to).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 256 * 1024];
        let (mut done, mut told) = (0u64, 0u64);
        loop {
            let n = reader.read(&mut buf).map_err(|e| format!("The download stopped: {e}"))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            hasher.update(&buf[..n]);
            done += n as u64;
            if done - told > 512 * 1024 {
                told = done;
                tell(done, total);
            }
        }
        if done > cap {
            return Err("That download is too big.".into());
        }
        if total.is_some_and(|t| t != done) {
            return Err("The download stopped early. Try again.".into());
        }
        file.sync_all().map_err(|e| e.to_string())?;
        tell(done, total);
        let hash = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
        return Ok((commit, hash));
    }
    Err("Too many redirects.".into())
}

/// Removes the downloaded voice (nothing in the notes folder is touched).
#[tauri::command]
pub fn voice_remove(app: tauri::AppHandle, state: tauri::State<'_, Voice>) -> Result<(), String> {
    let busy = state.busy.lock().map_err(|e| e.to_string())?;
    if *busy {
        return Err("Wait for the download to finish.".into());
    }
    let base = home(&app)?;
    if base.exists() {
        std::fs::remove_dir_all(&base).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The bytes of one of the voice's files, by its name in `FILES`; any other name is refused.
#[tauri::command]
pub fn voice_file(app: tauri::AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
    let (n, cap, _) = known(&name).ok_or("Not a voice file.")?;
    let path = model_dir(&app)?.join(n);
    let meta = std::fs::metadata(&path).map_err(|_| "The voice isn't downloaded yet.".to_string())?;
    if !meta.is_file() || meta.len() > *cap {
        return Err("The voice files look wrong. Get the voice again in Settings.".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_hugging_face_hosts() {
        for h in ["huggingface.co", "hf.co", "cdn-lfs.huggingface.co", "cdn-lfs.hf.co", "cas-bridge.xethub.hf.co"] {
            assert!(allowed(h), "{h}");
        }
        for h in ["evil.com", "huggingface.co.evil.com", "notHF.co", "xhf.co", "github.com", "fakehuggingface.co"] {
            assert!(!allowed(&h.to_ascii_lowercase()), "{h}");
        }
        assert_eq!(host_of("https://HuggingFace.co/x"), Some("huggingface.co".into()));
        assert_eq!(host_of("https://huggingface.co:443/x"), Some("huggingface.co".into()));
        assert_eq!(host_of("http://huggingface.co/x"), None);
        assert_eq!(host_of("https://evil.com@huggingface.co/x"), None);
    }

    #[test]
    fn only_listed_files() {
        assert!(known("onnx/model_quantized.onnx").is_some());
        assert!(known("voices/af_heart.bin").is_some());
        for n in ["../config.json", "voices/../../x", "/etc/passwd", "C:\\x", "voices/af_sky.bin", "", "version.txt"] {
            assert!(known(n).is_none(), "{n}");
        }
        // Every listed name is a plain relative path.
        for (n, _, sha) in FILES {
            assert!(!n.contains("..") && !n.starts_with('/') && !n.contains('\\'), "{n}");
            assert!(sha.is_empty() || (sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit())), "{n}");
        }
    }

    #[test]
    fn commits() {
        assert!(is_commit("0123456789abcdef0123456789abcdef01234567"));
        assert!(!is_commit("main"));
        assert!(is_commit(REVISION), "REVISION must be a pinned 40-letter commit");
        assert!(!is_commit("0123456789abcdef0123456789abcdef0123456/"));
    }
}
