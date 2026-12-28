// Link cards (Dec 21, 2026; the owner asked for them; `linkCards`, Settings > Editor): a web address alone on a line of a page shows as a card
// with the site's title, words and picture. This reads that one page's <head> once, only for an address written in a page the owner opened:
// http / https only, never this computer or the home network (checked on the address and on every redirect), 8 s, the first 512 kB.
// Nothing is written here; the page side keeps what came back in `.drift/linkcards.json`.
use serde::Serialize;
use std::io::Read;
use std::net::{IpAddr, ToSocketAddrs};
use std::time::Duration;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Card { pub title: String, pub text: String, pub image: String, pub site: String }

fn private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_private() || v.is_loopback() || v.is_link_local() || v.is_unspecified() || v.is_broadcast() || v.octets()[0] == 100 && (64..128).contains(&v.octets()[1]) || v.octets()[0] == 0,
        IpAddr::V6(v) => v.is_loopback() || v.is_unspecified() || (v.segments()[0] & 0xfe00) == 0xfc00 || (v.segments()[0] & 0xffc0) == 0xfe80
            || v.to_ipv4_mapped().map(|m| private(IpAddr::V4(m))).unwrap_or(false),
    }
}

/// An address on the open internet (not localhost, the home network, link-local or a bare name).
fn public_host(url: &str) -> Result<(), String> {
    let rest = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")).ok_or("Only web addresses (http / https).")?;
    let auth = rest.split(['/', '?', '#']).next().unwrap_or("");
    if auth.contains('@') { return Err("That address has a sign-in in it.".into()); }
    let host = if auth.starts_with('[') { auth.split(']').next().unwrap_or("").trim_start_matches('[') } else { auth.rsplit_once(':').map(|(h, _)| h).unwrap_or(auth) };
    if host.is_empty() || !host.contains('.') && !host.contains(':') { return Err("Not a web address.".into()); }
    let port = if url.starts_with("https") { 443 } else { 80 };
    let addrs: Vec<IpAddr> = (host, port).to_socket_addrs().map_err(|_| "Couldn't find that site.")?.map(|a| a.ip()).collect();
    if addrs.is_empty() { return Err("Couldn't find that site.".into()); }
    if addrs.into_iter().any(private) { return Err("Link cards only read sites on the internet.".into()); }
    Ok(())
}

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let low = tag.to_ascii_lowercase();
    let mut from = 0;
    while let Some(i) = low[from..].find(name) {
        let at = from + i;
        let before_ok = at == 0 || low.as_bytes()[at - 1].is_ascii_whitespace();
        let after = low[at + name.len()..].trim_start();
        if before_ok && after.starts_with('=') {
            let start = tag.len() - after.len() + 1;
            let v = tag[start..].trim_start();
            let skip = tag.len() - v.len();
            return match v.chars().next() {
                Some(q @ ('"' | '\'')) => tag[skip + 1..].split(q).next(),
                _ => v.split(|c: char| c.is_whitespace() || c == '>').next(),
            };
        }
        from = at + name.len();
    }
    None
}
fn unescape(s: &str) -> String {
    s.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ")
        .split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The card from a page's HTML (only the <head> part is looked at). `base` turns a relative picture address into a full one.
pub fn read_card(html: &str, base: &str) -> Card {
    let head = html.find("</head").map(|i| &html[..i]).unwrap_or(html);
    let mut c = Card::default();
    let mut title_tag = String::new();
    if let Some(i) = head.to_ascii_lowercase().find("<title") {
        if let Some(j) = head[i..].find('>') { title_tag = unescape(head[i + j + 1..].split('<').next().unwrap_or("")); }
    }
    for tag in head.split('<').filter(|t| t.len() > 5 && t[..5].eq_ignore_ascii_case("meta ")) {
        let key = attr(tag, "property").or_else(|| attr(tag, "name")).unwrap_or("").to_ascii_lowercase();
        let Some(v) = attr(tag, "content") else { continue };
        let v = unescape(v);
        match key.as_str() {
            "og:title" | "twitter:title" if c.title.is_empty() => c.title = v,
            "og:description" | "twitter:description" | "description" if c.text.is_empty() => c.text = v,
            "og:image" | "og:image:url" | "twitter:image" if c.image.is_empty() => c.image = v,
            "og:site_name" if c.site.is_empty() => c.site = v,
            _ => {}
        }
    }
    if c.title.is_empty() { c.title = title_tag; }
    if c.image.starts_with("//") { c.image = format!("https:{}", c.image); }
    else if c.image.starts_with('/') {
        let origin: String = base.splitn(4, '/').take(3).collect::<Vec<_>>().join("/");
        c.image = format!("{origin}{}", c.image);
    }
    if !c.image.starts_with("https://") { c.image.clear(); } // pictures only from https (the app's CSP)
    let cut = |s: &mut String, n: usize| if s.chars().count() > n { *s = s.chars().take(n).collect::<String>() + "…"; };
    cut(&mut c.title, 140); cut(&mut c.text, 300); cut(&mut c.site, 60);
    if c.site.is_empty() { c.site = base.split('/').nth(2).unwrap_or("").trim_start_matches("www.").to_string(); }
    c
}

#[tauri::command]
pub async fn link_card(url: String) -> Result<Card, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).redirects(0).user_agent("Mozilla/5.0 (Drift link card)")
            // The connection itself only goes to public addresses too (a name can point somewhere else the second time it is looked up).
            .resolver(|a: &str| -> std::io::Result<Vec<std::net::SocketAddr>> {
                let got: Vec<_> = a.to_socket_addrs()?.filter(|s| !private(s.ip())).collect();
                if got.is_empty() { Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "not public")) } else { Ok(got) }
            })
            .build();
        let mut at = url.trim().to_string();
        for _ in 0..5 {
            public_host(&at)?;
            let r = match agent.get(&at).call() {
                Ok(r) => r,
                Err(ureq::Error::Status(code, r)) if (300..400).contains(&code) => {
                    let to = r.header("location").ok_or("The site sent us nowhere.")?.to_string();
                    at = if to.starts_with("http") { to } else if to.starts_with('/') { format!("{}{to}", at.splitn(4, '/').take(3).collect::<Vec<_>>().join("/")) } else { return Err("The site sent us somewhere odd.".into()) };
                    continue;
                }
                Err(ureq::Error::Status(code, _)) => return Err(format!("The site said {code}.")),
                Err(_) => return Err("Couldn't reach that site.".into()),
            };
            let mut buf = Vec::new();
            r.into_reader().take(512 * 1024).read_to_end(&mut buf).map_err(|_| "Couldn't read that site.")?;
            return Ok(read_card(&String::from_utf8_lossy(&buf), &at));
        }
        Err("Too many redirects.".into())
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_open_graph() {
        let h = r#"<html><head><title>Plain</title><meta property="og:title" content="Big &amp; Bold"><meta name='description' content='Words here'>
            <meta content="/pic.png" property="og:image"><meta property="og:site_name" content="Site"></head><body><meta property="og:title" content="no"></body>"#;
        let c = read_card(h, "https://example.com/a/b");
        assert_eq!(c, Card { title: "Big & Bold".into(), text: "Words here".into(), image: "https://example.com/pic.png".into(), site: "Site".into() });
    }
    #[test]
    fn falls_back_to_title_and_host() {
        let c = read_card("<head><title> Hello\n world </title><meta property=og:image content=http://x.com/a.png></head>", "https://www.example.com/x");
        assert_eq!(c.title, "Hello world");
        assert_eq!(c.image, ""); // http pictures are dropped
        assert_eq!(c.site, "example.com");
    }
    #[test]
    fn refuses_home_addresses() {
        assert!(public_host("http://127.0.0.1/").is_err());
        assert!(public_host("http://192.168.1.5/x").is_err());
        assert!(public_host("http://localhost/").is_err());
        assert!(public_host("http://user@example.com/").is_err());
        assert!(public_host("file:///c:/x").is_err());
        assert!(public_host("http://[::1]/").is_err());
    }
}
