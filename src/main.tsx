import { Component } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./styles.css";

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="fatal">
        <h1>Workbench could not load</h1>
        <p>Reload the page to reopen your local workspace.</p>
        <button
          className="button primary"
          onClick={() => window.location.reload()}
        >
          Reload workbench
        </button>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
