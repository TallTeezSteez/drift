//! Sharing a workspace from this computer: Drift itself is the small server the others connect to (the same job server/relay does on
//! the home server, and the same language, so the page side can't tell them apart). It only listens while a workspace on this computer
//! is shared that way, only opens for someone with the key from the invite, and only knows the rooms of those workspaces. What it keeps
//! (the shared document and the files people sent) is in Drift's own app folder, never in the notes folder.

use futures_util::{SinkExt, StreamExt};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc::{unbounded_channel, UnboundedSender};
use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
use tokio_tungstenite::tungstenite::protocol::{frame::coding::CloseCode, CloseFrame, Message, WebSocketConfig};
use yrs::updates::{decoder::Decode, encoder::Encode};
use yrs::{Doc, ReadTxn, StateVector, Transact, Update};

const FIRST_PORT: u16 = 47230;
const MAX_FILE: usize = 40 * 1024 * 1024;

// ---- The little number format Yjs messages use --------------------------------------------------------------------------
fn put_num(out: &mut Vec<u8>, mut n: u64) { while n > 127 { out.push(128 | (n & 127) as u8); n >>= 7; } out.push(n as u8); }
fn put_bytes(out: &mut Vec<u8>, b: &[u8]) { put_num(out, b.len() as u64); out.extend_from_slice(b); }
struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn num(&mut self) -> Option<u64> {
        let (mut n, mut shift) = (0u64, 0);
        loop { let (b, rest) = self.0.split_first()?; self.0 = rest; n |= u64::from(b & 127) << shift; if b & 128 == 0 { return Some(n); } shift += 7; if shift > 56 { return None; } }
    }
    fn bytes(&mut self) -> Option<&'a [u8]> { let n = self.num()? as usize; if n > self.0.len() { return None; } let (a, b) = self.0.split_at(n); self.0 = b; Some(a) }
}

// ---- Rooms ----------------------------------------------------------------------------------------------------------------
type Out = UnboundedSender<Message>;
struct Room {
    doc: Doc,
    people: HashMap<u64, Out>,
    /// Who is here and where their cursor is: Yjs client -> (connection, clock, state).
    here: HashMap<u64, (u64, u64, Vec<u8>)>,
    dirty: bool,
}
#[derive(Default)]
struct Inner { rooms: HashMap<String, Room>, allowed: HashSet<String>, key: String, dir: PathBuf, next: u64 }
#[derive(Clone, Default)]
pub struct Hub { inner: Arc<Mutex<Inner>>, running: Arc<Mutex<Option<(u16, tokio::task::AbortHandle, tokio::task::AbortHandle)>>> }

