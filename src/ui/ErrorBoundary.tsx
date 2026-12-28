// Catches a crash inside one part of Drift (and a part that fails to load) so the whole window doesn't go blank.
// Shows the error with a Copy button, so the owner can send it to Claude.
import { Component, type ReactNode } from 'react';

export default class ErrorBoundary extends Component<{ name: string; children: ReactNode }, { err: Error | null; copied: boolean }> {
  state = { err: null as Error | null, copied: false };
  static getDerivedStateFromError(err: Error) { return { err, copied: false }; }
  componentDidCatch(err: Error, info: { componentStack?: string | null }) { console.error(`[${this.props.name}]`, err, info.componentStack); }
  render() {
    const { err, copied } = this.state;
    if (!err) return this.props.children;
    const text = `${this.props.name} error: ${err.message}\n${(err.stack ?? '').split('\n').slice(0, 8).join('\n')}`;
    return (
      <div className="crashbox">
        <h3>{this.props.name} hit an error</h3>
        <p>The rest of Drift is fine. Copy this and send it to Claude:</p>
        <pre>{text}</pre>
        <div className="crashbtns">
          <button onClick={() => { void navigator.clipboard?.writeText(text); this.setState({ copied: true }); }}>{copied ? 'Copied' : 'Copy error'}</button>
          <button onClick={() => this.setState({ err: null })}>Try again</button>
        </div>
      </div>
    );
  }
}
