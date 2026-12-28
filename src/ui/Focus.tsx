// Focus mode overlay (lazy, only while Focus mode is on): the quiet info corner, the session goal line,
// and Esc to leave. Hiding the app around the page is one style rule on <html data-focus> (app.css, "Focus mode").
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../lib/settings';
import { toast } from './store';

interface Props {
  path: string;
  words: number;
  onExit(): void;
}

const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function FocusOverlay({ path, words, onExit }: Props) {
  const s = useSettings();
  const start = useRef<Record<string, number>>({});
  const last = useRef<Record<string, number>>({});
  if (start.current[path] === undefined) start.current[path] = words;
  last.current[path] = words;
  // Words this session: every page you write in while Focus mode is on counts.
  const session = Object.entries(start.current).reduce((n, [p, w]) => n + Math.max(0, (last.current[p] ?? w) - w), 0);
  const began = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const [shown, setShown] = useState(true);
  const hideT = useRef(0);
  const cheered = useRef(false);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 15000);
    const show = () => {
      setShown(true);
      window.clearTimeout(hideT.current);
      hideT.current = window.setTimeout(() => setShown(false), 2500);
    };
    const hide = (e: KeyboardEvent) => {
      // Esc leaves, unless something smaller should take it first: a dialog or menu, a gray suggestion, a find box.
      if (e.key === 'Escape') {
        const t = e.target as HTMLElement | null;
        if (!document.querySelector('.scrim, .menu, .cm-ghost') && !(window as { driftPresenting?: boolean }).driftPresenting && !t?.matches?.('input, textarea, select')) { e.preventDefault(); e.stopPropagation(); onExit(); }
        return;
      }
      window.clearTimeout(hideT.current);
      setShown(false);
    };
    show();
    window.addEventListener('mousemove', show);
    window.addEventListener('keydown', hide, true);
    return () => { window.clearInterval(tick); window.clearTimeout(hideT.current); window.removeEventListener('mousemove', show); window.removeEventListener('keydown', hide, true); };
  }, [onExit]);

  const goal = s.focusGoal && s.focusGoal.n > 0 ? s.focusGoal : null;
  const mins = (now - began.current) / 60000;
  const done = goal ? Math.min(1, (goal.kind === 'words' ? session : mins) / goal.n) : 0;
  useEffect(() => {
    if (goal && done >= 1 && !cheered.current) { cheered.current = true; toast(goal.kind === 'words' ? `Goal hit: ${goal.n.toLocaleString()} words. Nice work.` : `Goal hit: ${goal.n} minutes of writing. Nice work.`); }
  }, [done, goal]);

  return (
    <>
      {s.focusInfo !== false && (
        <div className={`focusinfo${shown ? ' on' : ''}`} aria-live="off">
          <span>{words.toLocaleString()} words</span>
          <span>+{session.toLocaleString()} this session</span>
          <span>{clock()}</span>
          {goal && <span>{goal.kind === 'words' ? `${Math.min(session, goal.n).toLocaleString()} / ${goal.n.toLocaleString()} words` : `${Math.floor(Math.min(mins, goal.n))} / ${goal.n} min`}</span>}
        </div>
      )}
      <button className={`focusexit${shown ? ' on' : ''}`} title="Leave Focus mode (Esc or F11)" onClick={onExit}>Exit focus</button>
      {goal && <div className="focusgoal" style={{ transform: `scaleX(${done})` }} />}
    </>
  );
}
