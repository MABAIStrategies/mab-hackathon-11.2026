import type { NodeState } from "../../engine";

/** Colors are CSS color strings (hex). `glow` scales halo and edge brightness (0 = flat, 1 = default). */
export interface TreeTheme {
  /** Canvas clear color. `null` leaves the canvas transparent. */
  background: string | null;
  /** One color per node state. MTR-02 extends how these are used; the lookup stays here. */
  stateColors: Record<NodeState, string>;
  /** Tints for locked nodes, cycled per arm so the arms read apart before anything is earned. */
  armTints: readonly string[];
  /** Share of the arm tint a locked node keeps (0 to 1). */
  lockedStrength: number;
  edgeColor: string;
  /** Edge color when both ends are unlocked. */
  edgeLitColor: string;
  coreColor: string;
  labelColor: string;
  glow: number;
}

/** Node states in display order. */
export const NODE_STATES: readonly NodeState[] = ["locked", "self_claimed", "corroborated", "verified"];

/** Design-token variable behind each node state (src/styles/tokens.css). */
export const STATE_TOKEN: Record<NodeState, string> = {
  locked: "--color-locked",
  self_claimed: "--color-self-claimed",
  corroborated: "--color-corroborated",
  verified: "--color-verified",
};

/** Values of tokens.css, used when the CSS variable cannot be read (tests, SSR). */
export const TOKEN_FALLBACK: Record<string, string> = {
  "--color-locked": "#1f2937",
  "--color-self-claimed": "#64748b",
  "--color-corroborated": "#4fd1e8",
  "--color-verified": "#f5c451",
  "--color-bg": "#0b0f1a",
  "--color-text-muted": "#94a3b8",
  "--color-border": "#263248",
};

/** Read a design token from :root, or fall back to the value in tokens.css. */
export function readToken(name: string, fallback: string = TOKEN_FALLBACK[name] ?? "#ffffff"): string {
  try {
    if (typeof document === "undefined") return fallback;
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  } catch {
    return fallback;
  }
}

/** Color of one node. Locked nodes take their arm's tint; every other state uses its token color. */
export function nodeColor(theme: TreeTheme, state: NodeState, arm: number): string {
  if (state !== "locked") return theme.stateColors[state];
  const tint = theme.armTints[arm % Math.max(1, theme.armTints.length)];
  return tint ?? theme.stateColors.locked;
}
