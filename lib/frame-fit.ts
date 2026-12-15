// Wide screens show the app inside a phone frame (see .app-frame in
// app/globals.css). The frame is always a 390 × 844 phone: when the window is
// too short for it, the whole phone shrinks evenly (CSS zoom) instead of
// getting squashed, so it keeps its shape on any screen, including when the
// demo is embedded in a shorter frame. 96px leaves room above and below for
// the shadow. Runs before the app, so the first paint is already the right size.
export const FRAME_FIT_SCRIPT = `(() => {
  const fit = () => document.documentElement.style.setProperty(
    "--frame-zoom", String(Math.max(0.5, Math.min(1, (window.innerHeight - 96) / 844)))
  );
  fit();
  window.addEventListener("resize", fit);
})();`;
