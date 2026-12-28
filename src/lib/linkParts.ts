// Heading links, the small pure parts that ride in the startup bundle (links.ts uses them; so do the tests).
// Everything else (heading matching, sections, embeds, the jump) is in deepLinks.ts, which loads late.
// [[Page#Heading]], [[Page#Heading|words]] and [[#Heading]] (same page). A page whose own name has a "#" in it
// keeps working: the whole text is tried as a page name first, and only then split at a "#" (see `targetTries`).
// No imports here, so `npm run test:links` can load the file straight from Node.

/** The ways to read a target, best first: the whole text as a page, then split at each "#" from the right
 *  (the longest page name first). "Heading" in a nested Obsidian path (A#B#C) is the last part. */
export function targetTries(target: string): { page: string; heading: string }[] {
  const t = target.trim();
  const out: { page: string; heading: string }[] = [];
  if (t && !t.startsWith('#')) out.push({ page: t, heading: '' });
  for (let i = t.lastIndexOf('#'); i >= 0; i = i === 0 ? -1 : t.lastIndexOf('#', i - 1)) {
    const heading = t.slice(i + 1).split('#').pop()!.trim();
    if (heading) out.push({ page: t.slice(0, i).trim(), heading });
  }
  return out;
}
