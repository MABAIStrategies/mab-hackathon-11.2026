// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createLLM } from "../llm";
import { REDACTION_REQUIRED_ROUTES, withRedaction, type RedactionLogEvent } from "./index";

const SECRETS = {
  email: "jane.doe@example.com",
  phone: "555-123-4567",
  key: "sk-ant-api03-AbCdEf0123456789_xyzXYZ-0001",
  card: "4111 1111 1111 1111",
  ssn: "123-45-6789",
  ip: "203.0.113.42",
  address: "742 Evergreen Terrace Way",
};

describe("withRedaction", () => {
  it("exports the routes that must adopt it", () => {
    expect(REDACTION_REQUIRED_ROUTES).toEqual(["levelup", "scout", "card", "fight", "mannerism"]);
  });

  it("redacts system and string message content before delegating", async () => {
    const delegate = vi.fn(
      async (opts: { system: string; messages: { role: string; content: string }[] }) => opts,
    );
    const safe = withRedaction(delegate);
    await safe({
      system: `Owner email ${SECRETS.email}`,
      messages: [
        { role: "user", content: `Call ${SECRETS.phone}` },
        { role: "assistant", content: "ok" },
      ],
    });
    expect(delegate).toHaveBeenCalledTimes(1);
    const sent = delegate.mock.calls[0]![0];
    expect(sent.system).toBe("Owner email [EMAIL]");
    expect(sent.messages[0]!.content).toBe("Call [PHONE]");
    expect(sent.messages[1]!.content).toBe("ok");
  });

  it("redacts text blocks and tool_result content; leaves other blocks untouched", () => {
    const delegate = vi.fn((opts: unknown) => opts);
    const image = { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } };
    const toolUse = { type: "tool_use", id: "t1", name: "x", input: { note: "unchanged" } };
    const out = withRedaction(delegate)({
      system: "s",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `key ${SECRETS.key}`, cache_control: { type: "ephemeral" } },
            image,
            { type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: SECRETS.ssn }] },
            { type: "tool_result", tool_use_id: "t2", content: `ip ${SECRETS.ip}` },
          ],
        },
        { role: "assistant", content: [toolUse] },
      ],
    }) as { messages: { content: unknown[] }[] };
    const blocks = out.messages[0]!.content as Record<string, unknown>[];
    expect(blocks[0]).toEqual({ type: "text", text: "key [SECRET]", cache_control: { type: "ephemeral" } });
    expect(blocks[1]).toBe(image);
    expect(blocks[2]).toEqual({
      type: "tool_result",
      tool_use_id: "t1",
      content: [{ type: "text", text: "[SSN]" }],
    });
    expect(blocks[3]).toEqual({ type: "tool_result", tool_use_id: "t2", content: "ip [IP]" });
    expect(out.messages[1]!.content[0]).toBe(toolUse);
  });

  it("does not mutate the caller's options object", async () => {
    const opts = {
      system: SECRETS.email,
      messages: [{ role: "user", content: [{ type: "text", text: SECRETS.phone }] }],
    };
    const snapshot = JSON.parse(JSON.stringify(opts));
    await withRedaction(async (o: typeof opts) => o)(opts);
    expect(opts).toEqual(snapshot);
  });

  it("returns the delegate's result unchanged (same reference)", async () => {
    const result = { text: "reply with jane.doe@example.com", data: { x: 1 } };
    const delegate = vi.fn(async (opts: { system: string; messages: never[] }) => {
      expect(opts.system).toBe("");
      return result;
    });
    const safe = withRedaction(delegate);
    await expect(safe({ system: "", messages: [] })).resolves.toBe(result);
    expect(delegate).toHaveBeenCalledTimes(1);
  });

  it("logs hit counts only and never an original value", async () => {
    const lines: string[] = [];
    const events: RedactionLogEvent[] = [];
    const logger = vi.fn((e: RedactionLogEvent) => {
      events.push(e);
      lines.push(JSON.stringify(e));
    });
    const safe = withRedaction(async (o: unknown) => o, { logger, route: "levelup" });
    await safe({
      system: `${SECRETS.email} ${SECRETS.address}`,
      messages: [
        { role: "user", content: `${SECRETS.phone} ${SECRETS.card} ${SECRETS.ssn}` },
        { role: "user", content: [{ type: "text", text: `${SECRETS.ip} token=${SECRETS.key}` }] },
      ],
    });
    expect(logger).toHaveBeenCalledTimes(1);
    expect(events[0]).toEqual({
      event: "redaction",
      route: "levelup",
      hits: { EMAIL: 1, PHONE: 1, ADDRESS: 1, IP: 1, SECRET: 1, SSN: 1, CARD: 1 },
      total: 7,
    });
    const logged = lines.join("\n");
    for (const value of Object.values(SECRETS)) expect(logged).not.toContain(value);
    expect(logged).not.toMatch(/\d{3}-\d{2}-\d{4}|@|sk-ant/);
  });

  it("defaults to a no-op logger and survives a throwing logger", async () => {
    const delegate = vi.fn(async (o: unknown) => o);
    await expect(withRedaction(delegate)({ system: "x", messages: [] })).resolves.toBeDefined();
    const throwing = withRedaction(delegate, {
      logger: () => {
        throw new Error("log sink down");
      },
    });
    await expect(throwing({ system: "x", messages: [] })).resolves.toBeDefined();
    expect(delegate).toHaveBeenCalledTimes(2);
  });

  it("wraps llm.complete in mock mode and keeps its signature", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "redact-fixtures-"));
    writeFileSync(path.join(dir, "fast.default.json"), JSON.stringify({ text: "hello" }));
    const llm = createLLM({ env: { LLM_MOCK: "1" }, fixturesDir: dir });
    const spy = vi.spyOn(llm, "complete");
    const safeComplete = withRedaction(llm.complete);
    const res = await safeComplete({
      alias: "fast",
      system: `about ${SECRETS.email}`,
      messages: [{ role: "user", content: `ring ${SECRETS.phone}` }],
      maxTokens: 16,
    });
    expect(res.text).toBe("hello");
    expect(res.model).toBe("claude-haiku-5-5");
    // spy was installed after wrapping, so confirm redaction through a second wrapped spy instead.
    spy.mockRestore();
    const inner = vi.fn(llm.complete);
    await withRedaction(inner)({
      alias: "fast",
      system: `about ${SECRETS.email}`,
      messages: [{ role: "user", content: `ring ${SECRETS.phone}` }],
      maxTokens: 16,
    });
    expect(inner.mock.calls[0]![0].system).toBe("about [EMAIL]");
    expect(inner.mock.calls[0]![0].messages[0]!.content).toBe("ring [PHONE]");
  });
});
