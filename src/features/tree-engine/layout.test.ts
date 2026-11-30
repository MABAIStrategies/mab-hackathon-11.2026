import { describe, expect, it } from "vitest";
import type { SkillNode } from "../../contracts";
import { CATEGORY_ORDER } from "../../engine";
import { MAGIC_NODES } from "../../data/taxonomy";
import { DEFAULT_LAYOUT, armAngle, computeLayout, deriveEdges, hash01 } from "./layout";

const angleOf = (x: number, z: number) => Math.atan2(z, x);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe("computeLayout", () => {
  const layout = computeLayout(MAGIC_NODES);

  it("is deterministic, including for reordered input", () => {
    expect(computeLayout(MAGIC_NODES)).toEqual(layout);
    const shuffled = [...MAGIC_NODES].reverse();
    const again = computeLayout(shuffled);
    for (const n of layout.nodes) expect(again.byId.get(n.id)?.position).toEqual(n.position);
  });

  it("lays out every node once, in input order", () => {
    expect(layout.nodes.map((n) => n.id)).toEqual(MAGIC_NODES.map((n) => n.id));
  });

  it("makes 8 arms in CATEGORY_ORDER, evenly spaced", () => {
    expect(layout.arms.map((a) => a.category)).toEqual([...CATEGORY_ORDER]);
    expect(layout.arms).toHaveLength(8);
    for (let i = 1; i < 8; i++) {
      const step = wrap(layout.arms[i]!.angle - layout.arms[i - 1]!.angle);
      expect(step).toBeCloseTo(Math.PI / 4, 5);
    }
  });

  it("sets distance from the center by tier", () => {
    for (const n of layout.nodes) {
      const expected = DEFAULT_LAYOUT.baseRadius + (n.tier - 1) * DEFAULT_LAYOUT.tierStep;
      expect(n.radius).toBeCloseTo(expected, 5);
      const [x, , z] = n.position;
      expect(Math.hypot(x, z)).toBeCloseTo(expected, 3);
    }
  });

  it("keeps every node inside its own arm's sector", () => {
    for (const n of layout.nodes) {
      const arm = layout.arms[n.arm]!;
      expect(arm.category).toBe(n.category);
      const [x, , z] = n.position;
      expect(Math.abs(wrap(angleOf(x, z) - arm.angle))).toBeLessThan(Math.PI / 8);
    }
  });

  it("spreads same-tier siblings to distinct positions", () => {
    const seen = new Set(layout.nodes.map((n) => n.position.join(",")));
    expect(seen.size).toBe(layout.nodes.length);
    const siblings = layout.nodes.filter((n) => n.category === "coding" && n.tier === 2);
    expect(siblings.length).toBeGreaterThan(1);
    expect(new Set(siblings.map((s) => s.angle)).size).toBe(siblings.length);
  });

  it("keeps vertical wobble small and stable", () => {
    for (const n of layout.nodes) expect(Math.abs(n.position[1])).toBeLessThanOrEqual(DEFAULT_LAYOUT.wobble);
    expect(hash01("a")).toBe(hash01("a"));
    expect(hash01("a")).not.toBe(hash01("b"));
    expect(hash01("a")).toBeGreaterThanOrEqual(0);
    expect(hash01("a")).toBeLessThan(1);
  });

  it("reports the outer extent from the deepest tier", () => {
    expect(layout.extent).toBeCloseTo(DEFAULT_LAYOUT.baseRadius + 3 * DEFAULT_LAYOUT.tierStep, 5);
  });

  it("honors a custom arm order and appends unknown categories", () => {
    const node = (id: string, category: string): SkillNode =>
      ({ id, tree: "weapon", label: id, category, tier: 1, prereqs: [] }) as unknown as SkillNode;
    const custom = computeLayout([node("a", "zeta"), node("b", "alpha")], { armOrder: ["alpha"] });
    expect(custom.arms.map((a) => a.category)).toEqual(["alpha", "zeta"]);
    expect(custom.byId.get("b")?.arm).toBe(0);
    expect(custom.byId.get("a")?.arm).toBe(1);
    expect(armAngle(0, 2)).toBeCloseTo(-Math.PI / 2, 5);
  });

  it("handles an empty tree", () => {
    const empty = computeLayout([]);
    expect(empty.nodes).toEqual([]);
    expect(empty.arms).toHaveLength(8);
  });
});

describe("deriveEdges", () => {
  it("draws one edge per known prereq", () => {
    const edges = deriveEdges(MAGIC_NODES);
    const expected = MAGIC_NODES.reduce((sum, n) => sum + n.prereqs.length, 0);
    expect(edges).toHaveLength(expected);
    const ids = new Set(MAGIC_NODES.map((n) => n.id));
    for (const e of edges) {
      expect(ids.has(e.from)).toBe(true);
      expect(ids.has(e.to)).toBe(true);
    }
  });

  it("points from prereq to node and skips unknown prereqs", () => {
    const base = { tree: "magic", category: "coding", tier: 1 } as const;
    const nodes = [
      { ...base, id: "a", label: "A", prereqs: [] },
      { ...base, id: "b", label: "B", tier: 2, prereqs: ["a", "ghost"] },
    ] as SkillNode[];
    expect(deriveEdges(nodes)).toEqual([{ from: "a", to: "b" }]);
  });

  it("never links a node to a deeper-tier prereq", () => {
    const byId = new Map(MAGIC_NODES.map((n) => [n.id, n]));
    for (const e of deriveEdges(MAGIC_NODES)) {
      expect(byId.get(e.from)!.tier).toBeLessThanOrEqual(byId.get(e.to)!.tier);
    }
  });
});
