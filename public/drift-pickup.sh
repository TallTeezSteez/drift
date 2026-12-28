#!/bin/bash
# Save to Drift: collects the pages you asked Claude to save and puts them in your Drift notes.
# Then it sends back the pages Claude saved (and Notes/Reference), so you can say "open my ... page" in any chat.
# Your other notes stay on your server. It only adds or updates pages Claude saved, and never deletes a page.
# There is always one page: when it is updated, the version before goes to that page's Version history in Drift first
# (.drift/updates, the newest 50 of each page). Runs every 5 minutes.

KEY="__KEY__"
SITE="__SITE__"
DRIFT="${DRIFT:-}"                                   # empty = find the Drift folder by itself
SHARES="${SHARES:-/mnt/user}"
export DRIFT

exec 9>/tmp/drift-pickup.lock
flock -n 9 || exit 0

if [ -z "$DRIFT" ]; then
  found=()
  for d in "$SHARES"/*/ "$SHARES"/*/*/; do
    [ -d "$d.drift" ] && [ -d "${d}Notes" ] && [ -d "$d.stfolder" ] && found+=("${d%/}")
  done
  if [ ${#found[@]} -ne 1 ]; then
    echo "Found ${#found[@]} Drift folders under $SHARES, needed exactly 1. Put the folder after DRIFT= at the top of this script."
    printf '  %s\n' "${found[@]}"
    exit 1
  fi
  DRIFT="${found[0]}"
fi
if [ ! -d "$DRIFT/Notes" ]; then echo "No Drift notes in: $DRIFT"; exit 1; fi

WORK=$(mktemp -d) || exit 1
trap 'rm -rf "$WORK"' EXIT
( umask 077; printf 'header = "x-drift-pickup: %s"\nheader = "content-type: application/json"\n' "$KEY" >"$WORK/curl" )
ask() { curl -fsS --max-time 60 -K "$WORK/curl" "$@"; }

if ! ask "$SITE/api/send" -o "$WORK/pages.json"; then echo "Could not reach the Drift site, or the key is old."; exit 1; fi

export WORK STATE="${STATE:-/tmp/drift-pickup.seen}"
cat >"$WORK/run.php" <<'PHP'
<?php
if (!function_exists('mb_strtolower')) { function mb_strtolower($s) { return strtolower($s); } }
$notes = getenv('DRIFT') . '/Notes';
$work = getenv('WORK');
$mode = $argv[1] ?? '';
// Only plain names get through: no "..", no hidden files, no slashes.
function okName($s) { return is_string($s) && $s !== '' && strlen($s) < 240 && $s[0] !== '.' && !preg_match('~[\\\\/:*?"<>|\x00-\x1f]~', $s); }
function own($p, $mode) { @chmod($p, $mode); @chown($p, 'nobody'); @chgrp($p, 'users'); }
function folder($base, $parts) {
  $d = $base;
  foreach ($parts as $x) {
    $have = null; // "hunting" and "Hunting" are one folder on Windows and Mac
    foreach (scandir($d) as $e) if (is_dir("$d/$e") && !is_link("$d/$e") && mb_strtolower($e) === mb_strtolower($x)) { $have = $e; break; }
    $d = "$d/" . ($have ?? $x);
    if (is_link($d)) return null;
    if (!is_dir($d)) { if (!mkdir($d, 0775)) return null; own($d, 0775); }
  }
  return $d;
}
function props($t) { return preg_match('~^---\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|$)~s', $t, $m) ? $m : null; }
function put($path, $text) {
  $tmp = dirname($path) . '/save-' . bin2hex(random_bytes(4)) . '.drift-tmp';
  if (file_put_contents($tmp, $text) !== strlen($text)) { @unlink($tmp); return false; }
  own($tmp, 0664);
  if (!rename($tmp, $path)) { @unlink($tmp); return false; }
  return true;
}
function stamp($text) { // adds the day it was saved to the page's properties
  $day = date('Y-m-d');
  $m = props($text);
  if (!$m) return "---\nsource: Claude\nsaved: $day\n---\n\n" . $text;
  $p = preg_match('~^saved:.*$~m', $m[1]) ? preg_replace('~^saved:.*$~m', "saved: $day", $m[1]) : rtrim($m[1]) . "\nsaved: $day";
  if (!preg_match('~^source:~m', $p)) $p .= "\nsource: Claude";
  return "---\n$p\n---\n" . substr($text, strlen($m[0]));
}
function words($text) { $m = props($text); return trim($m ? substr($text, strlen($m[0])) : $text); }
function version($text) { return hash('sha256', words($text)); }
function claudes($path, $text) { global $notes; $m = props($text); return ($m && preg_match('~^source:\s*Claude\s*$~m', $m[1])) || strpos($path, "$notes/Reference/") === 0; }
function pages() {
  global $notes;
  return new RecursiveIteratorIterator(new RecursiveCallbackFilterIterator(
    new RecursiveDirectoryIterator($notes, FilesystemIterator::SKIP_DOTS),
    function ($f) { return $f->getFilename()[0] !== '.' && !$f->isLink(); }));
}
/** Pages with this name that Claude saved (or that sit in Notes/Reference). Your own pages never match. */
function same($title) {
  global $notes;
  $out = []; $more = []; $want = mb_strtolower($title);
  foreach (pages() as $f) {
    $n = mb_strtolower($f->getFilename()); $p = $f->getPathname();
    if ($n === "$want.md") { if (claudes($p, file_get_contents($p))) $out[] = $p; }
    // "Title 2.md" is what Claude's page is called when you already had a "Title.md" of your own
    else if (preg_match('~^' . preg_quote($want, '~') . ' \d+\.md$~u', $n) && strpos($p, "$notes/Reference/") !== 0 && claudes($p, file_get_contents($p))) $more[] = $p;
  }
  return $out ?: $more;
}
/** The version before an update, where Drift's Version history finds it on every computer (src-tauri/src/history.rs). */
function keepOld($rel, $text) {
  $root = getenv('DRIFT') . '/.drift';
  if (is_link($root) || is_link("$root/updates")) return false;
  $d = $root;
  foreach (array_merge(['updates', 'Notes'], explode('/', $rel)) as $x) {
    $d .= "/$x";
    if (is_link($d)) return false;
    if (!is_dir($d)) { if (!mkdir($d, 0775)) return false; own($d, 0775); }
  }
  $stamp = gmdate('Ymd-His');
  for ($i = 1, $f = "$d/$stamp.md"; file_exists($f); ) $f = "$d/$stamp-" . ++$i . '.md';
  if (!put($f, $text)) return false;
  $all = array_values(array_filter(scandir($d), function ($n) { return preg_match('~^\d{8}-\d{6}(-\d+)?\.md$~', $n); }));
  natsort($all);
  foreach (array_slice(array_values($all), 0, max(0, count($all) - 50)) as $n) if ("$d/$n" !== $f) @unlink("$d/$n");
  return true;
}
function freeName($dir, $title) {
  $taken = array_map('mb_strtolower', scandir($dir));
  $name = "$title.md"; for ($i = 2; in_array(mb_strtolower($name), $taken, true); $i++) $name = "$title $i.md";
  return "$dir/$name";
}

if ($mode === 'shelf') { // what Claude may open again: only looks inside pages that changed since last time
  $was = json_decode((string)@file_get_contents(getenv('STATE')), true); $was = is_array($was) ? $was : [];
  $seen = []; $list = [];
  foreach (pages() as $f) {
    $p = $f->getPathname(); $rel = substr($p, strlen($notes) + 1);
    if (!preg_match('~\.md$~i', $rel) || $f->getSize() > 600000) continue;
    $mark = $f->getMTime() . '-' . $f->getSize();
    $v = $was['seen'][$rel] ?? null;
    if (!$v || $v[0] !== $mark) { $t = file_get_contents($p); if ($t === false) continue; $v = [$mark, claudes($p, $t) && preg_match('~~u', $t) ? version($t) : '']; }
    $seen[$rel] = $v;
    if ($v[1] !== '') $list[] = ['path' => $rel, 'version' => $v[1]];
  }
  $sum = md5(getenv('SITE_KEY') . json_encode($list));
  file_put_contents("$work/state.json", json_encode(['seen' => $seen, 'sum' => $sum]));
  if (($was['sum'] ?? '') === $sum) exit(0); // nothing changed
  file_put_contents("$work/list.json", json_encode(['action' => 'shelf', 'pages' => array_slice($list, 0, 500)]));
  exit(0);
}
if ($mode === 'bodies') { // one file for each page the site asked for
  $r = json_decode(file_get_contents("$work/need.json"), true);
  if (!is_array($r)) exit(1);
  if (!empty($r['again'])) exit(3);
  $n = 0;
  foreach ($r['need'] ?? [] as $rel) {
    $parts = is_string($rel) ? explode('/', $rel) : [''];
    if (count(array_filter($parts, 'okName')) !== count($parts) || !is_file("$notes/$rel")) continue;
    $t = file_get_contents("$notes/$rel");
    if ($t === false || !claudes("$notes/$rel", $t)) continue;
    $j = json_encode(['action' => 'page', 'path' => $rel, 'text' => $t]);
    if ($j !== false) file_put_contents(sprintf('%s/page-%04d.json', $work, $n++), $j);
  }
  exit(0);
}

$in = json_decode(file_get_contents(getenv('WORK') . '/pages.json'), true);
if (!is_array($in) || !isset($in['pages'])) { fwrite(STDERR, "The Drift site sent something odd.\n"); exit(1); }

$done = []; $bad = 0;
foreach ($in['pages'] as $p) {
  $id = (string)($p['id'] ?? ''); $title = $p['title'] ?? ''; $text = $p['body'] ?? '';
  $parts = explode('/', (string)($p['folder'] ?? ''));
  if (!ctype_digit($id) || !okName($title) || !is_string($text) || count($parts) > 3 || count(array_filter($parts, 'okName')) !== count($parts)) { fwrite(STDERR, "Skipped a page with a name that isn't allowed.\n"); $bad++; continue; }
  $rel = is_string($p['path'] ?? null) ? $p['path'] : ''; $at = [];
  if ($rel !== '') { // the page Claude had open, if it is still there
    $pp = explode('/', $rel);
    if (count(array_filter($pp, 'okName')) === count($pp) && is_file("$notes/$rel") && !is_link("$notes/$rel") && strpos((string)realpath("$notes/$rel"), realpath($notes) . '/') === 0 && claudes("$notes/$rel", file_get_contents("$notes/$rel"))) $at = ["$notes/$rel"];
  }
  if (!$at) $at = same($title);
  if (count($at) === 1) {
    $old = file_get_contents($at[0]);
    if ($old === false) { $bad++; continue; }
    if (words($old) !== words($text)) {
      if (!keepOld(substr($at[0], strlen($notes) + 1), $old)) { fwrite(STDERR, "Couldn't keep the version before of $title, so it was left alone.\n"); $bad++; continue; }
      $base = is_string($p['base'] ?? null) ? $p['base'] : '';
      // You typed in the page in the few minutes after Claude opened it: still one page, and a line on top says where your version is.
      $say = $base === version($old) ? '' : "> [!note] You changed this page while Claude was updating it. Your version is in this page's Version history.\n\n";
      $m = props($old); // tags and other properties you set stay
      if (!put($at[0], stamp(($m ? "---\n" . $m[1] . "\n---\n\n" : '') . $say . words($text) . "\n"))) { fwrite(STDERR, "Couldn't write $title.\n"); $bad++; continue; }
      echo "Updated: " . substr($at[0], strlen($notes) + 1) . ($say ? ' (you had changed it too: your version is in Version history)' : '') . "\n";
    }
  } else {
    $dir = folder($notes, $parts);
    if (!$dir) { fwrite(STDERR, "Couldn't make the folder for $title.\n"); $bad++; continue; }
    $new = freeName($dir, $title);
    if (!put($new, stamp($text))) { fwrite(STDERR, "Couldn't write $title.\n"); $bad++; continue; }
    echo "Saved: " . substr($new, strlen($notes) + 1) . "\n";
  }
  $done[] = $id;
}
file_put_contents(getenv('WORK') . '/got.json', json_encode(['action' => 'got', 'ids' => $done]));
if (!$done && !$bad) echo "Nothing waiting.\n";
exit($bad ? 2 : 0);
PHP
run() { php -d display_errors=stderr "$WORK/run.php" "$@"; }
run save
RESULT=$?

if [ -f "$WORK/got.json" ] && ! grep -q '"ids":\[\]' "$WORK/got.json"; then
  ask -X POST --data-binary @"$WORK/got.json" "$SITE/api/send" >/dev/null || { echo "Saved, but the Drift site didn't hear back. It will be checked again next time."; exit 1; }
fi

# The pages Claude may open again. Asks the site only when one of them changed.
export SITE_KEY="$SITE$KEY"
run shelf || exit 1
if [ -f "$WORK/list.json" ]; then
  ask -X POST --data-binary @"$WORK/list.json" "$SITE/api/send" -o "$WORK/need.json" || { echo "Could not send the page list. It tries again next time."; exit 1; }
  run bodies; B=$?
  [ $B -eq 3 ] && exit $RESULT
  [ $B -ne 0 ] && exit 1
  for f in "$WORK"/page-*.json; do
    [ -e "$f" ] || continue
    ask -X POST --data-binary @"$f" "$SITE/api/send" >/dev/null || { echo "Could not send a page. It tries again next time."; exit 1; }
  done
fi
( umask 077; cp "$WORK/state.json" "$STATE" )
exit $RESULT
