"use client";

/**
 * Admin API fetch wrapper.
 *
 * The admin cookie is signed with a secret that lives in the server DB and
 * expires after 12 hours (or when the instance is restarted/redeployed).
 * The React app can hold a stale "signed in" state while every API call
 * returns 401 — so any 401 seen here is broadcast to AdminApp, which drops
 * the stale state and shows the sign-in screen again ("Session expired").
 */
const listeners = new Set<() => void>();

export function onAuthExpired(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export async function adminFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 401) listeners.forEach((fn) => fn());
  return res;
}
