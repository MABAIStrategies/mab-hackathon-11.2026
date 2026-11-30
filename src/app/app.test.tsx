import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { DataProvider, FALLBACK_BASE, parseEvidence, useEvidence, usePlayer } from "./data";
import { ROUTES, matchRoute } from "./router";
import { Slot } from "./slots";

function goto(hash: string) {
  window.history.replaceState(null, "", hash === "" ? window.location.pathname : hash);
}

const validRepo = {
  id: "ev-test-repo",
  artifact_url: "https://github.com/MABAIStrategies/example",
  type: "repo",
  provenance: "verified",
  skill_nodes: [
    "ai_fluency.prompting_basics",
    "ai_fluency.context_engineering",
    "ai_fluency.structured_outputs",
  ],
  weight: 5,
  observed_at: new Date().toISOString(),
  classified_by: "human",
  redacted: false,
  title: "Example repo",
};

beforeEach(() => goto(""));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("hash router", () => {
  it("matches the five routes and treats an empty hash as home", () => {
    expect(ROUTES.map((r) => r.path)).toEqual(["/", "/magic", "/weapon", "/levelup", "/fight"]);
    expect(matchRoute("")?.path).toBe("/");
    expect(matchRoute("#/")?.path).toBe("/");
    expect(matchRoute("#/magic")?.path).toBe("/magic");
    expect(matchRoute("#/fight/")?.path).toBe("/fight");
    expect(matchRoute("#/nope")).toBeNull();
  });

  it("stacks card then overall on the home route", () => {
    expect(ROUTES[0]?.slots).toEqual(["card", "overall"]);
  });

  it("renders five tabs and marks the active one with aria-current", () => {
    goto("#/weapon");
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = nav.querySelectorAll("a");
    expect(links).toHaveLength(5);
    const current = nav.querySelectorAll('a[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("Weapon");
  });

  it("redirects an unknown hash to #/", async () => {
    goto("#/does-not-exist");
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(screen.getByRole("navigation").querySelector('a[aria-current="page"]')?.textContent).toBe("Card");
  });

  it("follows hashchange events", async () => {
    render(<App />);
    act(() => {
      window.location.hash = "#/fight";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() =>
      expect(screen.getByRole("navigation").querySelector('a[aria-current="page"]')?.textContent).toBe(
        "Fight",
      ),
    );
  });
});

describe("feature slots", () => {
  it("shows Coming online… when the slot module is missing", () => {
    render(<Slot folder="no-such-lane" loaders={{}} />);
    expect(screen.getByText("Coming online…")).toBeTruthy();
  });

  it("renders the default export of a present slot module", async () => {
    const loaders = { "../features/demo/index.tsx": async () => ({ default: () => <p>demo feature</p> }) };
    render(<Slot folder="demo" loaders={loaders} />);
    expect(await screen.findByText("demo feature")).toBeTruthy();
  });

  it("falls back to Coming online… when a slot throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const Boom = () => {
      throw new Error("boom");
    };
    const loaders = { "../features/bad/index.tsx": async () => ({ default: Boom }) };
    render(<Slot folder="bad" loaders={loaders} />);
    expect(await screen.findByText("Coming online…")).toBeTruthy();
  });

  it("falls back when the module has no default export", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const loaders = { "../features/empty/index.tsx": async () => ({}) };
    render(<Slot folder="empty" loaders={loaders} />);
    expect(await screen.findByText("Coming online…")).toBeTruthy();
  });
});

describe("evidence data", () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <DataProvider seed={{ base: FALLBACK_BASE, evidence: [] }} now={new Date("2026-11-30T00:00:00Z")}>
      {children}
    </DataProvider>
  );

  it("raises OVR when a valid verified repo is added", () => {
    const { result } = renderHook(() => ({ player: usePlayer(), ev: useEvidence() }), { wrapper });
    const before = result.current.player.ovr;
    expect(before).toBe(40);
    let outcome: ReturnType<typeof result.current.ev.addEvidence> | undefined;
    act(() => {
      outcome = result.current.ev.addEvidence({ ...validRepo, observed_at: "2026-11-29T00:00:00Z" });
    });
    expect(outcome).toEqual({ ok: true });
    expect(result.current.ev.evidence).toHaveLength(1);
    expect(result.current.player.ovr).toBeGreaterThan(before);
    expect(result.current.player.xp).toBeGreaterThan(0);
  });

  it("rejects invalid evidence and leaves state untouched", () => {
    const { result } = renderHook(() => ({ player: usePlayer(), ev: useEvidence() }), { wrapper });
    let outcome: ReturnType<typeof result.current.ev.addEvidence> | undefined;
    act(() => {
      outcome = result.current.ev.addEvidence({ ...validRepo, weight: 4 });
    });
    expect(outcome?.ok).toBe(false);
    expect(result.current.ev.evidence).toHaveLength(0);
    expect(result.current.player.ovr).toBe(40);
  });

  it("falls back to [] with one warning when seed evidence is invalid", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseEvidence([{ nope: true }])).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(parseEvidence(undefined)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("shows OVR and level in the header", () => {
    render(<App />);
    expect(screen.getByTestId("header-ovr").textContent).toMatch(/^\d+$/);
    expect(screen.getByTestId("header-level").textContent).toMatch(/^\d+$/);
  });
});
