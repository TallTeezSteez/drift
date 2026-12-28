import { type DriftPlugin } from './api';
import { dictationLink, meetingLink, updraftCall } from './updraft';

function stamp(): string {
  const d = new Date();
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const BUILTIN_PLUGINS: DriftPlugin[] = [
  {
    id: 'updraft',
    name: 'Updraft',
    description: "Pull meeting notes and dictations from Updraft into a note and link to Updraft meetings with [[. Uses Updraft's connector on this PC; nothing leaves the computer.",
    status: 'ready',
    settings: [
      { key: 'key', label: 'Connector key', secret: true, hint: "Updraft tray > Copy Claude Code setup, then paste the key (the part after 'Bearer ')." },
    ],
    commands: [
      {
        id: 'updraft.meeting',
        title: 'Updraft: insert latest meeting notes',
        async run(ctx) {
          if (!ctx.config.key) return ctx.toast('Add your Updraft connector key in Settings > Plugins first.');
          const [first] = await updraftCall.meetings(1);
          if (!first) return ctx.toast('No meetings in Updraft yet.');
          const notes = await updraftCall.meetingNotes(first.id);
          ctx.insertText(`\n## ${first.title}\n\nFrom Updraft: ${meetingLink(first)}\n\n${notes.text}\n`);
        },
      },
      {
        id: 'updraft.dictations',
        title: 'Updraft: insert my last 10 dictations',
        async run(ctx) {
          if (!ctx.config.key) return ctx.toast('Add your Updraft connector key in Settings > Plugins first.');
          const items = await updraftCall.recentDictations(10);
          if (!items.length) return ctx.toast('No dictations found (is dictation history on in Updraft?).');
          // Each one keeps a link back to Updraft.
          ctx.insertText('\n' + items.map((d) => `- ${d.text} ${d.time ? dictationLink(d.time) : ''}`.trimEnd()).join('\n') + '\n');
        },
      },
    ],
  },
  {
    id: 'tagged',
    name: 'Tagged',
    description: 'Send a note or a quick note to Tagged as a card, and link notes to cards. Only touches boards you pick.',
    status: 'planned',
    phase: 'v0.2',
    settings: [
      { key: 'url', label: 'Tagged address', placeholder: 'https://…' },
      { key: 'token', label: 'Tagged key', secret: true },
    ],
  },
  {
    id: 'stamp',
    name: 'Time stamp',
    description: 'Small example plugin: inserts the date and time. Ctrl+Shift+D.',
    status: 'ready',
    commands: [{ id: 'stamp.now', title: 'Insert date and time', run: (ctx) => ctx.insertText(stamp()) }],
  },
];
