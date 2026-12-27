import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./ErrorBoundary";
import { crashed } from "./net";
import "@fontsource/rakkas/400.css"; // our own copy: no waiting on another company's server
import "./styles.css";

window.addEventListener("error", (e) => crashed(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => crashed(e.reason));

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary><App /></ErrorBoundary>,
);

// The online build is a plain WEBSITE now (the installable app lives in the
// pass-and-play build). Unregister any service worker left from the PWA era so
// phones that installed it before don't keep serving a stale cached version.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
}
