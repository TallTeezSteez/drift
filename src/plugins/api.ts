// Drift's plugin API. A plugin adds commands (they show in the Ctrl+K palette and the Plugins menu) and settings
// (shown in Settings > Plugins). Built-in plugins use the same API a downloaded one will.
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../lib/fs';

export interface PluginContext {
  activeNote(): { path: string; text: string } | null;
  insertText(text: string): void;
  newNote(dir: string, name: string, text: string): Promise<void>;
  toast(message: string): void;
  config: Record<string, string>;
}

export interface PluginCommand {
  id: string;
  title: string;
  run(ctx: PluginContext): void | Promise<void>;
}

export interface PluginSetting {
  key: string;
  label: string;
  hint?: string;
  secret?: boolean;
  placeholder?: string;
}

export interface DriftPlugin {
  id: string;
  name: string;
  description: string;
  /** "ready" works today; "planned" shows in Settings with the phase it lands in. */
  status: 'ready' | 'planned';
  phase?: string;
  settings?: PluginSetting[];
  commands?: PluginCommand[];
}

/**
 * Calls a tool on an MCP server running on this computer (Updraft's connector, later Drift's own). It goes through
 * the Rust side because those servers refuse requests from web pages, and it only ever talks to 127.0.0.1.
 */
export async function localMcp<T = unknown>(port: number, key: string, tool: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!isTauri) throw new Error('This works in the desktop app.');
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
  const raw = await invoke<string>('local_mcp_post', { port, key, body });
  const res = JSON.parse(raw);
  if (res.error) throw new Error(res.error.message ?? 'The app said no.');
  const text = res.result?.content?.map((c: { text?: string }) => c.text ?? '').join('\n') ?? '';
  try { return JSON.parse(text) as T; } catch { return text as T; }
}
