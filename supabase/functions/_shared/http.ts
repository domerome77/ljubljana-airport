// JSON response + CORS helpers for the Edge Functions.
// Browsers may call the functions only from the site itself (origin of PUBLIC_BASE_URL); the Revolut webhook is server-to-server.

declare const Deno: { env: { get(k: string): string | undefined } } | undefined;

/** CORS headers allowing exactly the origin of `baseUrl` ("null" — i.e. nobody — when it is missing or invalid). */
export function corsFor(baseUrl: string | undefined): Record<string, string> {
  let origin = 'null';
  try { if (baseUrl) origin = new URL(baseUrl).origin; } catch { /* stays "null" */ }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export const cors = corsFor(typeof Deno !== 'undefined' ? Deno.env.get('PUBLIC_BASE_URL') : undefined);

export function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
