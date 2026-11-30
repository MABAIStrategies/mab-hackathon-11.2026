import { OverallPanel } from "./OverallPanel";

export { OverallPanel, CATEGORY_LABELS } from "./OverallPanel";
export type { OverallPanelProps } from "./OverallPanel";

const noop = () => {};

/** Route slot. The integrator replaces noop with the EvidenceDrawer opener. */
export default function OverallSlot() {
  return <OverallPanel onCategoryClick={noop} />;
}
