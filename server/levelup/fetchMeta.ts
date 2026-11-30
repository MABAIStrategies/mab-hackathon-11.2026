// URL -> artifact metadata (LVL-01, MASTER_PLAN §7 step 2).
// All network access goes through `safeFetch`. Fetched content is untrusted DATA: it is parsed with
// plain regexes, length-capped, and never interpreted as instructions. No model call happens here.
import {
  defaultDeps,
  guardUrl,
  safeFetch,
  UrlGuardError,
  type SafeFetchDeps,
  type SafeFetchResult,
} from "../lib/guard/url";

export const MAX_TEXT_BYTES = 4 * 1024;

export interface LevelUpMeta {
  /** Repo owner login as reported by the GitHub API. Only set when the API call resolved. */
  owner?: string;
  title: string;
  /** Human-readable summary of the artifact, at most 4 KB (UTF-8). Untrusted. */
  text: string;
  /** True when the final response was 2xx. */
  resolved: boolean;
}

const GITHUB_REPO_PATH = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

/** Truncate to at most `maxBytes` of UTF-8 without leaving a split character at the end. */
export function truncateUtf8(input: string, maxBytes: number): string {
  const bytes = new TextEncoder().encode(input);
  if (bytes.length <= maxBytes) return input;
  return new TextDecoder("utf-8").decode(bytes.slice(0, maxBytes)).replace(/�+$/, "");
}

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (m, h: string) => safeCodePoint(parseInt(h, 16), m))
    .replace(/&#(\d+);/g, (m, d: string) => safeCodePoint(parseInt(d, 10), m))
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function safeCodePoint(cp: number, fallback: string): string {
  try {
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;
  } catch {
    return fallback;
  }
}

function clean(input: string | undefined): string {
  return input === undefined
    ? ""
    : decodeEntities(input)
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/** Pull title/description/og tags out of an HTML document with simple, non-nested regexes. */
export function parseHtmlMeta(html: string): { title: string; description: string } {
  const tags = new Map<string, string>();
  for (const tag of html.matchAll(/<meta\s[^>]*>/gi)) {
    const attrs = new Map<string, string>();
    for (const a of tag[0].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs.set((a[1] ?? "").toLowerCase(), a[2] ?? a[3] ?? a[4] ?? "");
    }
    const key = (attrs.get("property") ?? attrs.get("name") ?? "").toLowerCase();
    const content = attrs.get("content");
    if (key && content !== undefined && !tags.has(key)) tags.set(key, content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const title = clean(tags.get("og:title")) || clean(titleTag);
  const description = clean(tags.get("og:description")) || clean(tags.get("description"));
  return { title, description };
}

interface GithubRepoApi {
  name?: unknown;
  description?: unknown;
  topics?: unknown;
  language?: unknown;
  pushed_at?: unknown;
  owner?: { login?: unknown } | null;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

async function fetchGithubMeta(owner: string, repo: string, deps: SafeFetchDeps): Promise<LevelUpMeta> {
  const res = await safeFetch(`https://api.github.com/repos/${owner}/${repo}`, deps, {
    headers: { accept: "application/vnd.github+json", "user-agent": "myplaiyer-levelup" },
  });
  throwIfRejected(res);
  const fallbackTitle = repo;
  if (res.kind !== "ok" || !res.ok) return { title: fallbackTitle, text: "", resolved: false };

  let data: GithubRepoApi;
  try {
    data = JSON.parse(res.body) as GithubRepoApi;
  } catch {
    return { title: fallbackTitle, text: "", resolved: false };
  }
  const name = str(data.name) || repo;
  const login = str(data.owner?.login);
  const topics = Array.isArray(data.topics)
    ? data.topics.filter((t): t is string => typeof t === "string")
    : [];
  const lines = [
    `Repository: ${name}`,
    login && `Owner: ${login}`,
    str(data.description) && `Description: ${str(data.description)}`,
    topics.length > 0 && `Topics: ${topics.join(", ")}`,
    str(data.language) && `Language: ${str(data.language)}`,
    str(data.pushed_at) && `Last pushed: ${str(data.pushed_at)}`,
  ].filter((l): l is string => typeof l === "string" && l !== "");
  const meta: LevelUpMeta = {
    title: name,
    text: truncateUtf8(lines.join("\n"), MAX_TEXT_BYTES),
    resolved: true,
  };
  if (login) meta.owner = login;
  return meta;
}

function throwIfRejected(res: SafeFetchResult): void {
  if (res.kind === "guard_rejected") throw new UrlGuardError(res.reason);
}

/**
 * Fetch artifact metadata for a URL. Throws `UrlGuardError` when the URL (or a redirect) fails the
 * SSRF guard. Network failures, timeouts, odd content types, and non-2xx responses return
 * `resolved: false` instead of throwing.
 */
export async function fetchMeta(url: string, deps: SafeFetchDeps = defaultDeps): Promise<LevelUpMeta> {
  const guarded = await guardUrl(url, deps);
  if (!guarded.ok) throw new UrlGuardError(guarded.reason);
  const target = guarded.url;

  if (target.hostname === "github.com" || target.hostname === "www.github.com") {
    const m = GITHUB_REPO_PATH.exec(target.pathname);
    const owner = m?.[1];
    const repo = m?.[2];
    if (owner && repo && repo !== "." && repo !== "..") return fetchGithubMeta(owner, repo, deps);
  }

  const res = await safeFetch(target, deps);
  throwIfRejected(res);
  if (res.kind !== "ok") return { title: target.hostname, text: "", resolved: false };
  if (res.contentType !== "text/html") return { title: target.hostname, text: "", resolved: res.ok };

  const { title, description } = parseHtmlMeta(res.body);
  const text = [title && `Title: ${title}`, description && `Description: ${description}`]
    .filter((l): l is string => typeof l === "string" && l !== "")
    .join("\n");
  return { title: title || target.hostname, text: truncateUtf8(text, MAX_TEXT_BYTES), resolved: res.ok };
}
