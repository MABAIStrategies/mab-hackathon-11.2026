// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Category, Player } from "../../contracts";
import { toFightStats } from "./stats";

const ALL_CATEGORIES: Category[] = [
  "ai_fluency",
  "agentic_frameworks",
  "harness_engineering",
  "coding",
  "safety_compliance",
  "cybersecurity",
  "database_integrations",
  "deploy_devops",
];

function playerWith(ratings: Partial<Record<Category, number>>, omit: Category[] = []): Player {
  return {
    handle: "tester",
    name: "Tester",
    title: "Test Player",
    ovr: 50,
    level: 1,
    xp: 0,
    archetype: "builder",
    categories: ALL_CATEGORIES.filter((c) => !omit.includes(c)).map((category) => ({
      category,
      rating: ratings[category] ?? 40,
      band: 1,
      artifactCount: 0,
    })),
  };
}

function uniformPlayer(rating: number): Player {
  const ratings: Partial<Record<Category, number>> = {};
  ALL_CATEGORIES.forEach((c) => (ratings[c] = rating));
  return playerWith(ratings);
}

describe("toFightStats", () => {
  it("maps a 40-floor player to 4 in every stat, initiative 4, hp 90", () => {
    const result = toFightStats(uniformPlayer(40));
    expect(result).toEqual({
      atk: 4,
      mag: 4,
      def: 4,
      spd: 4,
      int: 4,
      vit: 4,
      arm: 4,
      initiative: 4,
      hp: 90,
    });
  });

  it("maps a 99 player to 10 in every stat and hp 150", () => {
    const result = toFightStats(uniformPlayer(99));
    expect(result).toEqual({
      atk: 10,
      mag: 10,
      def: 10,
      spd: 10,
      int: 10,
      vit: 10,
      arm: 10,
      initiative: 10,
      hp: 150,
    });
  });

  it("maps each stat from its category and rounds half-up", () => {
    const player = playerWith({
      coding: 53,
      ai_fluency: 69,
      cybersecurity: 45,
      deploy_devops: 45,
    });
    const result = toFightStats(player);
    expect(result.atk).toBe(5);
    expect(result.mag).toBe(7);
    expect(result.def).toBe(5);
    expect(result.initiative).toBe(5);
  });

  it("derives hp from vit as 50 + vit * 10", () => {
    const player = playerWith({ safety_compliance: 72 });
    const result = toFightStats(player);
    expect(result.vit).toBe(7);
    expect(result.hp).toBe(120);
  });

  it("counts a category missing from the array as rating 40", () => {
    const player = playerWith({ coding: 99 }, ["coding"]);
    const result = toFightStats(player);
    expect(result.atk).toBe(4);
    expect(result.initiative).toBe(4);
    expect(result.hp).toBe(90);
  });

  it("does not mutate the player it reads", () => {
    const player = uniformPlayer(70);
    const snapshot = JSON.parse(JSON.stringify(player));
    toFightStats(player);
    expect(player).toEqual(snapshot);
  });
});
