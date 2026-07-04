import { Component, type ReactNode } from "react";

// Last line of defense: if any screen throws during render, show a recovery card
// instead of a white screen. Reload re-connects to the same room (sessionStorage
// identity survives a reload; rejoin-by-name covers the rest).
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() { return { crashed: true }; }
  componentDidCatch(err: unknown) { console.error("[ui-crash]", err); }
  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="screen">
        <div className="card stack center" style={{ maxWidth: 460, margin: "auto" }}>
          <div className="op-title">صار خطأ غير متوقع</div>
          <div className="muted">نعتذر عن هذا. أعد تحميل الصفحة وبترجع لغرفتك بنفس اسمك.</div>
          <button className="btn" onClick={() => location.reload()}>أعد تحميل الصفحة</button>
        </div>
      </div>
    );
  }
}
