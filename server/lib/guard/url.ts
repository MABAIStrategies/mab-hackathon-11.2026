// SSRF guard + guarded fetch for user-supplied URLs (LVL-01, MASTER_PLAN §7 step 1).
//
// KNOWN GAP (tracked for SEC-04): DNS rebinding / TOCTOU. `guardUrl` resolves the hostname and
// checks every address, but the plain `fetch` API cannot be told to connect to that exact IP, so
// the runtime resolves the name a second time when it opens the socket. A hostile DNS server could
// answer with a public address for our check and a private one for the connection. Closing this
// needs a pinned-IP dispatcher (e.g. undici `Agent` with a custom `connect.lookup`), which is out
// of scope here because it needs a new dependency or runtime-specific plumbing. Until SEC-04,
// treat this guard as defense in depth, not a complete SSRF boundary.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export const FETCH_TIMEOUT_MS = 5_000;
export const MAX_BODY_BYTES = 200 * 1024;
export const MAX_REDIRECTS = 2;
export const ALLOWED_CONTENT_TYPES = ["text/html", "application/json"] as const;

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface GuardDeps {
  /** Resolve every A/AAAA record for a hostname (`dns.lookup(host, { all: true })`). */
  lookup: (hostname: string) => Promise<ResolvedAddress[]>;
}

export interface SafeFetchDeps extends GuardDeps {
  fetch: typeof fetch;
}

export type GuardReason =
  | "invalid_url"
  | "not_https"
  | "userinfo"
  | "bad_port"
  | "ip_literal"
  | "dns_failed"
  | "private_address"
  | "too_many_redirects"
  | "bad_redirect";

export type GuardResult = { ok: true; url: URL } | { ok: false; reason: GuardReason };

/** Thrown by callers that prefer exceptions over `GuardResult`. Carries a fixed reason code only. */
export class UrlGuardError extends Error {
  readonly reason: GuardReason;
  constructor(reason: GuardReason) {
    super(`URL rejected: ${reason}`);
    this.name = "UrlGuardError";
    this.reason = reason;
  }
}

/** Production dependencies. `fetch` is read lazily so test doubles on `globalThis` still apply. */
export const defaultDeps: SafeFetchDeps = {
  lookup: async (hostname) => {
    const rows = await dnsLookup(hostname, { all: true });
    return rows.map((r) => ({ address: r.address, family: r.family }));
  },
  fetch: (input, init) => globalThis.fetch(input, init),
};

function isPrivateIPv4Octets(a: number, b: number): boolean {
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 168) || // 192.168.0.0/16
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
    a >= 224 // 224.0.0.0/4 multicast and everything above (reserved, broadcast)
  );
}

function isPrivateIPv4(address: string): boolean {
  const parts = address.split(".").map((p) => Number(p));
  const [a, b] = parts;
  if (parts.length !== 4 || a === undefined || b === undefined || parts.some((p) => !Number.isInteger(p))) {
    return true; // fail closed
  }
  return isPrivateIPv4Octets(a, b);
}

/** Expand an IPv6 literal to 8 16-bit groups, or null when it cannot be parsed. */
function parseIPv6(input: string): number[] | null {
  let addr = input.split("%")[0] ?? "";
  if (!isIP(addr)) return null;
  // Embedded dotted IPv4 tail (::ffff:1.2.3.4) becomes two hex groups.
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
  if (dotted) {
    const o = (dotted[2] ?? "").split(".").map(Number);
    const [o1, o2, o3, o4] = o;
    if (o1 === undefined || o2 === undefined || o3 === undefined || o4 === undefined) return null;
    addr = `${dotted[1]}${((o1 << 8) | o2).toString(16)}:${((o3 << 8) | o4).toString(16)}`;
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail].map((g) =>
    parseInt(g, 16),
  );
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}

function isPrivateIPv6(address: string): boolean {
  const g = parseIPv6(address);
  if (!g) return true; // fail closed
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (g.every((x) => x === 0)) return true; // :: unspecified
  if (g.slice(0, 7).every((x) => x === 0) && g7 === 1) return true; // ::1 loopback
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  // First two octets of an embedded v4 address are the high group.
  const v4 = (hi: number) => isPrivateIPv4Octets(hi >> 8, hi & 0xff);
  // ::ffff:a.b.c.d (v4-mapped) and ::a.b.c.d (v4-compatible)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) return v4(g6);
  // 64:ff9b::/96 NAT64 embeds a v4 address
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return v4(g6);
  // 2002::/16 6to4 embeds a v4 address in groups 1 and 2
  if (g0 === 0x2002) return v4(g1);
  return false;
}

