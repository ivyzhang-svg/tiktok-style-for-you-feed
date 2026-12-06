"use client";

import { toast } from "@/components/Toast";

/** Resets the visitor's demo (see /api/reset) and reloads every open tab. */
export async function startOver() {
  const res = await fetch("/api/reset", { method: "POST" }).catch(() => null);
  if (!res?.ok) {
    const body = await res?.json().catch(() => ({}));
    toast(body?.error ?? "Couldn't start over. Try again in a minute.");
    return;
  }
  new BroadcastChannel("stream-demo").postMessage("reset");
  window.location.reload();
}
