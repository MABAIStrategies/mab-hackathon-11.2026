import { PlayerCard } from "./PlayerCard";

export { PlayerCard };

/** `#/` card slot. CRD-02 will replace the no-op with the evidence drawer opener. */
export default function CardSlot() {
  return (
    <section aria-label="Player card" className="px-1 py-4">
      <PlayerCard onStatClick={() => {}} />
    </section>
  );
}
