// withRedaction (SEC-01 AC-2): a higher-order wrapper around a `complete`-shaped function.
// It redacts `system` and every message's content before delegating, and returns the delegate's
// result unchanged. It does not import llm.ts or any AI SDK; it works on the options' shape only.
import { addHits, emptyHits, redact, totalHits, type RedactionHits } from "./redact";

/** Routes that must wrap their `complete()` call with `withRedaction` (AC-2). */
export const REDACTION_REQUIRED_ROUTES = ["levelup", "scout", "card", "fight", "mannerism"] as const;
export type RedactionRoute = (typeof REDACTION_REQUIRED_ROUTES)[number];

/** What the logger receives: counts only. It never carries original or redacted text (AC-4). */
export interface RedactionLogEvent {
  event: "redaction";
  route?: string;
  hits: RedactionHits;
  total: number;
}
export type RedactionLogger = (event: RedactionLogEvent) => void;

export interface WithRedactionOptions {
  /** Defaults to a no-op. Receives hit counts only. */
  logger?: RedactionLogger;
  /** Free-form route label included in the log event, e.g. "levelup". */
  route?: string;
}

const noopLogger: RedactionLogger = () => {};

type Hits = RedactionHits;

function redactString(value: string, hits: Hits): string {
  const result = redact(value);
  addHits(hits, result.hits);
  return result.text;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Redacts a content block if it carries text. Other blocks (images, tool_use input) pass through. */
function redactBlock(block: unknown, hits: Hits): unknown {
  if (!isRecord(block)) return block;
  if (block.type === "text" && typeof block.text === "string") {
    return { ...block, text: redactString(block.text, hits) };
  }
  // A tool_result is text we send to the model, so its content is redacted too.
  if (block.type === "tool_result" && block.content !== undefined) {
    return { ...block, content: redactContent(block.content, hits) };
  }
  return block;
}

function redactContent(content: unknown, hits: Hits): unknown {
  if (typeof content === "string") return redactString(content, hits);
  if (Array.isArray(content)) return content.map((b) => redactBlock(b, hits));
  return content;
}

/**
 * Returns a redacted copy of `complete()` options plus the hit counts. Never mutates the input.
 * Unknown shapes pass through untouched (safe default for a manual call with odd input).
 */
export function redactCompleteOptions<O>(opts: O): { opts: O; hits: RedactionHits } {
  const hits = emptyHits();
  if (!isRecord(opts)) return { opts, hits };
  const copy: Record<string, unknown> = { ...opts };
  if (typeof copy.system === "string") copy.system = redactString(copy.system, hits);
  if (Array.isArray(copy.messages)) {
    copy.messages = copy.messages.map((m: unknown) =>
      isRecord(m) && "content" in m ? { ...m, content: redactContent(m.content, hits) } : m,
    );
  }
  return { opts: copy as O, hits };
}

/**
 * Wraps a `complete`-shaped function so every call is redacted first. The returned function has the
 * same type as `fn` (generic signatures such as `complete<T>` are preserved).
 *
 * @example
 *   const safeComplete = withRedaction(complete, { route: "levelup" });
 */
export function withRedaction<F extends (opts: never) => unknown>(
  fn: F,
  options: WithRedactionOptions = {},
): F {
  const logger = options.logger ?? noopLogger;
  const wrapped = (opts: unknown): unknown => {
    const { opts: safe, hits } = redactCompleteOptions(opts);
    try {
      logger({ event: "redaction", route: options.route, hits: { ...hits }, total: totalHits(hits) });
    } catch {
      // Logging must never block or break a model call.
    }
    return (fn as unknown as (o: unknown) => unknown)(safe);
  };
  return wrapped as unknown as F;
}
