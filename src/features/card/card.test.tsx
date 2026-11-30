import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataProvider, FALLBACK_BASE } from "../../app/data";
import type { Evidence } from "../../contracts";
import CardSlot, { PlayerCard } from "./index";
import { archetypeFor, averageBand, tierFor, topCategories, xpProgress } from "./model";

afterEach(cleanup);

const NOW = new Date("2026-11-30T00:00:00Z");
const ev = (
  id: string,
  nodes: string[],
  weight: Evidence["weight"],
  provenance: Evidence["provenance"],
): Evidence => ({
  id,
  artifact_url: "https://github.com/MABAIStrategies/x",
  type: "repo",
  provenance,
  skill_nodes: nodes,
  weight,
  observed_at: "2026-11-01T00:00:00Z",
  classified_by: "human",
  redacted: false,
  title: id,
});

function renderCard(evidence: Evidence[], base = FALLBACK_BASE, onStatClick?: (s: string) => void) {
  return render(
    <DataProvider seed={{ base, evidence }} now={NOW}>
      <PlayerCard onStatClick={onStatClick} />
    </DataProvider>,
  );
}

describe("model helpers", () => {
  it("maps OVR to tiers at the boundaries", () => {
    expect([69, 70, 84, 85, 92, 93].map(tierFor)).toEqual([
      "bronze",
      "silver",
      "silver",
      "gold",
      "gold",
      "holo",
    ]);
  });
  it("sorts top categories by rating then CATEGORY_ORDER", () => {
    const mk = (category: never, rating: number) => ({ category, rating, band: 4, artifactCount: 1 });
    const top = topCategories([
      mk("coding" as never, 80),
      mk("ai_fluency" as never, 80),
      mk("cybersecurity" as never, 90),
      mk("deploy_devops" as never, 50),
    ]);
    expect(top.map((c) => c.category)).toEqual(["cybersecurity", "ai_fluency", "coding"]);
  });
  it("averages band, falls back on archetype, and computes xp progress", () => {
    expect(
      averageBand([
        { category: "coding", rating: 50, band: 3, artifactCount: 0 },
        { category: "ai_fluency", rating: 50, band: 4, artifactCount: 0 },
      ]),
    ).toBe(4);
    expect(averageBand([])).toBe(0);
    expect(archetypeFor({ archetype: "  " })).toBe("Vision-led Operator");
    expect(archetypeFor({ archetype: "Builder" })).toBe("Builder");
    expect(xpProgress(250, 3)).toEqual({ floor: 200, next: 450, fraction: 0.2 });
    expect(xpProgress(0, 1).fraction).toBe(0);
  });
});

describe("PlayerCard", () => {
  it("renders identity, OVR, level, archetype and exactly 3 category buttons with human labels", () => {
    renderCard([
      ev("a", ["ai_fluency.prompting_basics"], 5, "verified"),
      ev("b", ["ai_fluency.context_engineering"], 3, "verified"),
    ]);
    expect(screen.getByRole("heading", { name: "Mark Bockrath" })).toBeTruthy();
    expect(screen.getByText(FALLBACK_BASE.title)).toBeTruthy();
    expect(screen.getByTestId("archetype").textContent).toBe("Vision-led Operator");
    expect(screen.getByTestId("level").textContent).toMatch(/^LVL \d+$/);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.getByTestId("stat-ovr").textContent).toMatch(/OVR\d+/);
    expect(screen.getByTestId("ovr-band").textContent).toMatch(/^±\d+$/);
    expect(screen.getByTestId("ovr-artifacts").textContent).toMatch(/artifacts?$/);
    const list = screen.getByRole("list", { name: "Top categories" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(within(list).getByText("AI Fluency")).toBeTruthy();
  });

  it("uses a non-empty player archetype", () => {
    renderCard([], { ...FALLBACK_BASE, archetype: "Systems Alchemist" });
    expect(screen.getByTestId("archetype").textContent).toBe("Systems Alchemist");
  });

  it("calls onStatClick with 'ovr' and a category", () => {
    const spy = vi.fn();
    renderCard([ev("a", ["ai_fluency.prompting_basics"], 5, "verified")], FALLBACK_BASE, spy);
    fireEvent.click(screen.getByTestId("stat-ovr"));
    expect(spy).toHaveBeenLastCalledWith("ovr");
    fireEvent.click(screen.getByTestId("stat-ai_fluency"));
    expect(spy).toHaveBeenLastCalledWith("ai_fluency");
  });

  it("sets the frame tier from OVR (empty evidence is bronze)", () => {
    renderCard([]);
    expect(screen.getByTestId("player-card").getAttribute("data-tier")).toBe("bronze");
  });

  it("default slot export renders the card with a no-op handler", () => {
    render(
      <DataProvider seed={{ base: FALLBACK_BASE, evidence: [] }} now={NOW}>
        <CardSlot />
      </DataProvider>,
    );
    fireEvent.click(screen.getByTestId("stat-ovr"));
    expect(screen.getByTestId("player-card")).toBeTruthy();
  });
});
