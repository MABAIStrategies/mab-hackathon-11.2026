import { describe, expect, it } from "vitest";
import { handleLevelUp } from "./handler";
import { html, makeDeps } from "./testUtils";

function post(body: unknown, raw = false): Request {
  return new Request("https://app.example/api/levelup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

describe("POST /api/levelup", () => {
  it("returns { meta } for a url request", async () => {
    const { deps } = makeDeps({ "https://site.example/": () => html("<title>Hi</title>") });
    const res = await handleLevelUp(post({ url: "https://site.example/" }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ meta: { title: "Hi", text: "Title: Hi", resolved: true } });
  });

  it("claim-only request returns { meta: null, claim } and never fetches", async () => {
    const { deps, calls } = makeDeps({});
    const res = await handleLevelUp(post({ claim: { node_id: "kubernetes" } }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ meta: null, claim: { node_id: "kubernetes" } });
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["invalid JSON", "{not json", true],
    ["empty object", {}, false],
    ["unknown key", { url: "https://a.example/", extra: 1 }, false],
    ["http url", { url: "http://a.example/" }, false],
    ["non-string url", { url: 5 }, false],
    ["empty claim node", { claim: { node_id: "" } }, false],
    ["array body", [], false],
    ["null body", null, false],
  ])("400 invalid_request on %s", async (_name, body, raw) => {
    const { deps, calls } = makeDeps({});
    const res = await handleLevelUp(post(body, raw), deps);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request" });
    expect(calls).toHaveLength(0);
  });

  it("400 on an oversized body", async () => {
    const { deps } = makeDeps({});
    const res = await handleLevelUp(post({ url: `https://a.example/${"x".repeat(20_000)}` }), deps);
    expect(res.status).toBe(400);
  });

  it("400 url_rejected for SSRF targets, without echoing the input", async () => {
    const { deps, calls } = makeDeps({}, { "internal.example": ["10.0.0.5"] });
    for (const url of ["https://127.0.0.1/", "https://169.254.169.254/", "https://internal.example/secret"]) {
      const res = await handleLevelUp(post({ url }), deps);
      const text = await res.text();
      expect(res.status).toBe(400);
      expect(JSON.parse(text)).toEqual({ error: "url_rejected" });
      expect(text).not.toContain("127.0.0.1");
      expect(text).not.toContain("internal.example");
    }
    expect(calls).toHaveLength(0);
  });

  it("sets no-store and json content type", async () => {
    const { deps } = makeDeps({});
    const res = await handleLevelUp(post({ claim: { node_id: "x" } }), deps);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toBe("application/json");
  });
});
