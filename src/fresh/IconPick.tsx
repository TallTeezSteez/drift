// The page icon picker: a small grid of emoji, opened from "Add icon" or a page's icon (src/editors/pageTools.ts).
// The pick is saved as `icon:` in the page's front matter. Loaded only when it opens.
import { useEffect, useRef, useState } from 'react';

const GROUPS: [string, string][] = [
  ['Work', '🔧 🛠️ 🪛 🔩 ⚙️ 🧰 🪜 🔥 ❄️ 🌡️ 💨 🌬️ ⚡ 🔌 💡 🏠 🏡 🏗️ 🚚 🛻 📐 📏 🧯 🧪 🦺 👷 📦 🏭 🧾 💵'],
  ['Notes', '📝 📋 📌 📎 🗂️ 📁 📂 🗒️ 📓 📔 📒 📕 📗 📘 📙 📚 🔖 🏷️ ✏️ 🖊️ 🗃️ 🗄️ 📅 📆 🗓️ ⏰ ⏳ ✅ ☑️ ❗'],
  ['Ideas', '💭 💬 🧠 🎯 🚀 ⭐ 🌟 ✨ 🔍 🔑 🧭 🗺️ 📈 📊 📉 🏆 🎨 🧩 🎲 🎮 🎬 🎵 📷 🖥️ 💻 📱 ⌨️ 🖱️ 🤖 🧮'],
  ['Life', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 😀 😎 🤔 🙌 👍 💪 🙏 🐶 🐕 🐾 🐱 🦌 🐻 🎣 🏹 🏕️ ⛺ 🌲 🏔️ ☀️ 🌙 🌧️'],
  ['Home', '🍳 🍽️ ☕ 🍔 🍕 🥗 🛒 🧺 🧹 🛏️ 🛋️ 🚿 🪴 🌱 🌻 🎁 🎉 🎂 👶 💍 ✈️ 🚗 🏖️ ⛽ 💰 🏦 💳 📮 🔒 🔓'],
];

export default function IconPick({ x, y, current, onPick, onClose }: { x: number; y: number; current: string; onPick(icon: string | null): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState('');
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', out, true);
    window.addEventListener('keydown', esc, true);
    box.current?.querySelector<HTMLButtonElement>('button[data-e]')?.focus();
    return () => { document.removeEventListener('mousedown', out, true); window.removeEventListener('keydown', esc, true); };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 336), top = Math.min(y, window.innerHeight - 380);
  // One emoji (or a short mark) typed or pasted in the box.
  const typed = [...own.trim()].slice(0, 4).join('');
  return (
    <div ref={box} className="f-iconpick" role="dialog" aria-label="Page icon" style={{ left, top }}>
      <div className="f-iconhead">
        <input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Type or paste an emoji" aria-label="Your own icon"
          onKeyDown={(e) => { if (e.key === 'Enter' && typed) onPick(typed); }} />
        {current && <button className="f-iconrm" onClick={() => onPick(null)}>Remove</button>}
      </div>
      <div className="f-icongrid">
        {GROUPS.map(([name, list]) => (
          <section key={name}><h3>{name}</h3>
            <div>{list.split(' ').map((e) => <button key={e} data-e={e} className={e === current ? 'on' : ''} title={e} onClick={() => onPick(e)}>{e}</button>)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
