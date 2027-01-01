import { Component, type ReactNode } from "react";
import { reportFault } from "./faults.ts";

// Without it, one part that throws leaves the whole window blank. Drafts are
// saved as he types, so opening the page again loses nothing.
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    reportFault("page", error);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page fallen">
        <div className="problem" role="alert">
          <p>Field Recipes dropped the page.</p>
          <button type="button" className="press" onClick={() => location.reload()}>
            Open it again
          </button>
        </div>
      </main>
    );
  }
}