fn is_space(r: &str) -> bool { good(r) && r.starts_with("drift-space-") }
fn good(r: &str) -> bool { r.starts_with("drift-") && r.len() >= 24 && r.len() <= 110 && r.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') }
/// The room Drift knocks on to see if the address and key work. Nothing is kept for it.
const CHECK: &str = "drift-space-check-check-check";

impl Inner {
    /// A workspace's own room, or the live room of one of its documents ("drift-live-<same>-<document>").
    fn may(&self, room: &str) -> bool {
        good(room) && (self.allowed.contains(room) || room.strip_prefix("drift-live-").is_some_and(|r| self.allowed.iter().any(|a| a.strip_prefix("drift-space-").is_some_and(|s| r.starts_with(&format!("{s}-"))))))
    }
    fn file(&self, room: &str) -> PathBuf { self.dir.join(room).join("space.bin") }
    /// Opens a room. A saved one that can't be read stays shut: it's never replaced by an empty one.
    fn open(&mut self, name: &str) -> Result<&mut Room, String> {
        if !self.rooms.contains_key(name) {
            let doc = Doc::new();
            if is_space(name) {
                match std::fs::read(self.file(name)) {
                    Ok(b) => doc.transact_mut().apply_update(Update::decode_v1(&b).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?,
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(e.to_string()),
                }
            }
            self.rooms.insert(name.into(), Room { doc, people: HashMap::new(), here: HashMap::new(), dirty: false });
        }
        Ok(self.rooms.get_mut(name).unwrap())
    }
    fn save(&mut self) {
        let dir = self.dir.clone();
        for (name, r) in self.rooms.iter_mut().filter(|(n, r)| r.dirty && is_space(n)) {
            let all = r.doc.transact().encode_state_as_update_v1(&StateVector::default());
            let d = dir.join(name);
            if std::fs::create_dir_all(&d).is_ok() && crate::syncsafe::write_atomic_stamped(&d.join("space.bin"), &all).is_ok() { r.dirty = false; }
        }
    }
}
impl Room {
    fn tell(&self, m: Vec<u8>, but: Option<u64>) { for (id, p) in &self.people { if Some(*id) != but { let _ = p.send(Message::binary(m.clone())); } } }
    fn who(&self, only: &[u64]) -> Vec<u8> {
        let mut u = vec![]; put_num(&mut u, only.len() as u64);
        for c in only { let (_, clock, st) = &self.here[c]; put_num(&mut u, *c); put_num(&mut u, *clock); put_bytes(&mut u, st); }
        let mut m = vec![1]; put_bytes(&mut m, &u); m
    }
    fn sync(kind: u8, body: &[u8]) -> Vec<u8> { let mut m = vec![0, kind]; put_bytes(&mut m, body); m }

    /// One message from someone in the room. Anything that doesn't read right is dropped.
    fn take(&mut self, from: u64, msg: &[u8]) -> Option<()> {
        let mut r = Reader(msg);
        match r.num()? {
            0 => {
                let kind = r.num()?; let body = r.bytes()?;
                if kind == 0 {
                    let diff = self.doc.transact().encode_diff_v1(&StateVector::decode_v1(body).ok()?);
                    let _ = self.people.get(&from)?.send(Message::binary(Self::sync(1, &diff)));
                } else if body != [0, 0] {
                    let up = Update::decode_v1(body).ok()?;
                    self.doc.transact_mut().apply_update(up).ok()?;
                    self.dirty = true;
                    self.tell(Self::sync(2, body), Some(from));
                }
            }
            1 => {
                let mut u = Reader(r.bytes()?); let n = u.num()?.min(1000); let mut new = vec![];
                for _ in 0..n {
                    let (c, clock, st) = (u.num()?, u.num()?, u.bytes()?.to_vec());
                    let old = self.here.get(&c).map(|x| x.1);
                    if old.is_none_or(|o| clock > o || (clock == o && st == b"null")) { self.here.insert(c, (from, clock, st)); new.push(c); }
                }
                if !new.is_empty() { let m = self.who(&new); self.tell(m, None); }
                self.here.retain(|_, x| x.2 != b"null");
            }
            _ => {}
        }
        Some(())
    }
    fn leave(&mut self, who: u64) {
        self.people.remove(&who);
        let gone: Vec<u64> = self.here.iter().filter(|(_, x)| x.0 == who).map(|(c, _)| *c).collect();
        for c in &gone { if let Some(x) = self.here.get_mut(c) { x.1 += 1; x.2 = b"null".to_vec(); } }
        if !gone.is_empty() { let m = self.who(&gone); self.tell(m, None); }
        for c in gone { self.here.remove(&c); }
    }
}

// ---- Files people sent, named by their fingerprint ---------------------------------------------------------------------------
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn answer(id: &serde_json::Value, ok: bool, why: &str, data: &[u8]) -> Vec<u8> {
    let j = serde_json::json!({ "id": id, "ok": ok, "why": why }).to_string();
    let mut m = (j.len() as u32).to_be_bytes().to_vec(); m.extend_from_slice(j.as_bytes()); m.extend_from_slice(data); m
}
fn file_ask(dir: &Path, msg: &[u8]) -> Option<Vec<u8>> {
    let n = u32::from_be_bytes(msg.get(..4)?.try_into().ok()?) as usize;
    let q: serde_json::Value = serde_json::from_slice(msg.get(4..4 + n)?).ok()?;
    let (data, id, h) = (&msg[4 + n..], &q["id"], q["h"].as_str()?);
    if h.len() != 64 || !h.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) { return Some(answer(id, false, "not a file name", &[])); }
    let f = dir.join(h);
    Some(match q["op"].as_str()? {
        "has" => answer(id, f.exists(), "", &[]),
        "get" => match std::fs::read(&f) { Ok(d) => answer(id, true, "", &d), Err(_) => answer(id, false, "gone", &[]) },
        "put" if hex(&Sha256::digest(data)) != h => answer(id, false, "the file arrived damaged", &[]),
        "put" => match if f.exists() { Ok(()) } else { std::fs::create_dir_all(dir).map_err(|e| e.to_string()).and_then(|_| crate::syncsafe::write_atomic_stamped(&f, data).map(|_| ())) } { Ok(()) => answer(id, true, "", &[]), Err(e) => answer(id, false, &e, &[]) },
        _ => answer(id, false, "unknown request", &[]),
    })
}

// ---- The door ---------------------------------------------------------------------------------------------------------------
fn same(a: &str, b: &str) -> bool { !b.is_empty() && Sha256::digest(a.as_bytes()) == Sha256::digest(b.as_bytes()) }
fn decoded(s: &str) -> String {
    let b = s.as_bytes(); let mut out = vec![]; let mut i = 0;
    while i < b.len() { if b[i] == b'%' && i + 2 < b.len() { if let Ok(x) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(x); i += 3; continue; } } out.push(b[i]); i += 1; }
    String::from_utf8_lossy(&out).into_owned()
}
async fn visit(hub: Arc<Mutex<Inner>>, sock: TcpStream) {
    let mut uri = String::new();
    let conf = WebSocketConfig::default().max_message_size(Some(MAX_FILE)).max_frame_size(Some(MAX_FILE));
    #[allow(clippy::result_large_err)]
    let look = |r: &Request, res: Response| { uri = r.uri().to_string(); Ok(res) };
    let Ok(Ok(mut ws)) = tokio::time::timeout(Duration::from_secs(10), tokio_tungstenite::accept_hdr_async_with_config(sock, look, Some(conf))).await else { return };
    let (path, query) = uri.split_once('?').unwrap_or((&uri, ""));
    let key = query.split('&').find_map(|p| p.strip_prefix("key=")).map(decoded).unwrap_or_default();
    let path = path.trim_start_matches('/').to_string();
    let (files, room) = match path.strip_prefix("files/") { Some(r) => (true, r.to_string()), None => (false, path) };
    let shut = { let h = hub.lock().unwrap(); if !same(&key, &h.key) { Some((4401, "wrong key")) } else if room != CHECK && !h.may(&room) { Some((4404, "not shared here")) } else { None } };
    if let Some((code, why)) = shut { let _ = ws.close(Some(CloseFrame { code: CloseCode::from(code), reason: why.into() })).await; return; }
    let (mut to, mut from) = ws.split();
    let (tx, mut rx) = unbounded_channel::<Message>();
    let writer = tokio::spawn(async move {
        let mut beat = tokio::time::interval(Duration::from_secs(25));
        loop { tokio::select! {
            m = rx.recv() => { let Some(m) = m else { break }; let bye = m.is_close(); if to.send(m).await.is_err() || bye { break } }
            _ = beat.tick() => if to.send(Message::Ping(Vec::new().into())).await.is_err() { break }
        } }
    });
    if files {
        let dir = hub.lock().unwrap().dir.join(&room).join("files");
        while let Some(Ok(m)) = from.next().await { if let Message::Binary(b) = m { let d = dir.clone(); if let Ok(Some(a)) = tokio::task::spawn_blocking(move || file_ask(&d, &b)).await { let _ = tx.send(Message::binary(a)); } } }
    } else if room == CHECK {
        let _ = tx.send(Message::binary(Room::sync(0, &StateVector::default().encode_v1())));
        let _ = tokio::time::timeout(Duration::from_secs(5), from.next()).await;
    } else {
        let me = {
            let mut h = hub.lock().unwrap(); h.next += 1; let me = h.next;
            match h.open(&room) {
                Err(e) => { eprintln!("Couldn't open a shared workspace: {e}"); let _ = tx.send(Message::Close(Some(CloseFrame { code: CloseCode::from(4500), reason: "can't be read".into() }))); 0 }
                Ok(r) => {
                    r.people.insert(me, tx.clone());
                    let sv = r.doc.transact().state_vector().encode_v1();
                    let _ = tx.send(Message::binary(Room::sync(0, &sv)));
                    let all: Vec<u64> = r.here.keys().copied().collect();
                    if !all.is_empty() { let _ = tx.send(Message::binary(r.who(&all))); }
                    me
                }
            }
        };
        if me != 0 {
            // Nothing for 75 seconds, not even an answer to a ping: the other side is gone.
            while let Ok(Some(Ok(m))) = tokio::time::timeout(Duration::from_secs(75), from.next()).await {
                if let Message::Binary(b) = m { let mut h = hub.lock().unwrap(); if let Some(r) = h.rooms.get_mut(&room) { r.take(me, &b); } }
            }
            let mut h = hub.lock().unwrap();
            if let Some(r) = h.rooms.get_mut(&room) { r.leave(me); }
            h.save();
            if h.rooms.get(&room).is_some_and(|r| r.people.is_empty() && !r.dirty || !is_space(&room) && r.people.is_empty()) { h.rooms.remove(&room); }
        }
    }
    drop(tx);
    let _ = tokio::time::timeout(Duration::from_secs(5), writer).await;
}

