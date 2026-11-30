import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { EvidenceSchema, PlayerSchema, type Evidence, type Player } from "../contracts";
import { buildPlayer } from "../engine";
import { ALL_NODES } from "../data/taxonomy";

export type PlayerBase = Pick<Player, "handle" | "name" | "title" | "archetype">;

export const FALLBACK_BASE: PlayerBase = {
  handle: "MABAIStrategies",
  name: "Mark Bockrath",
  title: "Founder & CEO, MAB AI Strategies",
  archetype: "",
};

// Seed data belongs to COR-06 and may not exist yet; eager glob yields {} when the file is missing.
const evidenceModules = import.meta.glob("../data/evidence.json", { eager: true, import: "default" });
const playerModules = import.meta.glob("../data/players/mark.json", { eager: true, import: "default" });

const EvidenceListSchema = EvidenceSchema.array();
const BaseSchema = PlayerSchema.pick({ handle: true, name: true, title: true, archetype: true });

/** Validate raw evidence JSON. Invalid data logs one warning and falls back to []. */
export function parseEvidence(raw: unknown): Evidence[] {
  if (raw === undefined) return [];
  const result = EvidenceListSchema.safeParse(raw);
  if (!result.success) {
    console.warn("[app/data] evidence.json failed validation; using empty evidence.", result.error.issues);
    return [];
  }
  return result.data;
}

/** Pick the base identity fields from raw player JSON, falling back to the default identity. */
export function parseBase(raw: unknown): PlayerBase {
  if (raw === undefined) return FALLBACK_BASE;
  const result = BaseSchema.safeParse(raw);
  if (!result.success) {
    console.warn("[app/data] players/mark.json failed validation; using fallback identity.");
    return FALLBACK_BASE;
  }
  return result.data;
}

export function loadSeed(): { base: PlayerBase; evidence: Evidence[] } {
  return {
    base: parseBase(Object.values(playerModules)[0]),
    evidence: parseEvidence(Object.values(evidenceModules)[0]),
  };
}

export type AddEvidenceResult = { ok: true } | { ok: false; error: string };

interface PlayerContextValue {
  player: Player;
}
interface EvidenceContextValue {
  evidence: readonly Evidence[];
  addEvidence: (e: unknown) => AddEvidenceResult;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const EvidenceContext = createContext<EvidenceContextValue | null>(null);

export interface DataProviderProps {
  children: ReactNode;
  /** Test hook: override the seed. Defaults to the bundled seed files. */
  seed?: { base: PlayerBase; evidence: Evidence[] };
  /** Test hook: override the clock. Defaults to one `new Date()` taken at mount. */
  now?: Date;
}

/** Holds evidence in memory only (no persistence) and recomputes the player through buildPlayer. */
export function DataProvider({ children, seed, now }: DataProviderProps) {
  const [initial] = useState(() => seed ?? loadSeed());
  // The engine is pure; the app layer supplies the clock exactly once.
  const [clock] = useState(() => now ?? new Date());
  const [evidence, setEvidence] = useState<Evidence[]>(initial.evidence);

  const player = useMemo(
    () => buildPlayer(initial.base, evidence, ALL_NODES, clock),
    [initial.base, evidence, clock],
  );

  const addEvidence = useCallback((e: unknown): AddEvidenceResult => {
    const parsed = EvidenceSchema.safeParse(e);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues.map((i) => `${i.path.join(".") || "evidence"}: ${i.message}`).join("; "),
      };
    }
    setEvidence((prev) => [...prev, parsed.data]);
    return { ok: true };
  }, []);

  const playerValue = useMemo(() => ({ player }), [player]);
  const evidenceValue = useMemo(() => ({ evidence, addEvidence }), [evidence, addEvidence]);

  return createElement(
    PlayerContext.Provider,
    { value: playerValue },
    createElement(EvidenceContext.Provider, { value: evidenceValue }, children),
  );
}

export function usePlayer(): Player {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside <DataProvider>");
  return ctx.player;
}

export function useEvidence(): EvidenceContextValue {
  const ctx = useContext(EvidenceContext);
  if (!ctx) throw new Error("useEvidence must be used inside <DataProvider>");
  return ctx;
}
