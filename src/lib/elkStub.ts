// Stands in for elkjs (1.4 MB) inside Mermaid; vite.config.ts (`mermaidTrim`) points Mermaid's import here, so ELK never ships.
// Drift sets Mermaid's `layout` to dagre and marks it secure (textDiagrams.ts), so a diagram's own `layout: elk` is ignored and
// this is never reached. If it ever is, the layout fails with a plain message and the block shows as text with one line.
export default class ELK {
  layout(): Promise<never> {
    return Promise.reject(new Error('ELK layout is not included in Drift'));
  }
  knownLayoutOptions(): Promise<unknown[]> { return Promise.resolve([]); }
  knownLayoutAlgorithms(): Promise<unknown[]> { return Promise.resolve([]); }
  knownLayoutCategories(): Promise<unknown[]> { return Promise.resolve([]); }
  terminateWorker(): void {}
}
