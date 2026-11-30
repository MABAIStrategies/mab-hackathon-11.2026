import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAGIC_NODES } from "../../data/taxonomy";
import { NODE_STATES, STATE_TOKEN, TOKEN_FALLBACK, nodeColor, readToken, type TreeTheme } from "./index";
import { NodeButtonList, categoryLabel } from "./NodeButtonList";

afterEach(cleanup);

const theme: TreeTheme = {
  background: null,
  stateColors: { locked: "#111111", self_claimed: "#222222", corroborated: "#333333", verified: "#444444" },
  armTints: ["#aa0000", "#00aa00"],
  lockedStrength: 0.5,
  edgeColor: "#000000",
  edgeLitColor: "#ffffff",
  coreColor: "#ffffff",
  labelColor: "#ffffff",
  glow: 1,
};

describe("NodeButtonList (accessible fallback for the WebGL scene)", () => {
  it("renders one button per node and reports clicks by node id", () => {
    const onNodeClick = vi.fn();
    render(<NodeButtonList nodes={MAGIC_NODES} getNodeState={() => "locked"} onNodeClick={onNodeClick} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(MAGIC_NODES.length);
    fireEvent.click(buttons[3]!);
    expect(onNodeClick).toHaveBeenCalledExactlyOnceWith(MAGIC_NODES[3]!.id);
  });

  it("names each button with label, category, tier and state", () => {
    render(
      <NodeButtonList
        nodes={MAGIC_NODES.slice(0, 1)}
        getNodeState={() => "verified"}
        onNodeClick={() => {}}
      />,
    );
    const first = MAGIC_NODES[0]!;
    expect(
      screen.getByRole("button", {
        name: `${first.label}, ${categoryLabel(first.category)}, tier ${first.tier}, verified`,
      }),
    ).toBeTruthy();
  });

  it("reports focus and blur so the scene can highlight the node", () => {
    const onActiveChange = vi.fn();
    render(
      <NodeButtonList
        nodes={MAGIC_NODES.slice(0, 2)}
        getNodeState={() => "locked"}
        onNodeClick={() => {}}
        onActiveChange={onActiveChange}
      />,
    );
    const [a] = screen.getAllByRole("button");
    fireEvent.focus(a!);
    fireEvent.blur(a!);
    expect(onActiveChange.mock.calls).toEqual([[MAGIC_NODES[0]!.id], [null]]);
  });
});

describe("theme lookup", () => {
  it("maps all four node states to a token and a fallback value", () => {
    expect(NODE_STATES).toEqual(["locked", "self_claimed", "corroborated", "verified"]);
    for (const s of NODE_STATES) {
      expect(STATE_TOKEN[s]).toMatch(/^--color-/);
      expect(TOKEN_FALLBACK[STATE_TOKEN[s]]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("reads a token from :root and falls back when it is unset", () => {
    expect(readToken("--color-not-defined", "#123456")).toBe("#123456");
    document.documentElement.style.setProperty("--color-verified", "#abcdef");
    expect(readToken("--color-verified")).toBe("#abcdef");
    document.documentElement.style.removeProperty("--color-verified");
    expect(readToken("--color-verified")).toBe("#f5c451");
  });

  it("tints locked nodes by arm and colors other states from the lookup", () => {
    expect(nodeColor(theme, "locked", 0)).toBe("#aa0000");
    expect(nodeColor(theme, "locked", 3)).toBe("#00aa00");
    expect(nodeColor(theme, "verified", 0)).toBe("#444444");
    expect(nodeColor(theme, "self_claimed", 1)).toBe("#222222");
  });
});
