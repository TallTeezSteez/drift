// Check for updates (Settings > About). Builds come from this repo's own releases on GitHub; the updater plugin checks the signature against the key built into the app.
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const UPDATE_URL: &str = "https://github.com/TallTeezSteez/drift/releases/latest/download/latest.json";

/// The update found by the last check, waiting for "Install and restart".
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(serde::Serialize)]
pub struct Found {
    version: String,
    notes: String,
}

#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, Pending>, channel: String) -> Result<Option<Found>, String> {
    let _ = channel; // one channel since Nov 2026; older settings may still send "test"
    let updater = app
        .updater_builder()
        .endpoints(vec![tauri::Url::parse(UPDATE_URL).map_err(|e| e.to_string())?])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?;
    let found = updater.check().await.map_err(|e| e.to_string())?;
    let out = found.as_ref().map(|u| Found { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() });
    *pending.0.lock().unwrap() = found;
    Ok(out)
}

#[tauri::command]
pub async fn update_install(pending: State<'_, Pending>) -> Result<(), String> {
    let update = pending.0.lock().unwrap().take().ok_or("Check for updates first.")?;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())
}
