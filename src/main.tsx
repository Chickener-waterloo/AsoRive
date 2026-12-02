import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles.css";
import { applyAppThemeCssVars, loadCachedThemeColors } from "./utils/themes";

// Apply saved theme color before first paint to prevent any flash
try {
  applyAppThemeCssVars(loadCachedThemeColors().app_color);
} catch {
  // Never block startup on storage or theme error
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
