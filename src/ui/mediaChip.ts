// Audio clips and Updraft dictations show as a small chip with a waveform. An audio clip's bars come from the real
// sound and bounce while it plays; a dictation's bars sway gently while Drift is the window you're using
// (they rest when you switch apps, and for people who turn off motion in Windows/macOS).
// Plain DOM so the same chip works in notes, the markdown preview and docs.

export const AUDIO_EXT = ['mp3', 'm4a', 'wav', 'ogg', 'oga', 'webm', 'aac', 'flac', 'opus'];
export const isAudio = (path: string) => AUDIO_EXT.includes((/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? '').toLowerCase());

const BARS = 28;
const ICON_PLAY = '<svg viewBox="0 0 24 24" class="icon"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" class="icon"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>';
const ICON_MIC = '<svg viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

/** Fake but pleasant bar heights, the same every time for the same name. */
function seeded(name: string, n = BARS): number[] {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => { h = (h * 1103515245 + 12345) >>> 0; return 0.25 + (((h >>> 8) % 1000) / 1000) * 0.6 * (0.6 + 0.4 * Math.sin((i / n) * Math.PI)); });
}

/** Loudness of the clip in BARS slices (0.15 to 1), from the real audio. */
async function peaks(url: string): Promise<number[] | null> {
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const audio = await ctx.decodeAudioData(buf);
    void ctx.close();
    const data = audio.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / BARS));
    const out: number[] = [];
    for (let i = 0; i < BARS; i++) {
      let max = 0;
      for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 16) max = Math.max(max, Math.abs(data[j]));
      out.push(max);
    }
    const top = Math.max(...out, 0.01);
    return out.map((v) => 0.15 + 0.85 * (v / top));
  } catch { return null; }
}

function waveEl(heights: number[]): HTMLElement {
  const w = document.createElement('span');
  w.className = 'wave';
  heights.forEach((h, i) => {
    const b = document.createElement('i');
    b.style.setProperty('--h', String(h));
    b.style.animationDelay = `${(i % 7) * -0.13}s`;
    w.appendChild(b);
  });
  return w;
}

/** A playable audio clip. `load` returns a URL for the file (a blob: URL from the notes folder). */
export function audioChip(name: string, load: () => Promise<string>): HTMLElement {
  const el = document.createElement('span');
  el.className = 'mediachip audio';
  el.contentEditable = 'false';
  el.title = `${name} (click to play)`;
  const btn = document.createElement('button');
  btn.className = 'mc-play';
  btn.type = 'button';
  btn.innerHTML = ICON_PLAY;
  btn.title = 'Play';
  const label = document.createElement('span');
  label.className = 'mc-name';
  label.textContent = name;
  let wave = waveEl(seeded(name));
  const time = document.createElement('span');
  time.className = 'mc-time';
  time.textContent = '';
  el.append(btn, wave, label, time);

  let audio: HTMLAudioElement | null = null;
  let url: string | null = null;
  const ensure = async () => {
    if (audio) return audio;
    url = await load();
    audio = new Audio(url);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => { time.textContent = fmt(audio!.duration); });
    audio.addEventListener('timeupdate', () => {
      const a = audio!;
      time.textContent = `${fmt(a.currentTime)} / ${fmt(a.duration)}`;
      el.style.setProperty('--progress', String(a.duration ? a.currentTime / a.duration : 0));
    });
    audio.addEventListener('play', () => { el.classList.add('playing'); btn.innerHTML = ICON_PAUSE; btn.title = 'Pause'; });
    audio.addEventListener('pause', () => { el.classList.remove('playing'); btn.innerHTML = ICON_PLAY; btn.title = 'Play'; });
    audio.addEventListener('ended', () => { el.style.setProperty('--progress', '0'); });
    void peaks(url).then((p) => { if (p) { const nw = waveEl(p); wave.replaceWith(nw); wave = nw; } });
    return audio;
  };
  // Show the length and real waveform once it's on screen.
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); void ensure().catch(() => { el.classList.add('missing'); label.textContent = `${name} (file not found)`; }); } });
  setTimeout(() => io.observe(el), 0);
  const toggle = async (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const a = await ensure();
    if (a.paused) { document.querySelectorAll<HTMLElement>('.mediachip.playing').forEach((c) => c !== el && c.dispatchEvent(new Event('drift-stop'))); void a.play(); } else a.pause();
  };
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', toggle);
  wave.addEventListener('click', toggle);
  el.addEventListener('drift-stop', () => audio?.pause());
  return el;
}

/** An Updraft dictation: mic icon + swaying waveform; click opens the dictation. */
export function dictationChip(label: string, when: string, onOpen: () => void): HTMLElement {
  const el = document.createElement('span');
  el.className = 'mediachip dictation';
  el.contentEditable = 'false';
  el.title = 'Updraft dictation (click to open)';
  const icon = document.createElement('span');
  icon.className = 'mc-mic';
  icon.innerHTML = ICON_MIC;
  const name = document.createElement('span');
  name.className = 'mc-name';
  name.textContent = label === 'dictation' ? 'Dictation' : label;
  const time = document.createElement('span');
  time.className = 'mc-time';
  time.textContent = when;
  el.append(icon, waveEl(seeded(when || label, 12)), name, time);
  el.addEventListener('mousedown', (e) => e.preventDefault());
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onOpen(); });
  return el;
}

export function dictationTime(target: string): string {
  const at = decodeURIComponent(target.replace(/^updraft:dictation\//, ''));
  const d = new Date(at);
  return isNaN(+d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Animations only run while Drift is the active window. */
if (typeof window !== 'undefined') {
  const set = () => document.documentElement.classList.toggle('app-idle', document.hidden || !document.hasFocus());
  window.addEventListener('focus', set);
  window.addEventListener('blur', set);
  document.addEventListener('visibilitychange', set);
  setTimeout(set, 0);
}