impl Hub {
    /// Starts listening (once). Gives the port: always the same one if it's free, so invites keep working.
    pub async fn start(&self, dir: PathBuf, key: String, rooms: Vec<String>, port: u16) -> Result<u16, String> {
        { let mut h = self.inner.lock().unwrap(); h.dir = dir; h.key = key; h.allowed = rooms.into_iter().filter(|r| is_space(r) && r != CHECK).collect(); }
        if let Some((p, ..)) = *self.running.lock().unwrap() { return Ok(p); }
        let mut door = None;
        for p in (port..port.saturating_add(10)).take(if port == 0 { 1 } else { 10 }) { if let Ok(l) = TcpListener::bind(("0.0.0.0", p)).await { door = Some(l); break; } }
        let door = door.ok_or("Couldn't open a spot on this computer's network for sharing.")?;
        let port = door.local_addr().map_err(|e| e.to_string())?.port();
        let (a, b) = (self.inner.clone(), self.inner.clone());
        let listen = tokio::spawn(async move { loop { match door.accept().await { Ok((s, _)) => { let _ = s.set_nodelay(true); tokio::spawn(visit(a.clone(), s)); } Err(_) => tokio::time::sleep(Duration::from_millis(200)).await } } });
        let saver = tokio::spawn(async move { loop { tokio::time::sleep(Duration::from_millis(1500)).await; b.lock().unwrap().save(); } });
        *self.running.lock().unwrap() = Some((port, listen.abort_handle(), saver.abort_handle()));
        Ok(port)
    }
    pub fn stop(&self) {
        if let Some((_, a, b)) = self.running.lock().unwrap().take() { a.abort(); b.abort(); }
        let mut h = self.inner.lock().unwrap(); h.save(); h.allowed.clear();
        for r in h.rooms.values() { for p in r.people.values() { let _ = p.send(Message::Close(Some(CloseFrame { code: CloseCode::from(4001), reason: "sharing stopped".into() }))); } }
        h.rooms.clear();
    }
}

