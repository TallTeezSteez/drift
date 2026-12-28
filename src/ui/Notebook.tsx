// Notebook looks: the small glass-book icon for the left menu and the big glass-book cover for the library.
import { BookOpen, Wrench, Layers, House, Target, Briefcase, Heart, Code, Star, Tent } from 'lucide-react';
import { SEC_COLORS, type NbIcon } from '../lib/notebooks';

const ICONS: Record<NbIcon, typeof BookOpen> = { book: BookOpen, wrench: Wrench, layers: Layers, house: House, target: Target, briefcase: Briefcase, heart: Heart, code: Code, star: Star, tent: Tent };

export function NbGlyph({ icon, size = 16 }: { icon: NbIcon; size?: number }) {
  const I = ICONS[icon] ?? BookOpen;
  return <I className="icon" style={{ width: size, height: size }} />;
}

/** The little glass book next to a notebook's name. */
export function NbMini({ color }: { color: string }) {
  return <span className="nbmini" style={{ ['--nb' as string]: `var(--${color})` }} aria-hidden="true" />;
}

/** The big glass book: glowing spine, icon tile, name, one dot per section. */
export function NbCover({ name, color, icon, sections, big }: { name: string; color: string; icon: NbIcon; sections: number; big?: boolean }) {
  // Two letters for the Monogram style: the first letter of the first two words, or the first two letters of a one-word name.
  const w = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    <div className={`nbcover${big ? ' big' : ''}`} style={{ ['--nb' as string]: `var(--${color})` }}>
      <span className="spine" />
      <span className="rings" />
      <span className="band" />
      <span className="tile"><NbGlyph icon={icon} size={big ? 28 : 24} /></span>
      <span className="mono">{w.length > 1 ? w.slice(0, 2).map((x) => x.charAt(0)).join('') : name.slice(0, 2)}</span>
      <div className="foot">
        <div className="nbname">{name}</div>
        <div className="dots">
          {Array.from({ length: Math.min(sections, 8) }, (_, i) => <span key={i} style={{ background: `var(--${SEC_COLORS[i % SEC_COLORS.length]})` }} />)}
        </div>
      </div>
    </div>
  );
}
