import { Component, useMemo, useState, type ErrorInfo, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import type { SkillNode } from "../../contracts";
import type { NodeState } from "../../engine";
import { NodeButtonList } from "./NodeButtonList";
import { Scene } from "./Scene";
import { computeLayout, type LayoutOptions, type TreeEdge } from "./layout";
import type { TreeTheme } from "./theme";

export interface SkillTree3DProps {
  nodes: readonly SkillNode[];
  edges: readonly TreeEdge[];
  getNodeState: (id: string) => NodeState;
  onNodeClick: (id: string) => void;
  theme: TreeTheme;
  /** Highlight one node (for example the one a panel is showing). */
  selectedId?: string | null;
  layoutOptions?: LayoutOptions;
  /** Accessible name of the 3D view. */
  label?: string;
  className?: string;
}

// Module-level so R3F does not re-apply the position on every render (CameraRig frames the scene).
const CAMERA = { fov: 50, near: 0.1, far: 400, position: [0, 14, 12] as [number, number, number] };

class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("[tree-engine] 3D view failed to start", error, info.componentStack);
  }
  override render() {
    return this.state.failed ? (
      <p className="grid h-full place-items-center p-6 text-center font-display text-text-muted">
        The 3D view is not available on this device. The skills are listed for keyboard and screen readers.
      </p>
    ) : (
      this.props.children
    );
  }
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Generic 3D skill constellation. The magic lane feeds it the magic taxonomy; the weapon lane
 * reuses it with another theme. Fills its container, so the parent must give it a height.
 */
export function SkillTree3D({
  nodes,
  edges,
  getNodeState,
  onNodeClick,
  theme,
  selectedId = null,
  layoutOptions,
  label = "Skill constellation",
  className,
}: SkillTree3DProps) {
  const layout = useMemo(() => computeLayout(nodes, layoutOptions), [nodes, layoutOptions]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const autoRotate = useMemo(() => !prefersReducedMotion(), []);

  return (
    <div
      className={["relative h-full w-full overflow-hidden", className].filter(Boolean).join(" ")}
      style={{ cursor: hoveredId ? "pointer" : "grab", touchAction: "none" }}
      data-testid="skill-tree-3d"
    >
      <CanvasBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={CAMERA}
          gl={{ antialias: true, alpha: theme.background === null }}
          role="img"
          aria-label={`${label}. The skills are also listed as buttons after this view.`}
          style={{ width: "100%", height: "100%" }}
        >
          <Scene
            nodes={nodes}
            edges={edges}
            layout={layout}
            getNodeState={getNodeState}
            onNodeClick={onNodeClick}
            theme={theme}
            hoveredId={hoveredId}
            activeId={activeId}
            selectedId={selectedId}
            onHover={setHoveredId}
            autoRotate={autoRotate}
          />
        </Canvas>
      </CanvasBoundary>
      <NodeButtonList
        nodes={nodes}
        getNodeState={getNodeState}
        onNodeClick={onNodeClick}
        onActiveChange={setActiveId}
        label={`${label} nodes`}
      />
    </div>
  );
}
