import { useCallback, useMemo, useState } from "react";
import { MAGIC_NODES } from "../../data/taxonomy";
import type { NodeState } from "../../engine";
import { SkillTree3D, deriveEdges } from "../tree-engine";
import { createMagicTheme } from "./theme";

const EDGES = deriveEdges(MAGIC_NODES);

/** MTR-01 placeholder: every node is locked. MTR-02 swaps in provenance from the player's evidence. */
const getNodeState = (): NodeState => "locked";

/** The `#/magic` slot: the Magic Skill Tree (software skills) as a 3D constellation. */
export default function MagicTree() {
  const theme = useMemo(() => createMagicTheme(), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // MTR-03 opens the node modal here. For now a click only highlights the node.
  const onNodeClick = useCallback((id: string) => setSelectedId(id), []);

  return (
    <section aria-labelledby="magic-tree-title" data-testid="magic-tree" className="flex flex-col gap-3">
      <div>
        <h2 id="magic-tree-title" className="font-display text-2xl font-bold tracking-wide text-text">
          Magic Skill Tree
        </h2>
        <p className="text-sm text-text-muted">
          Software skills as a constellation. Drag to orbit, scroll or pinch to zoom, hover a star for its
          name.
        </p>
      </div>
      <div className="h-[68vh] min-h-[380px] w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-bg">
        <SkillTree3D
          nodes={MAGIC_NODES}
          edges={EDGES}
          getNodeState={getNodeState}
          onNodeClick={onNodeClick}
          theme={theme}
          selectedId={selectedId}
          label="Magic skill constellation"
        />
      </div>
    </section>
  );
}
