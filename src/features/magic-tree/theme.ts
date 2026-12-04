import * as THREE from "three";
import { CATEGORY_ORDER } from "../../engine";
import { STATE_TOKEN, NODE_STATES, readToken, type TreeTheme } from "../tree-engine";

/** Arcane violet. tokens.css has no violet, so the magic lane owns this one accent. */
const ARCANE_VIOLET = "#8b7cf6";

/** Arcane blue, built from the design-token cyan, deepened so it sits behind the provenance colors. */
function arcaneBlue(): THREE.Color {
  return new THREE.Color(readToken("--color-corroborated")).lerp(new THREE.Color("#2b5cff"), 0.45);
}

/** Resolve the magic theme from the current design tokens. Call once per mount. */
export function createMagicTheme(): TreeTheme {
  const blue = arcaneBlue();
  const violet = new THREE.Color(ARCANE_VIOLET);
  // Blue at arm 0, violet at the opposite arm, back to blue: arms read apart before anything is earned.
  const armTints = CATEGORY_ORDER.map((_, i) => {
    const t = (1 - Math.cos((2 * Math.PI * i) / CATEGORY_ORDER.length)) / 2;
    return `#${blue.clone().lerp(violet, t).getHexString()}`;
  });
  const stateColors = Object.fromEntries(
    NODE_STATES.map((s) => [s, readToken(STATE_TOKEN[s])]),
  ) as TreeTheme["stateColors"];
  return {
    background: null,
    stateColors,
    armTints,
    lockedStrength: 0.62,
    edgeColor: `#${blue.clone().lerp(violet, 0.35).getHexString()}`,
    edgeLitColor: readToken("--color-corroborated"),
    coreColor: ARCANE_VIOLET,
    labelColor: readToken("--color-text-muted"),
    glow: 1,
  };
}
