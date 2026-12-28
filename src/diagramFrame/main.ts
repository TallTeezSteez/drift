// The hidden drawing page for Diagrams from text (diagram-frame.html). Mermaid lives and draws only here; Drift's page asks for a
// picture through `window.driftDiagram.draw` (same origin) and cleans what comes back (src/lib/textDiagrams.ts). This page's own CSP
// lets nothing from outside load while Mermaid draws and measures. Imports nothing from the app.
import mermaid from 'mermaid';
import './frame.css';

const fontsReady = Promise.all(['400 14px "IBM Plex Sans"', '600 14px "IBM Plex Sans"'].map((f) => document.fonts.load(f).catch(() => []))).then(() => undefined);
let configured = '';
let chain: Promise<unknown> = Promise.resolve();

export interface DrawResult { svg?: string; error?: string }

/** Draws one diagram. `config` is JSON made by Drift (never from the page); one at a time, since Mermaid's settings are global. */
function draw(id: string, src: string, config: string): Promise<DrawResult> {
  const job = chain.then(async (): Promise<DrawResult> => {
    await fontsReady;
    if (configured !== config) { mermaid.initialize(JSON.parse(config)); configured = config; }
    const stage = document.createElement('div');
    document.body.append(stage);
    try {
      const { svg } = await mermaid.render(id, src, stage);
      return { svg };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    } finally {
      stage.remove();
      document.getElementById(id)?.remove();
      document.getElementById('d' + id)?.remove();
    }
  });
  chain = job.catch(() => undefined);
  return job;
}

(window as unknown as { driftDiagram: { draw: typeof draw } }).driftDiagram = { draw };
