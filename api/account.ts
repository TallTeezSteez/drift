// Drift accounts: sign-in for the people the owner adds (invite only), so a page can be shared with a person by name.
// No email service: the owner's Drift adds a person (it holds DRIFT_FORMS_KEY) with a first password he hands over; they
// pick their own on their first sign-in. Passwords: PBKDF2-SHA256 with a salt each, never stored or logged as typed.
// Sign-in gives a random token; only its hash is kept. Wrong passwords: 8 per person and 30 per sender in 15 minutes.
import { bad, body, db, hit, json, preflight, sha, tooMany } from './_db.js';

export const OPTIONS = preflight;

let ready: Promise<void> | null = null;
export function setupAccounts(): Promise<void> {
  ready ??= (async () => {
    const sql = db();
    await sql`create table if not exists drift_hits (k text not null, at timestamptz not null default now())`;
    await sql`create table if not exists drift_users (
      email text primary key, name text not null, pw text not null, must_change boolean not null default true,
      created_at timestamptz not null default now())`;
    await sql`create table if not exists drift_sessions (
      token text primary key, email text not null references drift_users(email) on delete cascade,
      created_at timestamptz not null default now(), seen_at timestamptz not null default now())`;
    // Who shares which live page with whom. room = the page's live room (newRoom() in src/lib/collab.ts). The owner has a row too
    // (to_email = owner), made when the page first goes live; the Cloudflare relay asks `room-ok` before letting anyone in.
    await sql`create table if not exists drift_shares (
      room text not null, owner text not null references drift_users(email) on delete cascade,
      to_email text not null references drift_users(email) on delete cascade, title text not null, kind text not null,
      seen boolean not null default false, created_at timestamptz not null default now(), primary key (room, to_email))`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const ITER = 210_000;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
async function derive(pw: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
}
async function hashPw(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${hex(salt)}$${await derive(pw, salt, ITER)}`;
}
async function checkPw(pw: string, stored: string): Promise<boolean> {
  const [kind, iter, salt, want] = stored.split('$');
  if (kind !== 'pbkdf2' || !want || !(Number(iter) > 0)) return false;
  const got = await derive(pw, unhex(salt), Number(iter));
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const cleanEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();
const okEmail = (e: string) => e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const okPw = (p: string) => p.length >= 10 && p.length <= 200;
const PW_RULE = 'Use at least 10 characters.';
const ROOM = /^drift-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}$/;
const KINDS = ['md', 'txt', 'ddoc'];

async function keyOk(req: Request): Promise<boolean> {
  const want = process.env.DRIFT_FORMS_KEY;
  return !!want && (await sha(req.headers.get('x-drift-key') ?? '')) === (await sha(want));
}
/** The signed-in person for a token, or null. */
export async function personOf(token: unknown): Promise<{ email: string; name: string; mustChange: boolean } | null> {
  const t = String(token ?? '');
  if (!/^[0-9a-f]{64}$/.test(t)) return null;
  const sql = db(), h = await sha(t);
  const rows = await sql`select u.email, u.name, u.must_change from drift_sessions s join drift_users u on u.email = s.email where s.token = ${h}`;
  if (!rows[0]) return null;
  if (Math.random() < 0.1) await sql`update drift_sessions set seen_at = now() where token = ${h}`;
  return { email: rows[0].email, name: rows[0].name, mustChange: rows[0].must_change };
}

export async function POST(req: Request): Promise<Response> {
  try {
    const b = await body(req, 10_000);
    await setupAccounts();
    const sql = db();
    const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

    if (b.action === 'signin') {
      const email = cleanEmail(b.email), pw = String(b.password ?? '');
      const kE = `signin:${(await sha(email)).slice(0, 24)}`, kI = `signin-ip:${(await sha(ip)).slice(0, 24)}`;
      if ((await tooMany(kE, 8, 15)) || (await tooMany(kI, 30, 15))) return bad('Too many tries. Wait 15 minutes and try again.', 429);
      const rows = await sql`select email, name, pw, must_change from drift_users where email = ${email}`;
      if (!rows[0] || !(await checkPw(pw, rows[0].pw))) { await hit(kE); await hit(kI); return bad('That email and password don\'t match.', 401); }
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      await sql`insert into drift_sessions (token, email) values (${await sha(token)}, ${email})`;
      return json({ ok: true, token, email, name: rows[0].name, mustChange: rows[0].must_change });
    }

    if (b.action === 'signup') {
      // Invite only: the owner adds people (Settings > Account). DRIFT_OPEN_SIGNUP=1 on the site lets anyone make an account.
      if (process.env.DRIFT_OPEN_SIGNUP !== '1') return bad('This Drift site is invite only. Ask the person who runs it to add you, or use Drift without signing in.', 403);
      // 5 new accounts per address per hour.
      const kI = `signup-ip:${(await sha(ip)).slice(0, 24)}`;
      if (await tooMany(kI, 5, 60)) return bad('Too many new accounts from here. Wait an hour and try again.', 429);
      const name = String(b.name ?? '').trim().slice(0, 40), email = cleanEmail(b.email), pw = String(b.password ?? '');
      if (!name) return bad('Type your name.');
      if (!okEmail(email)) return bad('That email doesn\'t look right.');
      if (!okPw(pw)) return bad(PW_RULE);
      await hit(kI);
      const made = await sql`insert into drift_users (email, name, pw, must_change) values (${email}, ${name}, ${await hashPw(pw)}, false)
        on conflict (email) do nothing returning email`;
      if (!made[0]) return bad('There\'s already an account with that email. Sign in instead.', 409);
      const token = hex(crypto.getRandomValues(new Uint8Array(32)));
      await sql`insert into drift_sessions (token, email) values (${await sha(token)}, ${email})`;
      return json({ ok: true, token, email, name, mustChange: false });
    }

    if (b.action === 'add' || b.action === 'remove' || b.action === 'owner-people') {
      if (!(await keyOk(req))) return bad('Only the Drift that holds the site key can add or remove people.', 401);
      if (b.action === 'owner-people') {
        const rows = await sql`select email, name from drift_users order by created_at`;
        return json({ ok: true, people: rows });
      }
      const email = cleanEmail(b.email);
      if (!okEmail(email)) return bad('That email doesn\'t look right.');
      if (b.action === 'remove') {
        await sql`delete from drift_users where email = ${email}`;
        return json({ ok: true });
      }
      const name = String(b.name ?? '').trim().slice(0, 40), pw = String(b.password ?? '');
      if (!name) return bad('Type their name.');
      if (!okPw(pw)) return bad(`First password: ${PW_RULE}`);
      // Adding someone again sets a new first password and signs them out everywhere: the way to help with a forgotten password.
      await sql`insert into drift_users (email, name, pw, must_change) values (${email}, ${name}, ${await hashPw(pw)}, true)
        on conflict (email) do update set name = excluded.name, pw = excluded.pw, must_change = true`;
      await sql`delete from drift_sessions where email = ${email}`;
      return json({ ok: true });
    }

    const me = await personOf(b.token);
    if (!me) return bad('Signed out. Sign in again.', 401);
    if (b.action === 'me') return json({ ok: true, ...me });
    if (b.action === 'people') {
      const rows = await sql`select email, name from drift_users order by name`;
      return json({ ok: true, people: rows });
    }
    if (b.action === 'password') {
      const kE = `signin:${(await sha(me.email)).slice(0, 24)}`;
      if (await tooMany(kE, 8, 15)) return bad('Too many tries. Wait 15 minutes and try again.', 429);
      const rows = await sql`select pw from drift_users where email = ${me.email}`;
      if (!(await checkPw(String(b.old ?? ''), rows[0]?.pw ?? ''))) { await hit(kE); return bad('Your current password isn\'t right.', 401); }
      const pw = String(b.password ?? '');
      if (!okPw(pw)) return bad(PW_RULE);
      await sql`update drift_users set pw = ${await hashPw(pw)}, must_change = false where email = ${me.email}`;
      return json({ ok: true });
    }
    if (b.action === 'share' || b.action === 'claim') {
      const room = String(b.room ?? ''), title = String(b.title ?? '').trim().slice(0, 200) || 'Shared page', kind = String(b.kind ?? 'md');
      if (!ROOM.test(room) || !KINDS.includes(kind)) return bad('Bad page.');
      const owner = await sql`select owner from drift_shares where room = ${room} limit 1`;
      if (owner[0] && owner[0].owner !== me.email) {
        const mine = await sql`select 1 from drift_shares where room = ${room} and to_email = ${me.email}`;
        if (!mine[0]) return bad('That page isn\'t yours to share.', 403);
      }
      const by = owner[0]?.owner ?? me.email;
      await sql`insert into drift_shares (room, owner, to_email, title, kind, seen) values (${room}, ${by}, ${me.email}, ${title}, ${kind}, true) on conflict do nothing`;
      if (b.action === 'claim') return json({ ok: true });
      const to = cleanEmail(b.to);
      const there = await sql`select name from drift_users where email = ${to}`;
      if (!there[0]) return bad('That person doesn\'t have a Drift account.');
      await sql`insert into drift_shares (room, owner, to_email, title, kind) values (${room}, ${by}, ${to}, ${title}, ${kind})
        on conflict (room, to_email) do update set title = excluded.title`;
      return json({ ok: true, name: there[0].name });
    }
    if (b.action === 'inbox') {
      const rows = await sql`select s.room, s.title, s.kind, u.name as by from drift_shares s join drift_users u on u.email = s.owner
        where s.to_email = ${me.email} and not s.seen and s.owner <> ${me.email} order by s.created_at`;
      return json({ ok: true, shares: rows });
    }
    if (b.action === 'seen') {
      await sql`update drift_shares set seen = true where room = ${String(b.room ?? '')} and to_email = ${me.email}`;
      return json({ ok: true });
    }
    if (b.action === 'room-ok') {
      // The relay asks this before letting someone onto a live page. Only Drift accounts get in (the owner adds them), and only with
      // the page's room name, which only goes out by sharing it with them by name or in an invite. Someone who came in with an
      // invite is added to the page's people, so it shows up for them like any page shared by name.
      const room = String(b.room ?? '');
      if (!ROOM.test(room)) return json({ ok: false });
      const rows = await sql`select owner, title, kind, (to_email = ${me.email}) as mine from drift_shares where room = ${room} order by (to_email = ${me.email}) desc limit 1`;
      if (rows[0] && !rows[0].mine && rows[0].owner !== me.email) {
        await sql`insert into drift_shares (room, owner, to_email, title, kind, seen) values (${room}, ${rows[0].owner}, ${me.email}, ${rows[0].title}, ${rows[0].kind}, true) on conflict do nothing`;
      }
      return json({ ok: true, name: me.name, fresh: !rows[0] }); // a room nobody has claimed yet: its first person starts it
    }
    if (b.action === 'signout') {
      await sql`delete from drift_sessions where token = ${await sha(String(b.token))}`;
      return json({ ok: true });
    }
    return bad('Unknown action.');
  } catch (e: any) {
    return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500);
  }
}
