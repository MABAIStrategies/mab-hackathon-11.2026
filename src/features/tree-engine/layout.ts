/**
 * Pure, deterministic layout for the constellation. No three.js, no DOM, no randomness.
 *
 *  - Each category is an "arm": its angle follows its index in `armOrder` (CATEGORY_ORDER by default).
 *  - Tier sets the distance from the center (tier 1 is closest).
 *  - Siblings (same arm and tier) fan out around the arm's angle, ordered by id.
 *  - Edges come from `prereqs` (prereq -> node); unknown prereq ids are skipped.
 */
import type { SkillNode } from "../../contracts";
import { CATEGORY_ORDER } from "../../engine";

export type Vec3 = readonly [number, number, number];

export interface TreeEdge {
  from: string;
  to: string;
}

export interface LayoutOptions {
  /** Arm order. Defaults to CATEGORY_ORDER. Categories not listed get extra arms after the listed ones. */
  armOrder?: readonly string[];
  /** Radius of tier 1. */
  baseRadius?: number;
  /** Radius added per tier. */
  tierStep?: number;
  /** Max angular spacing between siblings, in radians. */
  siblingSpread?: number;
  /** Max vertical wobble (+/-) per node. */
  wobble?: number;
}

export interface LayoutNode {
  id: string;
  category: string;
  tier: number;
  /** Index of the node's arm. */
  arm: number;
  /** Angle of the node around the center, in radians. */
  angle: number;
  radius: number;
  position: Vec3;
}

export interface ArmInfo {
  category: string;
  index: number;
  /** Angle of the arm's spine, in radians. */
  angle: number;
  /** Where the arm label sits (just past the outermost tier). */
  labelPosition: Vec3;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  byId: ReadonlyMap<string, LayoutNode>;
  arms: ArmInfo[];
  /** Radius of the outermost possible node (tier 4), for camera framing. */
  extent: number;
}

export const DEFAULT_LAYOUT: Required<Omit<LayoutOptions, "armOrder">> = {
  baseRadius: 3,
  tierStep: 2.1,
  siblingSpread: 0.2,
  wobble: 0.45,
};

const MAX_TIER = 4;

/** FNV-1a, mapped to [0, 1). Same id always gives the same number. */
export function hash01(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

export function armAngle(index: number, armCount: number): number {
  // Arm 0 points up the screen (-z), then clockwise seen from above.
  return -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(1, armCount);
}

function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

export function computeLayout(nodes: readonly SkillNode[], options: LayoutOptions = {}): TreeLayout {
  const opt = { ...DEFAULT_LAYOUT, ...options };
  const armOrder = [...(options.armOrder ?? CATEGORY_ORDER)];
  for (const n of nodes) if (!armOrder.includes(n.category)) armOrder.push(n.category);
  const armCount = armOrder.length;
  const sector = (2 * Math.PI) / Math.max(1, armCount);

  // Group siblings by arm + tier, in a stable (id-sorted) order.
  const groups = new Map<string, SkillNode[]>();
  for (const n of nodes) {
    const key = `${n.category}|${n.tier}`;
    const list = groups.get(key);
    if (list) list.push(n);
    else groups.set(key, [n]);
  }
  for (const list of groups.values()) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const laid: LayoutNode[] = [];
  for (const list of groups.values()) {
    const count = list.length;
    list.forEach((node, k) => {
      const arm = armOrder.indexOf(node.category);
      const radius = opt.baseRadius + (node.tier - 1) * opt.tierStep;
      // Fan siblings out, but never beyond ~70% of the arm's sector, so neighboring arms stay apart.
      const step = Math.min(opt.siblingSpread, (sector * 0.7) / Math.max(1, count));
      const angle = armAngle(arm, armCount) + (k - (count - 1) / 2) * step;
      const y = (hash01(node.id) - 0.5) * 2 * opt.wobble;
      laid.push({
        id: node.id,
        category: node.category,
        tier: node.tier,
        arm,
        angle: round(angle),
        radius: round(radius),
        position: [round(Math.cos(angle) * radius), round(y), round(Math.sin(angle) * radius)],
      });
    });
  }
  // Keep the caller's node order so instance index === input index.
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  laid.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  const extent = opt.baseRadius + (MAX_TIER - 1) * opt.tierStep;
  const labelRadius = extent + 2.6;
  const arms: ArmInfo[] = armOrder.map((category, index) => {
    const angle = armAngle(index, armCount);
    return {
      category,
      index,
      angle: round(angle),
      labelPosition: [round(Math.cos(angle) * labelRadius), 0, round(Math.sin(angle) * labelRadius)],
    };
  });

  return { nodes: laid, byId: new Map(laid.map((n) => [n.id, n])), arms, extent };
}

/** prereq -> node edges, in input order. Unknown prereq ids are ignored. */
export function deriveEdges(nodes: readonly SkillNode[]): TreeEdge[] {
  const ids = new Set(nodes.map((n) => n.id));
  const edges: TreeEdge[] = [];
  for (const n of nodes) for (const p of n.prereqs) if (ids.has(p)) edges.push({ from: p, to: n.id });
  return edges;
}
