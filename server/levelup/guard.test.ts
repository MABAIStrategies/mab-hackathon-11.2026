import { describe, expect, it } from "vitest";
import { guardUrl, isPrivateAddress, safeFetch, MAX_BODY_BYTES } from "../lib/guard/url";
import { html, jsonRes, makeDeps, makeLookup, redirect } from "./testUtils";

const lookup = makeLookup({
  "internal.example": ["10.0.0.5"],
  "mixed.example": ["93.184.216.34", "10.0.0.5"],
});

describe("guardUrl", () => {
  it("accepts a public https host", async () => {
    const r = await guardUrl("https://example.com/a?b=1", { lookup });
    expect(r.ok).toBe(true);
  });

  it("accepts an explicit :443", async () => {
    expect((await guardUrl("https://example.com:443/", { lookup })).ok).toBe(true);
  });

  it.each([
    ["http://example.com", "not_https"],
    ["ftp://example.com", "not_https"],
    ["not a url", "invalid_url"],
    ["https://127.0.0.1/", "ip_literal"],
    ["https://169.254.169.254/latest/meta-data", "ip_literal"],
    ["https://[::1]/", "ip_literal"],
    ["https://2130706433/", "ip_literal"],
    ["https://example.com:8443/", "bad_port"],
    ["https://user:pw@example.com/", "userinfo"],
    ["https://user@example.com/", "userinfo"],
    ["https://internal.example/", "private_address"],
    ["https://mixed.example/", "private_address"],
  ])("rejects %s (%s)", async (url, reason) => {
    const r = await guardUrl(url, { lookup });
    expect(r).toEqual({ ok: false, reason });
  });

  it("rejects when DNS fails or returns nothing", async () => {
    const failing = await guardUrl("https://x.example/", {
      lookup: () => Promise.reject(new Error("ENOTFOUND")),
    });
    expect(failing).toEqual({ ok: false, reason: "dns_failed" });
    const empty = await guardUrl("https://x.example/", { lookup: async () => [] });
    expect(empty).toEqual({ ok: false, reason: "dns_failed" });
  });
});

describe("isPrivateAddress", () => {
  it.each([
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "127.0.0.1",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.0.1",
    "100.127.255.255",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "::ffff:10.0.0.5",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a00:1",
    "not-an-ip",
  ])("%s is private", (addr) => {
    expect(isPrivateAddress(addr)).toBe(true);
  });

  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "172.15.0.1",
    "172.32.0.1",
    "100.63.255.255",
    "100.128.0.1",
    "2606:2800:220:1:248:1893:25c8:1946",
    "::ffff:8.8.8.8",
  ])("%s is public", (addr) => {
    expect(isPrivateAddress(addr)).toBe(false);
  });
});