#[derive(serde::Serialize)]
pub struct HubInfo { port: u16, key: String, addresses: Vec<String> }

fn word(n: usize) -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut out = String::new();
    while out.len() < n { let x = std::collections::hash_map::RandomState::new().build_hasher().finish(); out.push_str(&hex(&Sha256::digest(x.to_le_bytes()))[..16]); }
    out.truncate(n); out
}
/// Where the others can reach this computer: its address at home first, then Tailscale, then its name.
fn addresses(port: u16) -> Vec<String> {
    let mut l: Vec<(u8, String)> = if_addrs::get_if_addrs().unwrap_or_default().into_iter().filter(|i| !i.is_loopback()).filter_map(|i| match i.ip() {
        std::net::IpAddr::V4(a) => { let o = a.octets(); let rank = match o { [192, 168, ..] => 0, [10, ..] => 1, [172, x, ..] if (16..32).contains(&x) => 2, [100, x, ..] if (64..128).contains(&x) => 3, _ => return None }; Some((rank, a.to_string())) }
        _ => None,
    }).collect();
    l.sort(); l.dedup();
    let mut out: Vec<String> = l.into_iter().take(6).map(|(_, a)| format!("ws://{a}:{port}")).collect();
    let name = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_default();
    if !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { out.push(format!("ws://{}.local:{port}", name.to_lowercase())); }
    out
}

