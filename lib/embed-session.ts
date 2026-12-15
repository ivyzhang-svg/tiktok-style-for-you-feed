// When this demo runs inside another site's page (an iframe, like the page
// that shows both Stream Feeds demos side by side), browsers don't send it its
// own cookie: Safari and X's in-app browser block it outright, and Chrome holds
// back the SameSite=Lax demo cookie. Without it every request would look like
// a brand-new visitor.
//
// So inside an iframe, this script keeps the session the server hands back
// (/api/session and /api/reset return it) in sessionStorage, and adds it to
// the demo's own /api requests as an `x-demo-session` header, which
// lib/demo-user.ts reads when there's no cookie. On its own page the demo
// works exactly as before, with the cookie.
//
// It runs before the app (see app/layout.tsx), so it covers every request.
export const EMBED_SESSION_SCRIPT = `(() => {
  if (window.self === window.top) return;
  const KEY = "demo-session";
  let value = null;
  try { value = sessionStorage.getItem(KEY); } catch {}
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return original(input, init);
    const headers = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
    if (value) headers.set("x-demo-session", value);
    const res = await original(input, { ...init, headers });
    if (res.ok && (url.pathname === "/api/session" || url.pathname === "/api/reset")) {
      const body = await res.clone().json().catch(() => null);
      if (body && typeof body.session === "string") {
        value = body.session;
        try { sessionStorage.setItem(KEY, value); } catch {}
      }
    }
    return res;
  };
})();`;
