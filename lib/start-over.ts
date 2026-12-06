"use client";

/** Resets the visitor's demo (see /api/reset) and reloads every open tab. */
export async function startOver() {
  await fetch("/api/reset", { method: "POST" });
  new BroadcastChannel("stream-demo").postMessage("reset");
  window.location.reload();
}