/// Starts sharing these workspaces from this computer (or, with none, stops). The key and port stay the same from then on.
#[tauri::command]
pub async fn hub_share(hub: tauri::State<'_, Hub>, rooms: Vec<String>) -> Result<Option<HubInfo>, String> {
    if rooms.is_empty() { hub.stop(); return Ok(None); }
    let mut v = crate::harbor::read_config();
    let key = v["hub"]["key"].as_str().filter(|k| k.len() >= 24).map(String::from).unwrap_or_else(|| word(32));
    let want = v["hub"]["port"].as_u64().and_then(|p| u16::try_from(p).ok()).filter(|p| *p >= 1024).unwrap_or(FIRST_PORT);
    let dir = dirs::data_local_dir().ok_or("No app folder")?.join("Drift").join("shared");
    let port = hub.start(dir, key.clone(), rooms, want).await?;
    if v["hub"]["key"].as_str() != Some(&key) || v["hub"]["port"].as_u64().is_none() { v["hub"] = serde_json::json!({ "key": key, "port": port }); crate::harbor::write_config(&v)?; }
    Ok(Some(HubInfo { port, key, addresses: addresses(port) }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_rooms_of_shared_workspaces() {
        let mut h = Inner::default(); h.allowed.insert("drift-space-abc123-def456-ghi789".into());
        for r in ["drift-space-abc123-def456-ghi789", "drift-live-abc123-def456-ghi789-k2m3"] { assert!(h.may(r), "{r}"); }
        for r in ["drift-space-abc123-def456-ghi788", "drift-live-abc123-def456-ghi788-k2m3", "drift-live-abc123", "../../x", "drift-space-abc123-def456-ghi789/../x", "", "files"] { assert!(!h.may(r), "{r}"); }
        assert!(!same("", "")); assert!(same("k", "k") && !same("k", "K")); assert_eq!(decoded("a%2Bb%"), "a+b%"); assert_eq!(word(32).len(), 32); assert_ne!(word(32), word(32));
    }
    #[test]
    fn damaged_messages_do_nothing() {
        let mut r = Room { doc: Doc::new(), people: HashMap::new(), here: HashMap::new(), dirty: false };
        for m in [&[][..], &[0], &[0, 2, 255], &[0, 2, 3, 9, 9, 9], &[1, 5, 1], &[1, 3, 255, 255, 255], &[9, 9], &[255; 40]] { r.take(1, m); }
        assert!(!r.dirty && r.here.is_empty());
        let d = std::env::temp_dir().join("drift-hub-none");
        for m in [&[][..], &[0, 0, 0, 9, 1], &[255; 8]] { assert!(file_ask(&d, m).is_none()); }
        let mut bad = vec![0, 0, 0, 0]; let j = br#"{"id":1,"op":"get","h":"../../secret"}"#; bad[3] = j.len() as u8; bad.extend_from_slice(j);
        assert!(String::from_utf8_lossy(&file_ask(&d, &bad).unwrap()).contains("not a file name"));
    }
    /// Run by scripts/space-test.mjs: the two-computer test against this server instead of the home server's.
    #[test]
    #[ignore]
    fn hub_for_the_space_test() {
        let get = |k: &str| std::env::var(k).unwrap();
        tokio::runtime::Runtime::new().unwrap().block_on(async {
            let hub = Hub::default();
            hub.start(get("DATA_DIR").into(), get("DRIFT_RELAY_KEY"), (0..60).map(|i| format!("drift-space-testing-room-{i}")).collect(), get("PORT").parse().unwrap()).await.unwrap();
            println!("ready");
            let mut s = String::new(); let _ = std::io::stdin().read_line(&mut s); // the test closes it
            hub.stop();
        });
    }
}
