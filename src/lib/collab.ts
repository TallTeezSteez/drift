// Live sharing: two (or more) people edit the same note or doc at once. Built on Yjs, the same engine many
// collaborative editors use. Edits go through Drift's small relay on the home server (server/relay). Each person's
// Drift still saves the note as a plain file in their own notes folder, so nothing is locked in a cloud.
// This module is loaded only when sharing is used.
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { keymap } from '@codemirror/view';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import type { Schema } from '@tiptap/pm/model';
import type { Extension } from '@codemirror/state';
import type { Extension as TiptapExtension } from '@tiptap/core';

export interface Invite { s: string; k: string; r: string; t?: string } // server, key, room, title

export interface Peer { id: number; name: string; color: string }

export interface Session {
  room: string;
  kind: 'md' | 'txt' | 'ddoc';
  ydoc: Y.Doc;
  provider: WebsocketProvider;
  /** For notes and text files: plug into CodeMirror. */
  cmExtension(): Extension;
  /** For docs: plug into TipTap. `seed` = this person's copy fills an empty room. */
  tiptap(): { extensions: TiptapExtension[]; seed: boolean; fill(schema: Schema, json: unknown): void };
  ytext: Y.Text;
  peers(): Peer[];
  onPeers(cb: (p: Peer[]) => void): () => void;
  title(): string | null;
  /** Comments on a shared doc travel with it (as JSON in the room). */
  comments(): unknown;
  setComments(threads: unknown): void;
  onComments(cb: (threads: unknown) => void): () => void;
  /** A doc's other parts (page setup, drawings, tags, properties) travel the same way. */
  extra(): unknown;
  setExtra(v: unknown): void;
  onExtra(cb: (v: unknown) => void): () => void;
  /** Shared spaces: of everyone in this document, is this the computer that sends it to the server? Always exactly one. */
  lead(): boolean;
  destroy(): void;
}

const ROOM_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newRoom(): string {
  const part = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ROOM_CHARS[b % ROOM_CHARS.length]).join('');
  return `drift-${part()}-${part()}-${part()}`;
}

/** One line to send the other person. Pasting it in "Join a shared note" is all they need. */
export function inviteText(inv: Invite): string {
  return `drift-share:${btoa(unescape(encodeURIComponent(JSON.stringify(inv))))}`;
}
export function readInvite(text: string): Invite | null {
  const m = /drift-share:([A-Za-z0-9+/=]+)/.exec(text.trim());
  if (!m) return null;
  try {
    const v = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    return v && typeof v.s === 'string' && typeof v.r === 'string' ? v : null;
  } catch { return null; }
}

/**
 * Connects to a room and waits until it has caught up. `local` is this person's copy (text for notes, nothing for
 * docs: the doc editor fills it): it fills the room only if the room is empty.
 */