/** True when the address is private, loopback, link-local, multicast, reserved, or unparseable. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPrivateIPv4(address);
  if (family === 6) return isPrivateIPv6(address);
  return true;
}

/** Race a promise against an abort signal so a hung DNS lookup also honors the overall timeout. */
function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error("aborted"));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/**
 * Validate a URL before any request is made. https only, port 443 only, no userinfo, no IP-literal
 * host, and every resolved address must be public. Never throws for a bad URL; returns a reason code.
 * Lookup failures and timeouts also reject (fail closed).
 */
export async function guardUrl(
  url: string | URL,
  deps: GuardDeps,
  signal?: AbortSignal,
): Promise<GuardResult> {
  let parsed: URL;
  try {
    parsed = typeof url === "string" ? new URL(url) : new URL(url.href);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (parsed.protocol !== "https:") return { ok: false, reason: "not_https" };
  if (parsed.username !== "" || parsed.password !== "") return { ok: false, reason: "userinfo" };
  if (parsed.port !== "" && parsed.port !== "443") return { ok: false, reason: "bad_port" };
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (host === "") return { ok: false, reason: "invalid_url" };
  if (isIP(host) !== 0) return { ok: false, reason: "ip_literal" };

  let addresses: ResolvedAddress[];
  try {
    addresses = await raceAbort(deps.lookup(host), signal);
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
  if (addresses.length === 0) return { ok: false, reason: "dns_failed" };
  // Reject if ANY resolved address is private: a mixed answer is a rebinding signal.
  if (addresses.some((a) => isPrivateAddress(a.address))) return { ok: false, reason: "private_address" };
  return { ok: true, url: parsed };
}

export type SafeFetchResult =
  | { kind: "guard_rejected"; reason: GuardReason }
  | { kind: "failed"; reason: "timeout" | "network" | "unsupported_content_type" }
  | {
      kind: "ok";
      status: number;
      ok: boolean;
      finalUrl: URL;
      contentType: string;
      body: string;
      truncated: boolean;
    };

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  /** Overall budget for DNS, every hop, and the body read. Default 5 s. */
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** Shared deadline from the caller. When set, replaces the internal `timeoutMs` signal. */
  signal?: AbortSignal;
}

async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const decoder = new TextDecoder("utf-8");
  if (!response.body) {
    const text = await response.text();
    const bytes = new TextEncoder().encode(text);
    return bytes.length > maxBytes
      ? { text: decoder.decode(bytes.slice(0, maxBytes)), truncated: true }
      : { text, truncated: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.length > maxBytes) {
      chunks.push(value.slice(0, maxBytes - total));
      total = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    total += value.length;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return { text: decoder.decode(merged), truncated };
}

/**
 * GET a user-supplied URL safely: guard first, follow at most 2 redirects manually (re-guarding every
 * Location), 5 s overall timeout, 200 KB body cap, text/html and application/json only.
 */
export async function safeFetch(
  rawUrl: string | URL,
  deps: SafeFetchDeps,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const {
    headers = {},
    timeoutMs = FETCH_TIMEOUT_MS,
    maxBytes = MAX_BODY_BYTES,
    maxRedirects = MAX_REDIRECTS,
  } = options;
  const signal = options.signal ?? AbortSignal.timeout(timeoutMs);
  let current: string | URL = rawUrl;

  try {
    for (let hop = 0; ; hop += 1) {
      const guarded = await guardUrl(current, deps, signal);
      if (!guarded.ok) {
        // A lookup that died because the deadline passed is a timeout, not a policy rejection.
        if (guarded.reason === "dns_failed" && signal.aborted) return { kind: "failed", reason: "timeout" };
        return { kind: "guard_rejected", reason: guarded.reason };
      }

      const response = await deps.fetch(guarded.url.href, {
        method: "GET",
        redirect: "manual",
        signal,
        headers: { accept: "text/html,application/json;q=0.9", ...headers },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location) return { kind: "guard_rejected", reason: "bad_redirect" };
        if (hop >= maxRedirects) return { kind: "guard_rejected", reason: "too_many_redirects" };
        try {
          current = new URL(location, guarded.url);
        } catch {
          return { kind: "guard_rejected", reason: "bad_redirect" };
        }
        continue;
      }

      const contentType =
        (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (!(ALLOWED_CONTENT_TYPES as readonly string[]).includes(contentType)) {
        await response.body?.cancel().catch(() => undefined);
        return { kind: "failed", reason: "unsupported_content_type" };
      }
      const { text, truncated } = await raceAbort(readCapped(response, maxBytes), signal);
      return {
        kind: "ok",
        status: response.status,
        ok: response.ok,
        finalUrl: guarded.url,
        contentType,
        body: text,
        truncated,
      };
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const timedOut = signal.aborted || name === "TimeoutError" || name === "AbortError";
    return { kind: "failed", reason: timedOut ? "timeout" : "network" };
  }
}
