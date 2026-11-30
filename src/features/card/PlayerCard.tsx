import "./card.css";
import { usePlayer } from "../../app/data";
import type { Category } from "../../contracts";
import {
  CATEGORY_LABELS,
  archetypeFor,
  averageBand,
  tierFor,
  topCategories,
  totalArtifacts,
  xpProgress,
} from "./model";

export type StatKey = Category | "ovr";

export interface PlayerCardProps {
  /** Called with the category (or "ovr") when a stat button is pressed. CRD-02 wires the drawer. */
  onStatClick?: (stat: StatKey) => void;
}

const noop = () => {};

export function PlayerCard({ onStatClick = noop }: PlayerCardProps) {
  const player = usePlayer();
  const tier = tierFor(player.ovr);
  const top = topCategories(player.categories, 3);
  const band = averageBand(player.categories);
  const artifacts = totalArtifacts(player.categories);
  const xp = xpProgress(player.xp, player.level);
  const pct = Math.round(xp.fraction * 100);

  return (
    <article
      className="pc"
      data-testid="player-card"
      data-tier={tier}
      aria-label={`${player.name} player card`}
    >
      <div className="pc-inner">
        <div className="flex items-start gap-4">
          <button
            type="button"
            className="pc-btn pc-badge flex shrink-0 flex-col items-center rounded-xl px-3 py-2 text-center"
            aria-label={`Overall ${player.ovr}, plus or minus ${band}, ${artifacts} artifacts. Show evidence.`}
            onClick={() => onStatClick("ovr")}
            data-testid="stat-ovr"
          >
            <span className="font-mono text-[0.65rem] font-bold uppercase tracking-widest">OVR</span>
            <span className="font-display text-6xl font-bold leading-none">{player.ovr}</span>
            <span className="mt-1 font-mono text-xs font-semibold" data-testid="ovr-band">
              ±{band}
            </span>
            <span className="font-mono text-[0.7rem]" data-testid="ovr-artifacts">
              {artifacts} {artifacts === 1 ? "artifact" : "artifacts"}
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-text break-words">
              {player.name}
            </h2>
            <p className="mt-0.5 text-sm text-text-muted">{player.title}</p>
            <p
              className="mt-2 inline-block rounded border border-border bg-surface px-2 py-0.5 font-mono text-xs uppercase tracking-wider text-corroborated"
              data-testid="archetype"
            >
              {archetypeFor(player)}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between font-mono text-xs">
            <span className="font-semibold uppercase tracking-widest text-text" data-testid="level">
              LVL {player.level}
            </span>
            <span className="text-text-muted">
              {player.xp} / {xp.next} XP <span className="uppercase">(placeholder)</span>
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="XP progress to next level (placeholder)"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="mt-1 h-2.5 overflow-hidden rounded-full border border-border bg-surface"
          >
            <div
              className="pc-bar-fill h-full rounded-full bg-corroborated transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <ul className="mt-4 grid gap-2" aria-label="Top categories">
          {top.map((c) => (
            <li key={c.category}>
              <button
                type="button"
                className="pc-btn flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-left hover:border-accent"
                aria-label={`${CATEGORY_LABELS[c.category]} ${c.rating}. Show evidence.`}
                onClick={() => onStatClick(c.category)}
                data-testid={`stat-${c.category}`}
              >
                <span className="min-w-0 font-display text-base font-semibold uppercase tracking-wide text-text">
                  {CATEGORY_LABELS[c.category]}
                </span>
                <span className="font-display text-2xl font-bold text-verified">{c.rating}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
