import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SkillTree3DProps } from "../tree-engine";
import { MAGIC_NODES } from "../../data/taxonomy";

const captured: SkillTree3DProps[] = [];

// R3F does not run in jsdom: replace the 3D scene with a stub that records the props it is given.
vi.mock("../tree-engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../tree-engine")>();
  return {
    ...actual,
    SkillTree3D: (props: SkillTree3DProps) => {
      captured.push(props);
      return <div data-testid="stub-tree" />;
    },
  };
});

import MagicTree from "./index";

afterEach(() => {
  cleanup();
  captured.length = 0;
});

describe("#/magic slot", () => {
  it("feeds the magic taxonomy, derived edges and a locked placeholder state", () => {
    render(<MagicTree />);
    expect(screen.getByTestId("stub-tree")).toBeTruthy();
    const props = captured.at(-1)!;
    expect(props.nodes).toBe(MAGIC_NODES);
    expect(props.edges.length).toBe(MAGIC_NODES.reduce((n, node) => n + node.prereqs.length, 0));
    for (const node of MAGIC_NODES) expect(props.getNodeState(node.id)).toBe("locked");
    expect(props.theme.armTints).toHaveLength(8);
    expect(props.theme.glow).toBeGreaterThan(0);
  });

  it("highlights a clicked node without opening anything", () => {
    render(<MagicTree />);
    expect(captured.at(-1)!.selectedId).toBeNull();
    // MagicTree owns selection state; invoke the handler the way the scene would.
    act(() => captured.at(-1)!.onNodeClick(MAGIC_NODES[0]!.id));
    expect(captured.at(-1)!.selectedId).toBe(MAGIC_NODES[0]!.id);
  });
});
