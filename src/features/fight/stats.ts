import type { Category, FightStats, Player } from "../../contracts";

/** Fight stats plus the derived values the fight sim needs. Defined locally; contracts stay frozen. */
export type FightStatsExtended = FightStats & { initiative: number; hp: number };

/** A category missing from the player's categories counts as this rating. */
const MISSING_RATING = 40;

const STAT_CATEGORY: Record<keyof FightStats, Category> = {
  atk: "coding",
  mag: "ai_fluency",
  def: "cybersecurity",
  spd: "harness_engineering",
  int: "agentic_frameworks",
  vit: "safety_compliance",
  arm: "database_integrations",
};

function ratingOf(player: Player, category: Category): number {
  const entry = player.categories.find((c) => c.category === category);
  return entry ? entry.rating : MISSING_RATING;
}

/** round(rating / 10), with Math.round (half-up). */
function toStat(rating: number): number {
  return Math.round(rating / 10);
}

/**
 * Maps a player's real category ratings onto combat stats.
 * Pure: depends only on the player argument.
 */
export function toFightStats(player: Player): FightStatsExtended {
  const stats = {} as FightStats;
  (Object.keys(STAT_CATEGORY) as (keyof FightStats)[]).forEach((stat) => {
    stats[stat] = toStat(ratingOf(player, STAT_CATEGORY[stat]));
  });

  const initiative = toStat(ratingOf(player, "deploy_devops"));
  const hp = 50 + stats.vit * 10;

  return { ...stats, initiative, hp };
}
