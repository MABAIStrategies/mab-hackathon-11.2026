import { CATEGORY_ORDER } from "../../engine";
import type { Category, CategoryScore, Player } from "../../contracts";

export type CardTier = "bronze" | "silver" | "gold" | "holo";

export const DEFAULT_ARCHETYPE = "Vision-led Operator";

export const CATEGORY_LABELS: Record<Category, string> = {
  ai_fluency: "AI Fluency",
  agentic_frameworks: "Agentic Frameworks",
  harness_engineering: "Harness Engineering",
  coding: "Coding",
  safety_compliance: "Safety & Compliance",
  cybersecurity: "Cybersecurity",
  database_integrations: "Database Integrations",
  deploy_devops: "Deploy & DevOps",
};

/** <70 bronze, 70-84 silver, 85-92 gold, 93+ holo. */
export function tierFor(ovr: number): CardTier {
  if (ovr >= 93) return "holo";
  if (ovr >= 85) return "gold";
  if (ovr >= 70) return "silver";
  return "bronze";
}

/** Top `n` categories by rating (desc); ties broken by CATEGORY_ORDER. */
export function topCategories(categories: readonly CategoryScore[], n = 3): CategoryScore[] {
  const order = (c: Category) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...categories]
    .sort((a, b) => b.rating - a.rating || order(a.category) - order(b.category))
    .slice(0, n);
}

/** Average band across categories, rounded. 0 when there are none. */
export function averageBand(categories: readonly CategoryScore[]): number {
  if (categories.length === 0) return 0;
  return Math.round(categories.reduce((s, c) => s + c.band, 0) / categories.length);
}

export function totalArtifacts(categories: readonly CategoryScore[]): number {
  return categories.reduce((s, c) => s + c.artifactCount, 0);
}

export function archetypeFor(player: Pick<Player, "archetype">): string {
  const a = player.archetype?.trim();
  return a ? a : DEFAULT_ARCHETYPE;
}

export interface XpProgress {
  floor: number;
  next: number;
  /** 0..1 */
  fraction: number;
}

/** Level L starts at xp 50*(L-1)^2 (inverse of levelFor). Placeholder bar. */
export function xpProgress(xp: number, level: number): XpProgress {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const L = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  const floor = 50 * (L - 1) ** 2;
  const next = 50 * L ** 2;
  const fraction = Math.min(1, Math.max(0, (safeXp - floor) / (next - floor)));
  return { floor, next, fraction };
}
