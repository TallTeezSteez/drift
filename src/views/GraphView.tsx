// Galaxy view: every note is a star, every link a beam of light. More links = bigger, brighter star.
// Drag to pan, scroll to zoom, drag a star to move it, click a star to open the note.
import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3-force';
import { AudioLines, Crosshair, LocateFixed, Search, Sparkles, Tag as TagIcon, Type } from 'lucide-react';
import { updraftCall } from '../plugins/updraft';

export interface GraphInput {
  files: { path: string; name: string; tags: string[] }[];
  links: Record<string, string[]>; // path -> linked paths
  tagColors: Record<string, string>;
  current: string | null;
  onOpen(path: string): void;
  onTag(tag: string): void;
  /** Updraft meetings as stars (orange). Dictations show only when a note links to one. */
  updraft?: { on: boolean; ready: boolean; toggle(): void };
  onOpenUpdraft?(target: string): void;
}

interface N extends SimulationNodeDatum { id: string; label: string; color: string; deg: number; r: number; tag?: boolean }
interface L { source: N; target: N; phase: number; speed: number }

const isMacUA = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const SECTION_COLOR: Record<string, string> = { Notes: '#CBA6F7', Docs: '#89B4FA', Files: '#94E2D5', Inbox: '#F9E2AF', 'updraft:meeting': '#FAB387', 'updraft:dictation': '#F5C2E7' };

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export default function GraphView(p: GraphInput) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [orphans, setOrphans] = useState(true);
  const [tagNodes, setTagNodes] = useState(false);
  const [labels, setLabels] = useState(true);
  const [local, setLocal] = useState(false);
  const [filter, setFilter] = useState('');
  const [meetings, setMeetings] = useState<{ path: string; name: string; tags: string[] }[]>([]);
  const [upErr, setUpErr] = useState<string | null>(null);
  const upOn = !!p.updraft?.on && !!p.updraft.ready;
  useEffect(() => {
    if (!upOn) { setMeetings([]); return; }
    let live = true;
    updraftCall.meetings(50)
      .then((m) => { if (live) { setUpErr(null); setMeetings(m.map((x) => ({ path: `updraft:meeting/${x.id}`, name: x.title, tags: [] }))); } })
      .catch((e) => { if (live) setUpErr(String((e as Error).message ?? e)); });
    return () => { live = false; };
  }, [upOn]);
  // Notes + (with Updraft on) meetings + dictations that a note links to.
  const files = useMemo(() => {
    if (!upOn) return p.files;
    const linkedDictations = [...new Set(Object.values(p.links).flat().filter((t) => t.startsWith('updraft:dictation/')))]
      .map((t) => { const at = decodeURIComponent(t.slice('updraft:dictation/'.length)); const d = new Date(at); return { path: t, name: `Dictation ${isNaN(+d) ? at : d.toLocaleDateString()}`, tags: [] }; });
    const meetingIds = new Set(meetings.map((m) => m.path));
    // A note can link to an older meeting that isn't in the recent list: still show it.
    const linkedMeetings = [...new Set(Object.values(p.links).flat().filter((t) => t.startsWith('updraft:meeting/') && !meetingIds.has(t)))]
      .map((t) => ({ path: t, name: 'Updraft meeting', tags: [] }));
    return [...p.files, ...meetings, ...linkedMeetings, ...linkedDictations];
  }, [p.files, p.links, meetings, upOn]);
  const cbs = useRef(p);
  cbs.current = p;

  const data = useMemo(() => {
    const deg: Record<string, number> = {};
    const pairs: [string, string][] = [];
    const known = new Set(files.map((f) => f.path));
    for (const [from, tos] of Object.entries(p.links)) for (const to of tos) {
      if (!known.has(from) || !known.has(to) || from === to) continue;
      pairs.push([from, to]);
      deg[from] = (deg[from] ?? 0) + 1;
      deg[to] = (deg[to] ?? 0) + 1;
    }
    if (tagNodes) for (const f of files) for (const t of f.tags) { pairs.push([f.path, `#${t}`]); deg[f.path] = (deg[f.path] ?? 0) + 1; deg[`#${t}`] = (deg[`#${t}`] ?? 0) + 1; }
    let keep = new Set<string>(files.map((f) => f.path));
    if (local && p.current) {
      keep = new Set([p.current]);
      for (let depth = 0; depth < 2; depth++) for (const [a, b] of pairs) { if (keep.has(a)) keep.add(b); else if (keep.has(b)) keep.add(a); }
    }
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    const nodes: N[] = files
      .filter((f) => keep.has(f.path) && (orphans || deg[f.path]) && words.every((w) => f.path.toLowerCase().includes(w)))
      .map((f) => {
        const d = deg[f.path] ?? 0;
        const color = f.tags[0] && p.tagColors[f.tags[0]] ? p.tagColors[f.tags[0]] : SECTION_COLOR[f.path.split('/')[0]] ?? '#B4BEFE';
        return { id: f.path, label: f.name.replace(/\.(md|ddoc|txt)$/i, ''), color, deg: d, r: 3.5 + Math.sqrt(d) * 2.6 };
      });
    if (tagNodes) for (const t of Object.keys(p.tagColors)) if (deg[`#${t}`] && (!local || keep.has(`#${t}`))) nodes.push({ id: `#${t}`, label: `#${t}`, color: p.tagColors[t], deg: deg[`#${t}`], r: 3 + Math.sqrt(deg[`#${t}`]) * 2, tag: true });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links: L[] = pairs.filter(([a, b]) => byId.has(a) && byId.has(b)).map(([a, b]) => ({ source: byId.get(a)!, target: byId.get(b)!, phase: Math.random(), speed: 0.0025 + Math.random() * 0.004 }));
    return { nodes, links };
  }, [files, p.links, p.tagColors, p.current, orphans, tagNodes, local, filter]);

  // Where every star was and where you were looking: kept when the filter or toggles change, so nothing jumps.
  const posRef = useRef(new Map<string, { x: number; y: number }>());
  const viewRef = useRef({ x: 0, y: 0, k: 1 });
  const fitted = useRef(false);

  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    let w = 0, h = 0, dpr = 1;
    const view = viewRef.current;
    const { nodes, links } = data;
    // Start where each star was last time; brand-new stars appear near a neighbour instead of the middle.
    let known = 0;
    for (const n of nodes) { const o = posRef.current.get(n.id); if (o) { n.x = o.x; n.y = o.y; known++; } }
    const neighbors = new Map<string, Set<string>>();
    for (const l of links) {
      if (!neighbors.has(l.source.id)) neighbors.set(l.source.id, new Set());
      if (!neighbors.has(l.target.id)) neighbors.set(l.target.id, new Set());
      neighbors.get(l.source.id)!.add(l.target.id);
      neighbors.get(l.target.id)!.add(l.source.id);
    }
    for (const n of nodes) if (n.x == null) {
      const nb = [...(neighbors.get(n.id) ?? [])].map((id) => posRef.current.get(id)).find(Boolean);
      if (nb) { n.x = nb.x + (Math.random() - 0.5) * 40; n.y = nb.y + (Math.random() - 0.5) * 40; }
    }
    const sim: Simulation<N, undefined> = forceSimulation(nodes)
      .force('charge', forceManyBody<N>().strength((n) => -60 - n.r * 12))
      .force('link', forceLink<N, any>(links as any).distance(70).strength(0.35))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.04))
      .force('y', forceY(0).strength(0.04))
      .force('collide', forceCollide<N>((n) => n.r + 6))
      .alphaDecay(0.02);
    if (nodes.length && known / nodes.length > 0.7) sim.alpha(0.25);

    // ---- Pre-drawn pieces (drawing them every frame is what made it slow on a Retina screen) ----
    const sprites = new Map<string, HTMLCanvasElement>();
    const glow = (color: string) => {
      let c = sprites.get(color);
      if (c) return c;
      c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, hexA(color, 0.9)); r.addColorStop(0.18, hexA(color, 0.45)); r.addColorStop(0.45, hexA(color, 0.12)); r.addColorStop(1, hexA(color, 0));
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      sprites.set(color, c); return c;
    };
    const flare = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      for (const [x0, y0, x1, y1] of [[0, 64, 128, 64], [64, 0, 64, 128]]) {
        const lg = g.createLinearGradient(x0, y0, x1, y1);
        lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lg;
        if (y0 === y1) g.fillRect(0, 63, 128, 2); else g.fillRect(63, 0, 2, 128);
      }
      return c;
    })();
    const sky = document.createElement('canvas');
    const dust = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.1 + 0.2, t: Math.random() * Math.PI * 2, d: Math.random() * 0.6 + 0.1, big: Math.random() < 0.05 }));
    const nebulae = [
      { x: 0.25, y: 0.3, r: 0.55, c: '#CBA6F7' }, { x: 0.78, y: 0.65, r: 0.5, c: '#89B4FA' },
      { x: 0.55, y: 0.15, r: 0.35, c: '#F5C2E7' }, { x: 0.15, y: 0.85, r: 0.4, c: '#94E2D5' },
    ];
    const paintSky = () => {
      sky.width = Math.max(1, Math.round(w * dpr)); sky.height = Math.max(1, Math.round(h * dpr));
      const g = sky.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.8);
      bg.addColorStop(0, '#1e1e2e'); bg.addColorStop(0.55, '#181825'); bg.addColorStop(1, '#11111b');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      for (const nb of nebulae) {
        const R = nb.r * Math.max(w, h);
        const rg = g.createRadialGradient(nb.x * w, nb.y * h, 0, nb.x * w, nb.y * h, R);
        rg.addColorStop(0, hexA(nb.c, 0.16)); rg.addColorStop(0.5, hexA(nb.c, 0.06)); rg.addColorStop(1, hexA(nb.c, 0));
        g.fillStyle = rg; g.fillRect(0, 0, w, h);
      }
      g.globalCompositeOperation = 'source-over';
      const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = vg; g.fillRect(0, 0, w, h);
    };

    let hover: N | null = null;
    let drag: { n: N | null; sx: number; sy: number; vx: number; vy: number; moved: boolean; id: number } | null = null;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; k: number } | null = null;
    let raf = 0;
    let t = 0;
    let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
      paintSky();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const toWorld = (mx: number, my: number) => ({ x: (mx - w / 2 - view.x) / view.k, y: (my - h / 2 - view.y) / view.k });
    const hit = (mx: number, my: number) => {
      const p0 = toWorld(mx, my);
      let best: N | null = null, bd = Infinity;
      for (const n of nodes) { const d = Math.hypot((n.x ?? 0) - p0.x, (n.y ?? 0) - p0.y); if (d < Math.max(n.r + 6, 12 / view.k) && d < bd) { best = n; bd = d; } }
      return best;
    };

    // First open: once the stars settle, zoom so they fill the screen nicely.
    const fit = () => {
      if (!nodes.length || !w || !h) return;
      const xs = nodes.map((n) => n.x ?? 0), ys = nodes.map((n) => n.y ?? 0);
      const bw = Math.max(80, Math.max(...xs) - Math.min(...xs)), bh = Math.max(80, Math.max(...ys) - Math.min(...ys));
      view.k = Math.max(0.3, Math.min(2.2, Math.min((w * 0.6) / bw, (h * 0.6) / bh)));
      view.x = -((Math.max(...xs) + Math.min(...xs)) / 2) * view.k;
      view.y = -((Math.max(...ys) + Math.min(...ys)) / 2) * view.k;
    };
    const draw = () => {
      t += 1;
      if (!fitted.current && t > 45 && !drag) { fitted.current = true; fit(); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(sky, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // twinkling dust, slower layers move less (depth)
      ctx.globalCompositeOperation = 'lighter';
      for (const s of dust) {
        const a = 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(t * 0.025 + s.t));
        const x = ((s.x * w + view.x * s.d * 0.3) % w + w) % w, y = ((s.y * h + view.y * s.d * 0.3) % h + h) % h;
        ctx.fillStyle = `rgba(205,214,244,${a})`;
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, Math.PI * 2); ctx.fill();
        if (s.big && !calm) { const fl = 10 + 8 * Math.sin(t * 0.03 + s.t); ctx.globalAlpha = a * 0.8; ctx.drawImage(flare, x - fl / 2, y - fl / 2, fl, fl); ctx.globalAlpha = 1; }
      }
      // a shooting star now and then
      if (!calm) {
        if (!shoot && Math.random() < 0.003) { const fromLeft = Math.random() < 0.5; shoot = { x: fromLeft ? -20 : w + 20, y: Math.random() * h * 0.5, vx: (fromLeft ? 1 : -1) * (7 + Math.random() * 4), vy: 2 + Math.random() * 2, life: 1 }; }
        if (shoot) {
          const tail = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 12, shoot.y - shoot.vy * 12);
          tail.addColorStop(0, `rgba(255,255,255,${0.9 * shoot.life})`); tail.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = tail; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - shoot.vx * 12, shoot.y - shoot.vy * 12); ctx.stroke();
          shoot.x += shoot.vx; shoot.y += shoot.vy; shoot.life -= 0.012;
          if (shoot.life <= 0 || shoot.x < -200 || shoot.x > w + 200 || shoot.y > h + 50) shoot = null;
        }
      }
      ctx.save();
      ctx.translate(w / 2 + view.x, h / 2 + view.y);
      ctx.scale(view.k, view.k);
      const focus = hover ? neighbors.get(hover.id) ?? new Set() : null;
      const lit = (n: N) => !hover || n === hover || focus!.has(n.id) || n.id === cbs.current.current;
      const sk = Math.sqrt(view.k);
      // beams
      const comets = !calm && links.length < 900;
      for (const l of links) {
        const a = l.source, b = l.target;
        const on = !hover || a === hover || b === hover;
        ctx.strokeStyle = hexA(on ? b.color : '#6c7086', on ? (hover ? 0.65 : 0.38) : 0.05);
        ctx.lineWidth = (on && hover ? 1.8 : 1) / sk;
        ctx.beginPath(); ctx.moveTo(a.x!, a.y!); ctx.lineTo(b.x!, b.y!); ctx.stroke();
        if (on && comets) {
          l.phase = (l.phase + l.speed * (hover ? 2 : 1)) % 1;
          const x = a.x! + (b.x! - a.x!) * l.phase, y = a.y! + (b.y! - a.y!) * l.phase;
          const s = 14 / sk;
          ctx.drawImage(glow(b.color), x - s / 2, y - s / 2, s, s);
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath(); ctx.arc(x, y, 1.1 / sk, 0, Math.PI * 2); ctx.fill();
        }
      }
      // stars (notes)
      for (const n of nodes) {
        const on = lit(n);
        const pulse = calm ? 1 : 1 + Math.sin(t * 0.04 + n.r) * 0.08 * Math.min(1, n.deg / 4);
        const r = n.r * pulse;
        const halo = r * (9 + Math.min(8, n.deg * 1.2)) * (n === hover ? 1.4 : 1);
        ctx.globalAlpha = on ? Math.min(1, 0.7 + n.deg * 0.06) : 0.08;
        ctx.drawImage(glow(n.color), n.x! - halo / 2, n.y! - halo / 2, halo, halo);
        ctx.globalAlpha = 1;
        ctx.fillStyle = hexA(n.color, on ? 0.95 : 0.2);
        ctx.beginPath(); ctx.arc(n.x!, n.y!, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = on ? (n.tag ? hexA(n.color, 0.9) : 'rgba(255,255,255,0.95)') : hexA(n.color, 0.25);
        ctx.beginPath(); ctx.arc(n.x!, n.y!, r * 0.38, 0, Math.PI * 2); ctx.fill();
        // well-linked stars sparkle
        if (on && (n.deg >= 3 || n === hover) && !calm) {
          const fl = r * (5 + 1.5 * Math.sin(t * 0.05 + n.r * 3));
          ctx.save(); ctx.translate(n.x!, n.y!); ctx.rotate(Math.PI / 4 * Math.sin(t * 0.004 + n.r));
          ctx.globalAlpha = 0.75; ctx.drawImage(flare, -fl / 2, -fl / 2, fl, fl); ctx.restore(); ctx.globalAlpha = 1;
        }
        if (n.id === cbs.current.current || n === hover) {
          ctx.strokeStyle = n === hover ? hexA(n.color, 0.9) : 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5 / view.k;
          ctx.setLineDash(n === hover ? [] : [3 / view.k, 3 / view.k]);
          ctx.beginPath(); ctx.arc(n.x!, n.y!, r + 5 + (n === hover ? Math.sin(t * 0.1) : 0), 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      // labels with a soft shadow so they read on the glow
      if (labels) {
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(17,17,27,0.9)'; ctx.shadowBlur = 6;
        for (const n of nodes) {
          const show = n === hover || (focus?.has(n.id) ?? false) || view.k > 1.3 || n.deg >= 3 || nodes.length < 40;
          if (!show) continue;
          const fs = Math.max(10, 11 + Math.min(4, n.deg * 0.5)) / sk;
          ctx.font = `${n === hover ? 600 : 500} ${fs}px 'IBM Plex Sans', system-ui, sans-serif`;
          ctx.fillStyle = lit(n) ? 'rgba(205,214,244,0.95)' : 'rgba(205,214,244,0.15)';
          ctx.fillText(n.label, n.x!, n.y! + n.r + fs + 3);
        }
        ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
      }
      ctx.restore();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const pos = (e: { clientX: number; clientY: number }) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const zoomAt = (mx: number, my: number, k: number) => {
      const before = toWorld(mx, my);
      view.k = Math.max(0.15, Math.min(5, k));
      view.x = mx - w / 2 - before.x * view.k;
      view.y = my - h / 2 - before.y * view.k;
    };
    const down = (e: PointerEvent) => {
      const m = pos(e);
      fitted.current = true;
      pts.set(e.pointerId, m);
      cv.setPointerCapture?.(e.pointerId);
      if (pts.size === 2) {
        const [p1, p2] = [...pts.values()];
        pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), k: view.k };
        if (drag?.n) { drag.n.fx = null; drag.n.fy = null; sim.alphaTarget(0); }
        drag = null; return;
      }
      const n = hit(m.x, m.y);
      drag = { n, sx: m.x, sy: m.y, vx: view.x, vy: view.y, moved: false, id: e.pointerId };
      if (n) { n.fx = n.x; n.fy = n.y; sim.alphaTarget(0.25).restart(); }
      cv.style.cursor = n ? 'grabbing' : 'grabbing';
    };
    const move = (e: PointerEvent) => {
      const m = pos(e);
      if (pts.has(e.pointerId)) pts.set(e.pointerId, m);
      if (pinch && pts.size === 2) {
        const [p1, p2] = [...pts.values()];
        zoomAt((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, pinch.k * Math.hypot(p1.x - p2.x, p1.y - p2.y) / Math.max(1, pinch.d));
        return;
      }
      if (drag && drag.id === e.pointerId) {
        if (Math.hypot(m.x - drag.sx, m.y - drag.sy) > 4) drag.moved = true;
        if (drag.n) { const wp = toWorld(m.x, m.y); drag.n.fx = wp.x; drag.n.fy = wp.y; }
        else { view.x = drag.vx + (m.x - drag.sx); view.y = drag.vy + (m.y - drag.sy); }
      } else if (!drag && e.target === cv) {
        hover = hit(m.x, m.y);
        cv.style.cursor = hover ? 'pointer' : 'grab';
      }
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.n) {
        if (!drag.moved) { const id = drag.n.id; if (id.startsWith('#')) cbs.current.onTag(id.slice(1)); else if (id.startsWith('updraft:')) cbs.current.onOpenUpdraft?.(id); else cbs.current.onOpen(id); }
        drag.n.fx = null; drag.n.fy = null; sim.alphaTarget(0);
      }
      drag = null;
      cv.style.cursor = hover ? 'pointer' : 'grab';
    };
    const leave = () => { if (!drag) hover = null; };
    // Mouse wheel zooms. On a Mac trackpad, two fingers move around and pinching zooms (like Maps).
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      fitted.current = true;
      const m = pos(e);
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
      const dx = e.deltaX * px, dy = e.deltaY * px;
      const trackpad = !e.ctrlKey && (mac || dx !== 0 || (Math.abs(dy) < 50 && !Number.isInteger(dy / 4)));
      if (trackpad) { view.x -= dx; view.y -= dy; return; }
      zoomAt(m.x, m.y, view.k * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', leave);
    cv.addEventListener('wheel', wheel, { passive: false });
    return () => {
      for (const n of nodes) if (n.x != null) posRef.current.set(n.id, { x: n.x, y: n.y! });
      cancelAnimationFrame(raf);
      sim.stop();
      ro.disconnect();
      cv.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      cv.removeEventListener('pointerleave', leave);
      cv.removeEventListener('wheel', wheel);
    };
  }, [data, labels]);

  const recenter = () => { fitted.current = false; };
  const linkCount = data.links.length;
  return (
    <div className="graph">
      <canvas ref={canvas} />
      <div className="graphbar">
        <div className="searchbox small"><Search className="icon" /><input value={filter} placeholder="Filter" onChange={(e) => setFilter(e.target.value)} /></div>
        <button className={`chipbtn${local ? ' on' : ''}`} disabled={!p.current} onClick={() => setLocal((v) => !v)} title="Only the open note and what links to it"><Crosshair className="icon" />This note</button>
        <button className={`chipbtn${tagNodes ? ' on' : ''}`} onClick={() => setTagNodes((v) => !v)}><TagIcon className="icon" />Tags</button>
        <button className={`chipbtn${orphans ? ' on' : ''}`} onClick={() => setOrphans((v) => !v)} title="Notes with no links"><Sparkles className="icon" />Lone stars</button>
        <button className={`chipbtn${labels ? ' on' : ''}`} onClick={() => setLabels((v) => !v)}><Type className="icon" />Names</button>
        <button className="chipbtn" onClick={recenter} title="Fit every star on screen"><LocateFixed className="icon" />Fit</button>
        {p.updraft && (
          <button className={`chipbtn${upOn ? ' on' : ''}`} onClick={p.updraft.toggle}
            title={!p.updraft.ready ? 'Turn on the Updraft plugin (Settings > Plugins) to show your Updraft meetings' : upErr ?? 'Show Updraft meetings, and dictations your notes link to'}>
            <AudioLines className="icon" />Updraft{upOn && upErr ? ' (not running?)' : ''}
          </button>
        )}
      </div>
      <div className="graphinfo">{data.nodes.length} notes · {linkCount} links · {isMacUA ? 'pinch to zoom, two fingers to move' : 'scroll to zoom, drag to move'}, click a star to open</div>
      {!linkCount && <div className="graphempty">No links yet. In a note, type <kbd>[[</kbd> and pick another note to connect them.</div>}
    </div>
  );
}
