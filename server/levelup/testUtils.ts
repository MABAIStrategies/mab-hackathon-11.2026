// Test doubles shared by the levelup tests. No network, no real DNS.
import type { ResolvedAddress, SafeFetchDeps } from "../lib/guard/url";

export type Routes = Record<string, () => Response | Promise<Response>>;

/** DNS table: hostname -> addresses. Unknown hosts resolve to a public address. */
export function makeLookup(table: Record<string, string[]> = {}) {
  return async (hostname: string): Promise<ResolvedAddress[]> =>
    (table[hostname] ?? ["93.184.216.34"]).map((address) => ({
      address,
      family: address.includes(":") ? 6 : 4,
    }));
}

export function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

export function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

/** Fetch double routed by exact URL. Records every requested URL in `calls`. */
export function makeDeps(routes: Routes, dns: Record<string, string[]> = {}) {
  const calls: string[] = [];
  const fetchMock = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const route = routes[url];
    if (!route) return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
    return route();
  }) as typeof fetch;
  const deps: SafeFetchDeps = { lookup: makeLookup(dns), fetch: fetchMock };
  return { deps, calls };
}