export async function join(opts: {
  server: string; key: string; room: string; name: string; color: string;
  /** Left out when joining someone else's share: the room says what it is. */
  kind?: 'md' | 'txt' | 'ddoc'; title?: string; local?: string;
  /** May this copy fill an empty room? (Yes for the owner, no for someone joining.) */
  seed?: boolean;
}): Promise<Session> {
  const ydoc = new Y.Doc();
  const provider = new WebsocketProvider(opts.server.replace(/\/+$/, ''), opts.room, ydoc, { params: { key: opts.key }, maxBackoffTime: 5000 });
  provider.awareness.setLocalStateField('user', { name: opts.name || 'Someone', color: opts.color, colorLight: `${opts.color}33` });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { provider.destroy(); reject(new Error("Couldn't reach the sharing server. Is it running, and is the address in Settings > Sharing right?")); }, 8000);
    provider.once('sync', () => { clearTimeout(timer); resolve(); });
    provider.on('connection-close', (e: CloseEvent | null) => {
      if (e?.code === 4401) { clearTimeout(timer); provider.destroy(); reject(new Error('The sharing server turned you away. Sign in under Settings › Account (or check the key in Settings › Sharing).')); }
    });
  });

  const meta = ydoc.getMap<string>('meta');
  const ytext = ydoc.getText('text');
  const fragment = ydoc.getXmlFragment('doc');
  const roomKind = meta.get('kind') as Session['kind'] | undefined;
  if (!roomKind && !opts.kind) { provider.destroy(); throw new Error('That share has ended or the link is old. Ask for a new one.'); }
  if (roomKind && opts.kind && (roomKind === 'ddoc') !== (opts.kind === 'ddoc')) { provider.destroy(); throw new Error(`That share is a ${roomKind === 'ddoc' ? 'doc' : 'note'}, not a ${opts.kind === 'ddoc' ? 'doc' : 'note'}.`); }
  let seedDoc = false;
  // Two people opening a page at the same moment: only one may fill the empty room, or its text would be in there twice.
  if (opts.seed !== false && (roomKind ?? opts.kind) === 'ddoc' && fragment.length === 0) {
    await new Promise((r) => setTimeout(r, 250));
    const first = () => Math.min(...[...provider.awareness.getStates()].filter(([, st]) => st.user).map(([id]) => id)) === ydoc.clientID;
    for (let i = 0; i < 30 && fragment.length === 0 && !first(); i++) await new Promise((r) => setTimeout(r, 100));
  }
  ydoc.transact(() => {
    if (!meta.get('kind') && opts.kind) { meta.set('kind', opts.kind); meta.set('title', opts.title ?? 'Shared note'); }
    if (opts.seed !== false && opts.kind !== 'ddoc' && ytext.length === 0 && opts.local) ytext.insert(0, opts.local);
  });
  if (opts.seed !== false && (roomKind ?? opts.kind) === 'ddoc' && fragment.length === 0) seedDoc = true;

  const undo = new Y.UndoManager(ytext);
  const user = () => provider.awareness.getLocalState()?.user ?? { name: opts.name, color: opts.color };
  const peers = (): Peer[] => [...provider.awareness.getStates().entries()]
    .filter(([id, st]) => id !== ydoc.clientID && st.user)
    .map(([id, st]) => ({ id, name: String(st.user.name ?? 'Someone'), color: String(st.user.color ?? '#CBA6F7') }));

  return {
    room: opts.room,
    kind: (roomKind ?? opts.kind)!,
    ydoc,
    provider,
    ytext,
    cmExtension: () => [yCollab(ytext, provider.awareness, { undoManager: undo }), keymap.of(yUndoManagerKeymap)],
    tiptap: () => ({
      extensions: [
        Collaboration.configure({ fragment }),
        CollaborationCaret.configure({ provider, user: user() }),
      ] as TiptapExtension[],
      seed: seedDoc,
      // Puts this copy into the empty room (straight into the shared data, so the editor can't wipe it while starting).
      fill: (schema: Schema, json: unknown) => { if (fragment.length === 0) prosemirrorJSONToYXmlFragment(schema, json as Record<string, unknown>, fragment); },
    }),
    peers,
    onPeers(cb) {
      const f = () => cb(peers());
      provider.awareness.on('change', f);
      f();
      return () => provider.awareness.off('change', f);
    },
    title: () => meta.get('title') ?? null,
    comments: () => { try { return JSON.parse(meta.get('comments') ?? 'null'); } catch { return null; } },
    setComments: (threads) => { const v = JSON.stringify(threads); if (meta.get('comments') !== v) meta.set('comments', v); },
    ...extras(meta),
    lead: () => Math.min(...[...provider.awareness.getStates()].filter(([, st]) => st.user).map(([id]) => id), ydoc.clientID) === ydoc.clientID,
    onComments(cb) {
      const f = (e: Y.YMapEvent<string>) => { if (e.keysChanged.has('comments') && !e.transaction.local) { try { cb(JSON.parse(meta.get('comments') ?? '[]')); } catch { /* ignore */ } } };
      meta.observe(f);
      return () => meta.unobserve(f);
    },
    destroy() { provider.destroy(); ydoc.destroy(); },
  };
}

function extras(meta: Y.Map<string>): Pick<Session, 'extra' | 'setExtra' | 'onExtra'> {
  return {
    extra: () => { try { return JSON.parse(meta.get('extra') ?? 'null'); } catch { return null; } },
    setExtra: (x) => { const v = JSON.stringify(x); if (meta.get('extra') !== v) meta.set('extra', v); },
    onExtra(cb) {
      const f = (e: Y.YMapEvent<string>) => { if (e.keysChanged.has('extra') && !e.transaction.local) { try { cb(JSON.parse(meta.get('extra') ?? 'null')); } catch { /* ignore */ } } };
      meta.observe(f);
      return () => meta.unobserve(f);
    },
  };
}

/** A page of a shared space (src/space): its words are already here in the space's own document, so there's nothing to join. */
export function pageSession(ydoc: Y.Doc, provider: WebsocketProvider, ytext: Y.Text, id: string, kind: 'md' | 'txt', title: string): Session {
  const undo = new Y.UndoManager(ytext), offs: (() => void)[] = [];
  const meta = new Y.Doc().getMap<string>('none');
  const peers = (): Peer[] => [...provider.awareness.getStates().entries()].filter(([c, st]) => c !== ydoc.clientID && st.user && st.page === id)
    .map(([c, st]) => ({ id: c, name: String(st.user.name ?? 'Someone'), color: String(st.user.color ?? '#8FB6F2') }));
  return {
    room: id, kind, ydoc, provider, ytext, peers,
    cmExtension: () => [yCollab(ytext, provider.awareness, { undoManager: undo }), keymap.of(yUndoManagerKeymap)],
    tiptap: () => { throw new Error('Not a document.'); },
    onPeers(cb) { const f = () => cb(peers()); provider.awareness.on('change', f); f(); const off = () => provider.awareness.off('change', f); offs.push(off); return off; },
    title: () => title, comments: () => null, setComments: () => undefined, onComments: () => () => undefined, ...extras(meta), lead: () => true,
    destroy() { offs.forEach((f) => f()); undo.destroy(); provider.awareness.setLocalStateField('cursor', null); }, // the space itself stays connected
  };
}
