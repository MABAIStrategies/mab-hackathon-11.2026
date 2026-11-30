import type { Category, CategoryScore } from "../../contracts";
import { CATEGORY_ORDER } from "../../engine";
import { usePlayer } from "../../app/data";

export const CATEGORY_LABELS: Record<Category, string> = {
  ai_fluency: "AI Fluency",
  agentic_frameworks: "Agentic Frameworks",
  harness_engineering: "Harness Engineering",
  coding: "Coding",
  safety_compliance: "Safety & Compliance",
  cybersecurity: "Cybersecurity",
  database_integrations: "Database Integrations",
  deploy_devops: "Deploy & DevOps",
};

export interface OverallPanelProps {
  onCategoryClick: (category: Category) => void;
}

function plural(n: number): string {
  return `${n} ${n === 1 ? "artifact" : "artifacts"}`;
}

function ariaLabelFor(label: string, s: CategoryScore): string {
  if (s.artifactCount === 0) return `${label}: no evidence yet`;
  return `${label}: ${s.rating}, plus or minus ${s.band}, ${plural(s.artifactCount)}`;
}

function Row({ score, onClick }: { score: CategoryScore; onClick: (c: Category) => void }) {
  const label = CATEGORY_LABELS[score.category];
  const empty = score.artifactCount === 0;
  // Never fabricate: an empty category keeps the 40 floor, drawn muted.
  const fill = Math.min(99, Math.max(40, score.rating));
  return (
    <li>
      <button
        type="button"
        data-testid={`ovr-row-${score.category}`}
        aria-label={ariaLabelFor(label, score)}
        onClick={() => onClick(score.category)}
        className="block w-full rounded-[var(--radius-card)] border border-border bg-surface p-3 text-left transition-colors hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="flex items-baseline justify-between gap-3" aria-hidden="true">
          <span className="font-display text-lg font-semibold tracking-wide text-text">{label}</span>
          {empty ? (
            <span className="font-mono text-sm text-text-muted" data-testid={`ovr-rating-${score.category}`}>
              —
            </span>
          ) : (
            <span
              className="font-mono text-2xl font-bold text-verified"
              data-testid={`ovr-rating-${score.category}`}
            >
              {score.rating}
            </span>
          )}
        </span>
        <span
          className="mt-2 block h-2 w-full overflow-hidden rounded-full bg-locked"
          aria-hidden="true"
          data-testid={`ovr-bar-${score.category}`}
        >
          <span
            className={`block h-full rounded-full ${empty ? "bg-self-claimed" : "bg-verified"}`}
            style={{ width: `${fill}%` }}
          />
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs" aria-hidden="true">
          {empty ? (
            <span className="text-text-muted">No evidence yet</span>
          ) : (
            <>
              <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-corroborated">
                ±{score.band}
              </span>
              <span className="text-text-muted">{plural(score.artifactCount)}</span>
            </>
          )}
        </span>
      </button>
    </li>
  );
}

/** Eight category ratings, each with an honest uncertainty band and artifact count. */
export function OverallPanel({ onCategoryClick }: OverallPanelProps) {
  const player = usePlayer();
  const byCategory = new Map(player.categories.map((c) => [c.category, c]));
  return (
    <section aria-labelledby="ovr-heading" data-testid="overall-panel">
      <h2 id="ovr-heading" className="mb-3 font-display text-xl font-bold tracking-wider text-text">
        Category ratings
      </h2>
      <ul className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
        {CATEGORY_ORDER.map((category) => {
          const score = byCategory.get(category) ?? { category, rating: 40, band: 8, artifactCount: 0 };
          return <Row key={category} score={score} onClick={onCategoryClick} />;
        })}
      </ul>
    </section>
  );
}
