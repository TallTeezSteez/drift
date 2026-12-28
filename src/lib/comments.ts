// Comments on docs: threads with replies, kept inside the .ddoc file (and shared live when the doc is shared).
// A thread can point at some text (a highlight in the doc) or be about the whole doc.

export interface CommentMsg { id: string; author: string; color: string; text: string; at: number; mentions: string[] }
export interface Thread { id: string; quote: string; resolved?: boolean; created: number; msgs: CommentMsg[] }

export const cid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function cleanThreads(v: unknown): Thread[] {
  if (!Array.isArray(v)) return [];
  return v.filter((t) => t && typeof t.id === 'string' && Array.isArray(t.msgs)).map((t) => ({
    id: t.id, quote: String(t.quote ?? ''), resolved: !!t.resolved, created: Number(t.created) || Date.now(),
    msgs: t.msgs.filter((m: CommentMsg) => m && typeof m.text === 'string').map((m: CommentMsg) => ({
      id: String(m.id ?? cid()), author: String(m.author ?? 'Someone'), color: String(m.color ?? '#89B4FA'), text: m.text, at: Number(m.at) || Date.now(),
      mentions: Array.isArray(m.mentions) ? m.mentions.map(String) : [],
    })),
  }));
}

/** Names written as @Name in a message, matched against the people Drift knows (longest names first). */
export function findMentions(text: string, people: string[]): string[] {
  const out = new Set<string>();
  const sorted = [...people].sort((a, b) => b.length - a.length);
  for (const m of text.matchAll(/@([^\s@][^@\n]*)/g)) {
    const after = m[1].toLowerCase();
    const hit = sorted.find((p) => after.startsWith(p.toLowerCase()));
    if (hit) out.add(hit);
  }
  return [...out];
}

export const mentionsMe = (m: CommentMsg, me: string) => !!me && m.author.toLowerCase() !== me.toLowerCase() && m.mentions.some((x) => x.toLowerCase() === me.toLowerCase());

export function timeAgo(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
