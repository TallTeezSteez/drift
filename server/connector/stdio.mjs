// Drift connector, one computer only: Claude desktop, Claude Code and Codex start this themselves and talk to it over
// stdin / stdout. Drift's Settings > Connections > AI apps sets them up. No network, no key: the notes folder is DRIFT_NOTES.
// This is the file packed into Drift (scripts/connector-bundle.mjs).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Vault } from './vault.mjs';
import { addTools, INSTRUCTIONS } from './tools.mjs';

const VERSION = '1.1.0';
const say = (...a) => console.error(new Date().toISOString(), ...a);

const root = process.env.DRIFT_NOTES;
if (!root) { console.error('DRIFT_NOTES is not set. Connect again from Drift: Settings > Connections > AI apps.'); process.exit(1); }
try {
  const vault = await new Vault(root).init();
  const server = new McpServer({ name: 'drift', title: 'Drift', version: VERSION }, { instructions: INSTRUCTIONS });
  addTools(server, vault, (what, where) => say(what, where), { trash: false });
  await server.connect(new StdioServerTransport());
  say(`Drift connector ${VERSION}, notes folder ${vault.real}`);
} catch (e) {
  console.error(`Drift connector can't open the notes folder ${root}: ${e?.message ?? e}`);
  process.exit(1);
}
