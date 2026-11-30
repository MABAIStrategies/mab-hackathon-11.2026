import type { SkillNode } from "../../contracts";
import type { NodeState } from "../../engine";

const STATE_TEXT: Record<NodeState, string> = {
  locked: "locked",
  self_claimed: "self-claimed",
  corroborated: "corroborated",
  verified: "verified",
};

export function categoryLabel(category: string): string {
  const words = category.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface Props {
  nodes: readonly SkillNode[];
  getNodeState: (id: string) => NodeState;
  onNodeClick: (id: string) => void;
  /** Called with the node id on focus and null on blur, so the 3D scene can highlight it. */
  onActiveChange?: (id: string | null) => void;
  label?: string;
}

/**
 * WebGL is invisible to screen readers, so every node is also a real button here.
 * The list is visually hidden; focusing a button highlights its node in the scene.
 */
export function NodeButtonList({ nodes, getNodeState, onNodeClick, onActiveChange, label }: Props) {
  return (
    <ul className="sr-only" aria-label={label ?? "Skill nodes"} data-testid="tree-node-list">
      {nodes.map((node) => (
        <li key={node.id}>
          <button
            type="button"
            data-node-id={node.id}
            onClick={() => onNodeClick(node.id)}
            onFocus={() => onActiveChange?.(node.id)}
            onBlur={() => onActiveChange?.(null)}
          >
            {`${node.label}, ${categoryLabel(node.category)}, tier ${node.tier}, ${STATE_TEXT[getNodeState(node.id)]}`}
          </button>
        </li>
      ))}
    </ul>
  );
}
