// The iPhone status bar, drawn only inside the desktop phone frame (see
// .status-bar in globals.css). On a real phone the device draws its own.
// 9:41 is the time Apple shows in its own product shots, so it's the usual
// choice for mockups.
export function StatusBar() {
  return (
    <div aria-hidden className="status-bar">
      <span className="status-time">9:41</span>
      <span className="status-island" />
      <span className="status-icons">
        {/* Cellular signal */}
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        {/* Wi-Fi */}
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
          <path d="M8 2.4c2.2 0 4.2.85 5.7 2.24a.5.5 0 0 0 .7-.01l1.1-1.12a.5.5 0 0 0 0-.71A10.6 10.6 0 0 0 8 0C5.1 0 2.45 1.12.5 2.8a.5.5 0 0 0 0 .71l1.1 1.12a.5.5 0 0 0 .7.01A8.3 8.3 0 0 1 8 2.4Z" />
          <path d="M8 6.1c1.2 0 2.3.44 3.15 1.17a.5.5 0 0 0 .69-.02l1.1-1.12a.5.5 0 0 0-.01-.72A7.2 7.2 0 0 0 8 3.7c-1.9 0-3.65.7-4.93 1.71a.5.5 0 0 0-.01.72l1.1 1.12a.5.5 0 0 0 .69.02A4.8 4.8 0 0 1 8 6.1Z" />
          <path d="M10.2 9.07a.5.5 0 0 0-.02-.73A3.3 3.3 0 0 0 8 7.5c-.84 0-1.6.31-2.18.84a.5.5 0 0 0-.02.73l1.84 1.86a.5.5 0 0 0 .72 0l1.84-1.86Z" />
        </svg>
        {/* Battery */}
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" stroke="currentColor" opacity="0.35" />
          <rect x="2" y="2" width="20" height="9" rx="2.5" fill="currentColor" />
          <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity="0.4" />
        </svg>
      </span>
    </div>
  );
}