describe("safeFetch", () => {
  it("refuses http:// without any request", async () => {
    const { deps, calls } = makeDeps({});
    const r = await safeFetch("http://example.com/", deps);
    expect(r).toEqual({ kind: "guard_rejected", reason: "not_https" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a literal loopback / metadata IP without any request", async () => {
    const { deps, calls } = makeDeps({});
    expect(await safeFetch("https://127.0.0.1/", deps)).toMatchObject({ kind: "guard_rejected" });
    expect(await safeFetch("https://169.254.169.254/", deps)).toMatchObject({ kind: "guard_rejected" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a hostname that resolves to 10.0.0.5", async () => {
    const { deps, calls } = makeDeps({}, { "intranet.example": ["10.0.0.5"] });
    const r = await safeFetch("https://intranet.example/", deps);
    expect(r).toEqual({ kind: "guard_rejected", reason: "private_address" });
    expect(calls).toHaveLength(0);
  });

  it("refuses port 8443", async () => {
    const { deps, calls } = makeDeps({});
    expect(await safeFetch("https://example.com:8443/", deps)).toEqual({
      kind: "guard_rejected",
      reason: "bad_port",
    });
    expect(calls).toHaveLength(0);
  });

  it("rejects a redirect chain whose 2nd hop lands on a private host", async () => {
    const { deps, calls } = makeDeps(
      {
        "https://start.example/": () => redirect("https://middle.example/next"),
        "https://middle.example/next": () => redirect("https://internal.example/secret"),
        "https://internal.example/secret": () => html("TOP SECRET"),
      },
      { "internal.example": ["10.0.0.5"] },
    );
    const r = await safeFetch("https://start.example/", deps);
    expect(r).toEqual({ kind: "guard_rejected", reason: "private_address" });
    expect(calls).toEqual(["https://start.example/", "https://middle.example/next"]);
  });

  it("rejects a redirect straight to a metadata IP literal", async () => {
    const { deps, calls } = makeDeps({
      "https://start.example/": () => redirect("https://169.254.169.254/latest"),
    });
    const r = await safeFetch("https://start.example/", deps);
    expect(r).toEqual({ kind: "guard_rejected", reason: "ip_literal" });
    expect(calls).toEqual(["https://start.example/"]);
  });

  it("rejects a redirect downgrade to http", async () => {
    const { deps } = makeDeps({ "https://start.example/": () => redirect("http://example.com/") });
    expect(await safeFetch("https://start.example/", deps)).toEqual({
      kind: "guard_rejected",
      reason: "not_https",
    });
  });

  it("follows 2 redirects but not a 3rd", async () => {
    const { deps, calls } = makeDeps({
      "https://a.example/": () => redirect("https://b.example/"),
      "https://b.example/": () => redirect("https://c.example/"),
      "https://c.example/": () => redirect("https://d.example/"),
      "https://d.example/": () => html("ok"),
    });
    const r = await safeFetch("https://a.example/", deps);
    expect(r).toEqual({ kind: "guard_rejected", reason: "too_many_redirects" });
    expect(calls).toEqual(["https://a.example/", "https://b.example/", "https://c.example/"]);

    const two = makeDeps({
      "https://a.example/": () => redirect("/b"),
      "https://a.example/b": () => redirect("https://c.example/"),
      "https://c.example/": () => html("<title>done</title>"),
    });
    const ok = await safeFetch("https://a.example/", two.deps);
    expect(ok).toMatchObject({ kind: "ok", status: 200, body: "<title>done</title>" });
  });

  it("always requests with redirect: manual", async () => {
    const seen: (RequestRedirect | undefined)[] = [];
    const deps = {
      lookup,
      fetch: (async (_u: RequestInfo | URL, init?: RequestInit) => {
        seen.push(init?.redirect);
        return html("x");
      }) as typeof fetch,
    };
    await safeFetch("https://example.com/", deps);
    expect(seen).toEqual(["manual"]);
  });

  it("truncates an oversized body at 200 KB", async () => {
    const big = "a".repeat(MAX_BODY_BYTES * 2);
    const { deps } = makeDeps({ "https://big.example/": () => html(big) });
    const r = await safeFetch("https://big.example/", deps);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.body.length).toBe(MAX_BODY_BYTES);
    expect(r.truncated).toBe(true);
  });

  it("does not flag a body of exactly 200 KB as truncated", async () => {
    const exact = "b".repeat(MAX_BODY_BYTES);
    const { deps } = makeDeps({ "https://exact.example/": () => html(exact) });
    const r = await safeFetch("https://exact.example/", deps);
    expect(r).toMatchObject({ kind: "ok", truncated: false });
  });

  it("aborts on timeout", async () => {
    const deps = {
      lookup,
      fetch: ((_u: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => rej(init.signal?.reason));
        })) as typeof fetch,
    };
    const r = await safeFetch("https://slow.example/", deps, { timeoutMs: 20 });
    expect(r).toEqual({ kind: "failed", reason: "timeout" });
  });

  it("times out a hung DNS lookup too", async () => {
    const deps = {
      lookup: () => new Promise<never>(() => undefined),
      fetch: (async () => html("x")) as typeof fetch,
    };
    const r = await safeFetch("https://slow-dns.example/", deps, { timeoutMs: 20 });
    expect(r.kind === "failed" || r.kind === "guard_rejected").toBe(true);
  });

  it("allows application/json and rejects other content types", async () => {
    const { deps } = makeDeps({
      "https://api.example/": () => jsonRes({ a: 1 }),
      "https://bin.example/": () =>
        new Response("x", { headers: { "content-type": "application/octet-stream" } }),
      "https://img.example/": () => new Response("x", { headers: { "content-type": "image/png" } }),
    });
    expect(await safeFetch("https://api.example/", deps)).toMatchObject({
      kind: "ok",
      contentType: "application/json",
    });
    expect(await safeFetch("https://bin.example/", deps)).toEqual({
      kind: "failed",
      reason: "unsupported_content_type",
    });
    expect(await safeFetch("https://img.example/", deps)).toEqual({
      kind: "failed",
      reason: "unsupported_content_type",
    });
  });

  it("reports network errors without throwing", async () => {
    const deps = {
      lookup,
      fetch: (async () => Promise.reject(new TypeError("fetch failed"))) as typeof fetch,
    };
    expect(await safeFetch("https://down.example/", deps)).toEqual({ kind: "failed", reason: "network" });
  });
});
