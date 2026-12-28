# Makes the key that signs Drift's updates and gives it to GitHub, so the Release button works. Run it once, on Windows.
# Needs Node.js and GitHub's own tool (gh), signed in. The key and password are never shown, and no existing file is touched.
# Your own copy of Drift: run it from a saved file with  -Repo you/drift
param([string]$Repo = 'TallTeezSteez/drift')
& {
  function Stop-Here($why) { Write-Host "`nSTOPPED: $why`n" -ForegroundColor Red }

  if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Stop-Here "GitHub's tool (gh) isn't on this computer."; return }
  if (-not (Get-Command npx.cmd -ErrorAction SilentlyContinue)) { Stop-Here "Node.js isn't on this computer."; return }
  gh auth status --hostname github.com | Out-Null
  if ($LASTEXITCODE -ne 0) { Stop-Here "this computer isn't signed in to GitHub. Type  gh auth login  and follow it, then run this again."; return }

  $dir = Join-Path $HOME '.tauri'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $n = 1
  do { $key = Join-Path $dir "drift-update-$n.key"; $n++ } while ((Test-Path $key) -or (Test-Path "$key.pub"))

  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $pass = -join ($bytes | ForEach-Object { $_.ToString('x2') })

  Write-Host 'Making the key (this can take a minute)...'
  npx.cmd --yes '@tauri-apps/cli@2' signer generate --ci -p $pass -w $key | Out-Null
  if (-not (Test-Path $key) -or -not (Test-Path "$key.pub")) { Stop-Here "the key wasn't made."; return }

  Write-Host 'Giving it to GitHub...'
  $give = [ordered]@{
    TAURI_SIGNING_PRIVATE_KEY          = (Get-Content $key -Raw).Trim()
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $pass
    DRIFT_PUBKEY                       = (Get-Content "$key.pub" -Raw).Trim()
  }
  foreach ($name in $give.Keys) {
    $give[$name] | gh secret set $name --repo $Repo
    if ($LASTEXITCODE -ne 0) { Stop-Here "GitHub didn't take $name."; return }
  }

  Set-Clipboard $pass
  Write-Host "`nALL DONE. GitHub has the key." -ForegroundColor Green
  Write-Host "The password is copied. Paste it into your password manager as 'Drift update key'."
}
