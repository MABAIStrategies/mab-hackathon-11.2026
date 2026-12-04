import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { SkillNode } from "../../contracts";
import type { NodeState } from "../../engine";
import { categoryLabel } from "./NodeButtonList";
import type { TreeEdge, TreeLayout } from "./layout";
import { nodeColor, type TreeTheme } from "./theme";

const STATE_TEXT: Record<NodeState, string> = {
  locked: "Locked",
  self_claimed: "Self-claimed",
  corroborated: "Corroborated",
  verified: "Verified",
};

/** Node radius by tier: deeper skills read a little larger. */
const tierScale = (tier: number) => 0.34 + (tier - 1) * 0.07;

export interface SceneProps {
  nodes: readonly SkillNode[];
  edges: readonly TreeEdge[];
  layout: TreeLayout;
  getNodeState: (id: string) => NodeState;
  onNodeClick: (id: string) => void;
  theme: TreeTheme;
  hoveredId: string | null;
  activeId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  autoRotate: boolean;
}

const tmpObject = new THREE.Object3D();

function Nodes({
  nodes,
  layout,
  getNodeState,
  onNodeClick,
  theme,
  activeId,
  selectedId,
  onHover,
}: SceneProps) {
  const core = useRef<THREE.InstancedMesh>(null);
  const halo = useRef<THREE.InstancedMesh>(null);
  const count = nodes.length;

  const colors = useMemo(
    () =>
      nodes.map((n) => {
        const state = getNodeState(n.id);
        const arm = layout.byId.get(n.id)?.arm ?? 0;
        const c = new THREE.Color(nodeColor(theme, state, arm));
        if (state === "locked") c.multiplyScalar(theme.lockedStrength);
        return c;
      }),
    [nodes, layout, getNodeState, theme],
  );

  useLayoutEffect(() => {
    const coreMesh = core.current;
    const haloMesh = halo.current;
    if (!coreMesh || !haloMesh) return;
    nodes.forEach((n, i) => {
      const p = layout.byId.get(n.id)?.position ?? [0, 0, 0];
      const emphasized = n.id === activeId || n.id === selectedId;
      const s = tierScale(n.tier) * (emphasized ? 1.45 : 1);
      tmpObject.position.set(p[0], p[1], p[2]);
      tmpObject.scale.setScalar(s);
      tmpObject.updateMatrix();
      coreMesh.setMatrixAt(i, tmpObject.matrix);
      tmpObject.scale.setScalar(s * (emphasized ? 3.1 : 2.4));
      tmpObject.updateMatrix();
      haloMesh.setMatrixAt(i, tmpObject.matrix);
      const c = colors[i] ?? new THREE.Color("#ffffff");
      coreMesh.setColorAt(i, c);
      haloMesh.setColorAt(i, c);
    });
    for (const m of [coreMesh, haloMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      // Raycasting needs bounds that cover every instance.
      m.computeBoundingSphere();
    }
  }, [nodes, layout, colors, activeId, selectedId, count]);

  const idAt = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.instanceId === undefined ? undefined : nodes[e.instanceId]?.id;

  return (
    <>
      {/* Halos: additive, not raycast, so only the cores take pointer events. */}
      <instancedMesh
        key={`halo-${count}`}
        ref={halo}
        args={[undefined, undefined, count]}
        raycast={() => null}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial
          transparent
          opacity={Math.min(0.5, 0.14 * theme.glow)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        key={`core-${count}`}
        ref={core}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        onPointerMove={(e) => {
          e.stopPropagation();
          onHover(idAt(e) ?? null);
        }}
        onPointerOut={() => onHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          const id = idAt(e);
          if (id) onNodeClick(id);
        }}
      >
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

function Edges({ edges, layout, getNodeState, theme }: SceneProps) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const base = new THREE.Color(theme.edgeColor);
    const lit = new THREE.Color(theme.edgeLitColor);
    for (const edge of edges) {
      const a = layout.byId.get(edge.from);
      const b = layout.byId.get(edge.to);
      if (!a || !b) continue;
      const isLit = getNodeState(edge.from) !== "locked" && getNodeState(edge.to) !== "locked";
      const c = (isLit ? lit : base).clone().multiplyScalar(isLit ? 1 : 0.8);
      positions.push(...a.position, ...b.position);
      colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }, [edges, layout, getNodeState, theme]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <lineSegments geometry={geometry} frustumCulled={false} raycast={() => null}>
      <lineBasicMaterial
        vertexColors
        transparent
        opacity={Math.min(1, 0.55 * Math.max(0.4, theme.glow))}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}

function Core({ theme }: { theme: TreeTheme }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.4;
  });
  return (
    <group>
      <mesh ref={ref}>
        <icosahedronGeometry args={[0.7, 1]} />
        <meshBasicMaterial color={theme.coreColor} wireframe toneMapped={false} />
      </mesh>
      <mesh scale={2.1}>
        <sphereGeometry args={[0.7, 16, 12]} />
        <meshBasicMaterial
          color={theme.coreColor}
          transparent
          opacity={Math.min(0.4, 0.1 * theme.glow)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function ArmLabels({ layout, theme }: Pick<SceneProps, "layout" | "theme">) {
  return (
    <>
      {layout.arms.map((arm) => (
        <Html
          key={arm.category}
          position={[...arm.labelPosition]}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: "none" }}
        >
          <span
            className="whitespace-nowrap font-display text-[11px] font-semibold uppercase tracking-widest sm:text-xs"
            style={{ color: theme.labelColor }}
          >
            {categoryLabel(arm.category)}
          </span>
        </Html>
      ))}
    </>
  );
}

function Tooltip({
  nodes,
  layout,
  getNodeState,
  id,
}: Pick<SceneProps, "nodes" | "layout" | "getNodeState"> & { id: string | null }) {
  if (!id) return null;
  const node = nodes.find((n) => n.id === id);
  const placed = layout.byId.get(id);
  if (!node || !placed) return null;
  return (
    <Html
      position={[placed.position[0], placed.position[1] + 0.75, placed.position[2]]}
      center
      zIndexRange={[30, 20]}
    >
      <div
        role="presentation"
        className="pointer-events-none whitespace-nowrap rounded-md border border-border bg-surface-raised/95 px-2.5 py-1.5 text-left shadow-lg"
      >
        <p className="font-display text-sm font-semibold leading-tight text-text">{node.label}</p>
        <p className="font-mono text-[10px] leading-tight text-text-muted">
          {categoryLabel(node.category)} / tier {node.tier} / {STATE_TEXT[getNodeState(node.id)]}
        </p>
      </div>
    </Html>
  );
}

/** Keeps the whole constellation in frame, on wide screens and on narrow phones. */
function CameraRig({ extent }: { extent: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as { update?: () => void } | null;
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const needed = (extent + (aspect < 0.8 ? 6.5 : 5)) / Math.tan(Math.min(vFov, hFov) / 2);
    const dir = new THREE.Vector3(0, 0.78, 0.62).normalize();
    camera.position.copy(dir.multiplyScalar(needed));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    controls?.update?.();
    // Re-frame when the container changes shape; deliberately not on every zoom.
  }, [camera, controls, extent, size.width, size.height]);
  return null;
}

export function Scene(props: SceneProps) {
  const { layout, theme, hoveredId, activeId, autoRotate } = props;
  const tipId = hoveredId ?? activeId;
  const maxDistance = (layout.extent + 9) * 8; // above the framing distance on very narrow screens
  return (
    <>
      {theme.background ? <color attach="background" args={[theme.background]} /> : null}
      <Stars radius={90} depth={50} count={1800} factor={4} saturation={0} fade speed={0.6} />
      <Core theme={theme} />
      <Edges {...props} />
      <Nodes {...props} />
      <ArmLabels layout={layout} theme={theme} />
      <Tooltip nodes={props.nodes} layout={layout} getNodeState={props.getNodeState} id={tipId} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        minDistance={6}
        maxDistance={maxDistance}
        autoRotate={autoRotate}
        autoRotateSpeed={0.35}
        maxPolarAngle={Math.PI * 0.62}
      />
      <CameraRig extent={layout.extent} />
    </>
  );
}
