import { useCallback, useEffect, useState } from "react";

export interface RouteDef {
  path: string;
  label: string;
  /** Feature slot folders under src/features/, rendered in order. */
  slots: readonly string[];
}

export const ROUTES: readonly RouteDef[] = [
  { path: "/", label: "Card", slots: ["card", "overall"] },
  { path: "/magic", label: "Magic", slots: ["magic-tree"] },
  { path: "/weapon", label: "Weapon", slots: ["weapon-tree"] },
  { path: "/levelup", label: "Level Up", slots: ["levelup"] },
  { path: "/fight", label: "Fight", slots: ["fight"] },
];

const HOME = ROUTES[0] as RouteDef;

/** Turn a raw location hash ("#/magic", "", "#/nope") into a known route, or null if unknown. */
export function matchRoute(hash: string): RouteDef | null {
  const raw = hash.replace(/^#/, "");
  const path = raw === "" ? "/" : raw.length > 1 ? raw.replace(/\/+$/, "") : raw;
  return ROUTES.find((r) => r.path === path) ?? null;
}

function readHash(): string {
  try {
    return window.location.hash;
  } catch {
    return "";
  }
}

/** Tiny hash router. Unknown hashes are replaced with "#/". */
export function useHashRoute(): { route: RouteDef; navigate: (path: string) => void } {
  const [hash, setHash] = useState<string>(readHash);

  useEffect(() => {
    const onChange = () => setHash(readHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const matched = matchRoute(hash);

  useEffect(() => {
    if (matched === null) {
      // location.replace swaps the history entry and fires hashchange, which updates our state.
      window.location.replace("#/");
    }
  }, [matched]);

  const navigate = useCallback((path: string) => {
    window.location.hash = `#${path}`;
  }, []);

  return { route: matched ?? HOME, navigate };
}
