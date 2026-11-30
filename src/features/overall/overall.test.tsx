import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataProvider, FALLBACK_BASE } from "../../app/data";
import type { Evidence } from "../../contracts";
import { OverallPanel } from "./index";
import OverallSlot from "./index";

afterEach(cleanup);

const NOW = new Date("2026-11-30T00:00:00Z");

const codingEvidence: Evidence = {
  id: "ev-coding",
  artifact_url: "https://github.com/MABAIStrategies/example",
  type: "repo",
  provenance: "verified",
  skill_nodes: ["coding.typescript"],
  weight: 3,
  observed_at: NOW.toISOString(),
  classified_by: "human",
  redacted: false,
  title: "Example repo",
};

function renderPanel(evidence: Evidence[], onClick = vi.fn()) {
  render(
    <DataProvider seed={{ base: FALLBACK_BASE, evidence }} now={NOW}>
      <OverallPanel onCategoryClick={onClick} />
    </DataProvider>,
  );
  return onClick;
}

describe("OverallPanel", () => {
  it("shows all 8 rows as No evidence yet for an empty player", () => {
    renderPanel([]);
    expect(screen.getAllByRole("button")).toHaveLength(8);
    expect(screen.getAllByText("No evidence yet")).toHaveLength(8);
    for (const label of [
      "AI Fluency",
      "Agentic Frameworks",
      "Harness Engineering",
      "Coding",
      "Safety & Compliance",
      "Cybersecurity",
      "Database Integrations",
      "Deploy & DevOps",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByTestId("ovr-rating-coding").textContent).toBe("—");
  });

  it("shows coding at 53, plus or minus 6, 1 artifact", () => {
    renderPanel([codingEvidence]);
    const row = screen.getByRole("button", { name: "Coding: 53, plus or minus 6, 1 artifact" });
    expect(row.textContent).toContain("53");
    expect(row.textContent).toContain("±6");
    expect(row.textContent).toContain("1 artifact");
    expect(screen.getByTestId("ovr-bar-coding").firstElementChild).toHaveProperty("style.width", "53%");
    expect(screen.getAllByText("No evidence yet")).toHaveLength(7);
  });

  it("calls onCategoryClick with the category", () => {
    const onClick = renderPanel([codingEvidence]);
    fireEvent.click(screen.getByTestId("ovr-row-coding"));
    expect(onClick).toHaveBeenCalledWith("coding");
  });

  it("default export renders the panel", () => {
    render(
      <DataProvider seed={{ base: FALLBACK_BASE, evidence: [] }} now={NOW}>
        <OverallSlot />
      </DataProvider>,
    );
    expect(screen.getByTestId("overall-panel")).toBeTruthy();
  });
});
