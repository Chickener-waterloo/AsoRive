import React from "react";
import { AlertTriangle, Copy, RotateCcw, Trash2 } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
      errorStack: "",
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || String(error) || "Unexpected interface error",
      errorStack: error?.stack || "",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Keep diagnostic trace in console without crashing the WebView
    console.error("[AsoRive ErrorBoundary]", error, info?.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetCacheAndReload = () => {
    try {
      window.localStorage.removeItem("asorive_theme_colors");
      window.localStorage.removeItem("asorive_show_boot_screen");
      window.localStorage.removeItem("asorive_ui_lang");
    } catch {
      // Ignore storage failures
    }
    window.location.reload();
  };

  private handleCopy = async () => {
    const report = `AsoRive v0.0.1 Crash Report\nError: ${this.state.errorMessage}\n\n${this.state.errorStack}`;
    try {
      await navigator.clipboard.writeText(report);
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2500);
    } catch {
      // Clipboard may be unavailable
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="crash-recovery-screen">
        <div className="crash-recovery-card">
          <div className="crash-recovery-icon">
            <AlertTriangle size={28} />
          </div>
          <h2>AsoRive hit an unexpected snag</h2>
          <p className="muted">
            Your games and quarantined files are completely safe. Reload AsoRive to recover immediately, or reset cached UI settings if this happened during startup.
          </p>

          <div className="crash-recovery-details">
            <code>{this.state.errorMessage}</code>
          </div>

          <div className="crash-recovery-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReload}
            >
              <RotateCcw size={15} />
              <span>Reload AsoRive</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={this.handleResetCacheAndReload}
            >
              <Trash2 size={15} />
              <span>Reset UI Cache &amp; Reload</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void this.handleCopy()}
            >
              <Copy size={14} />
              <span>{this.state.copied ? "Copied!" : "Copy Details"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
