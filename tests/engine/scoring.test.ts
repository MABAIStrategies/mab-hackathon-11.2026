// @vitest-environment node
// Golden tests for the scoring engine (COR-04). Every expected value is an
// explicit literal, hand-computed from the engine formulas. Never recompute
// an expectation with the same formula the engine uses.
import { describe, expect, it } from "vitest";
import { EvidenceSchema, type Category, type Player } from "../../src/contracts";
import { ALL_NODES } from "../../src/data/taxonomy";
import {
  CATEGORY_ORDER,
  buildPlayer,
  decayFactor,
  nodeRecency,
  nodeState,
  provFactor,
  ratingFromRaw,
} from "../../src/engine";
import {
  BASE,
  CORROBORATED_REPO_TODAY,
  KUBERNETES_CLAIM,
  NOW,
  VERIFIED_CERT_TODAY,
  VERIFIED_REPO_18_MONTHS,
  VERIFIED_REPO_TODAY,
} from "./fixtures/evidence";

function byCategory(p: Player, c: Category) {
  const found = p.categories.find((x) => x.category === c);
  if (!found) throw new Error(`missing category ${c}`);
  return found;
}

const OTHER_CATEGORIES_NO_EVIDENCE: Category[] = [
  "ai_fluency",
  "agentic_frameworks",
  "harness_engineering",
  "safety_compliance",
  "cybersecurity",
  "database_integrations",
  "deploy_devops",
];

describe("fixtures satisfy the Evidence contract", () => {
  it.each([
    ["verified repo today", VERIFIED_REPO_TODAY],
    ["verified repo 18 months", VERIFIED_REPO_18_MONTHS],
    ["corroborated repo today", CORROBORATED_REPO_TODAY],
    ["verified cert today", VERIFIED_CERT_TODAY],
    ["kubernetes claim", KUBERNETES_CLAIM],
  ])("%s", (_name, ev) => {
    expect(EvidenceSchema.safeParse(ev).success).toBe(true);
  });
});

describe("AC-1 empty evidence", () => {
  it("gives every category rating 40, band 8, artifactCount 0", () => {
    const p = buildPlayer(BASE, [], ALL_NODES, NOW);
    expect(p.categories.map((c) => c.category)).toEqual([...CATEGORY_ORDER]);
    for (const c of p.categories) {
      expect(c.rating, c.category).toBe(40);
      expect(c.band, c.category).toBe(8);
      expect(c.artifactCount, c.category).toBe(0);
    }
  });

  it("gives ovr 40, xp 0, level 1", () => {
    const p = buildPlayer(BASE, [], ALL_NODES, NOW);
    expect(p.ovr).toBe(40);
    expect(p.xp).toBe(0);
    expect(p.level).toBe(1);
  });
});

describe("AC-1 one verified repo (weight 3, observed today)", () => {
  it("coding rating 53, band 6, artifactCount 1", () => {
    const p = buildPlayer(BASE, [VERIFIED_REPO_TODAY], ALL_NODES, NOW);
    expect(byCategory(p, "coding")).toEqual({ category: "coding", rating: 53, band: 6, artifactCount: 1 });
  });

  it("the other 7 categories stay at rating 40", () => {
    const p = buildPlayer(BASE, [VERIFIED_REPO_TODAY], ALL_NODES, NOW);
    for (const c of OTHER_CATEGORIES_NO_EVIDENCE) {
      expect(byCategory(p, c).rating, c).toBe(40);
      expect(byCategory(p, c).artifactCount, c).toBe(0);
    }
  });

  it("ovr 42, xp 300, level 3", () => {
    const p = buildPlayer(BASE, [VERIFIED_REPO_TODAY], ALL_NODES, NOW);
    expect(p.ovr).toBe(42);
    expect(p.xp).toBe(300);
    expect(p.level).toBe(3);
  });
});

describe("AC-1 decay: same repo at 18 months halves its contribution", () => {
  it("decayFactor(18) is 0.5", () => {
    expect(decayFactor(18)).toBeCloseTo(0.5, 10);
  });

  it("coding rating 47 (raw 1.5)", () => {
    const p = buildPlayer(BASE, [VERIFIED_REPO_18_MONTHS], ALL_NODES, NOW);
    expect(byCategory(p, "coding").rating).toBe(47);
  });
});

describe("AC-1 provenance: corroborated is worth 0.6 of verified", () => {
  it("provFactor(corroborated) is 0.6 and provFactor(verified) is 1", () => {
    expect(provFactor("corroborated")).toBeCloseTo(0.6, 10);
    expect(provFactor("verified")).toBe(1);
  });

  it("corroborated repo today: coding rating 48 (raw 1.8), xp 180, level 2", () => {
    const p = buildPlayer(BASE, [CORROBORATED_REPO_TODAY], ALL_NODES, NOW);
    expect(byCategory(p, "coding").rating).toBe(48);
    expect(p.xp).toBe(180);
    expect(p.level).toBe(2);
  });
});

describe("AC-2 self-claim of deploy_devops.kubernetes adds nothing", () => {
  it("deploy_devops rating 40, band 8, artifactCount 0", () => {
    const p = buildPlayer(BASE, [KUBERNETES_CLAIM], ALL_NODES, NOW);
    expect(byCategory(p, "deploy_devops")).toEqual({
      category: "deploy_devops",
      rating: 40,
      band: 8,
      artifactCount: 0,
    });
  });

  it("nodeState of the claimed node is self_claimed", () => {
    expect(nodeState("deploy_devops.kubernetes", [KUBERNETES_CLAIM])).toBe("self_claimed");
  });

  it("nodeRecency of the claimed node is 0", () => {
    expect(nodeRecency("deploy_devops.kubernetes", [KUBERNETES_CLAIM], NOW)).toBe(0);
  });

  it("claim gives xp 0 and level 1", () => {
    const p = buildPlayer(BASE, [KUBERNETES_CLAIM], ALL_NODES, NOW);
    expect(p.xp).toBe(0);
    expect(p.level).toBe(1);
  });

  it("nodeState of an unlisted node is locked", () => {
    expect(nodeState("deploy_devops.docker", [KUBERNETES_CLAIM])).toBe("locked");
  });
});

describe("AC-1 cert (weight 5) plus repo (weight 3), both verified, today", () => {
  it("coding rating 69 (raw 8), band 5, artifactCount 2", () => {
    const p = buildPlayer(BASE, [VERIFIED_CERT_TODAY, VERIFIED_REPO_TODAY], ALL_NODES, NOW);
    expect(byCategory(p, "coding")).toEqual({ category: "coding", rating: 69, band: 5, artifactCount: 2 });
  });
});

describe("AC-1 rating clamp", () => {
  it("ratingFromRaw(1000) is 99", () => {
    expect(ratingFromRaw(1000)).toBe(99);
  });

  it("ratingFromRaw(0) is 40", () => {
    expect(ratingFromRaw(0)).toBe(40);
  });
});

describe("AC-3 determinism", () => {
  it("100 runs of cert + repo + kubernetes claim are identical", () => {
    const evidence = [VERIFIED_CERT_TODAY, VERIFIED_REPO_TODAY, KUBERNETES_CLAIM];
    const first = buildPlayer(BASE, evidence, ALL_NODES, NOW);
    for (let i = 0; i < 99; i++) {
      expect(buildPlayer(BASE, evidence, ALL_NODES, NOW)).toEqual(first);
    }
  });
});
