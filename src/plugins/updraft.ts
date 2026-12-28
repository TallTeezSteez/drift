// Updraft's connector, as used by the Updraft plugin, the Galaxy view and Updraft links ([[updraft:meeting/<id>|Title]]).
import { getSettings } from '../lib/settings';
import { localMcp } from './api';

export const UPDRAFT_PORT = 47821;
export const UPDRAFT_LINK = 'updraft:';

export interface UpdraftMeeting { id: string; title: string; startedAt: string | null; minutes: number }

/** The Updraft plugin is on and has its key. */
export function updraftReady(): boolean {
  const p = getSettings().plugins.updraft;
  return !!p?.enabled && !!p.config?.key;
}

function key(): string {
  const k = getSettings().plugins.updraft?.config?.key;
  if (!getSettings().plugins.updraft?.enabled || !k) throw new Error('Turn on the Updraft plugin and add its connector key in Settings > Plugins.');
  return k;
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA'); // 2026-11-10

export const updraftCall = {
  async meetings(limit = 50): Promise<UpdraftMeeting[]> {
    const res = await localMcp<any>(UPDRAFT_PORT, key(), 'list_recent_meetings', { limit });
    const list: any[] = Array.isArray(res) ? res : res?.meetings ?? [];
    return list.map((m) => ({ id: String(m.id), title: String(m.title ?? 'Meeting'), startedAt: m.startedAt ?? null, minutes: Number(m.minutes ?? 0) }));
  },
  async meetingNotes(id: string): Promise<{ title: string; text: string }> {
    const res = await localMcp<any>(UPDRAFT_PORT, key(), 'get_meeting_notes', { id });
    const text = typeof res === 'string' ? res : res?.text ?? res?.notes ?? JSON.stringify(res, null, 2);
    return { title: String(res?.title ?? 'Meeting'), text };
  },
  async recentDictations(limit = 10): Promise<{ time: string; text: string }[]> {
    const res = await localMcp<any>(UPDRAFT_PORT, key(), 'list_recent_dictations', { limit });
    const items: any[] = Array.isArray(res) ? res : res?.dictations ?? [];
    return items.map((d) => ({ time: String(d.time ?? d.at ?? ''), text: String(d.text ?? d) }));
  },
  /** Finds one dictation by its time (dictations have no id, so the time is the link). */
  async dictationAt(at: string): Promise<string | null> {
    const day = dayOf(at);
    const res = await localMcp<any>(UPDRAFT_PORT, key(), 'list_recent_dictations', { from: day, to: day, limit: 50 });
    const items: any[] = Array.isArray(res) ? res : res?.dictations ?? [];
    const hit = items.find((d) => d.time === at) ?? items.find((d) => Math.abs(new Date(d.time).getTime() - new Date(at).getTime()) < 1500);
    return hit ? String(hit.text) : null;
  },
};

export const meetingLink = (m: { id: string; title: string }) => `[[${UPDRAFT_LINK}meeting/${m.id}|${m.title.replace(/[\]|]/g, ' ')}]]`;
export const dictationLink = (time: string) => `[[${UPDRAFT_LINK}dictation/${encodeURIComponent(time)}|dictation]]`;
