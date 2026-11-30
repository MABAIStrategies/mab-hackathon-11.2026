// Golden fixtures for the scoring engine (COR-04). Plain data, no I/O.
import type { Evidence } from "../../../src/contracts";

/** Fixed clock for every golden test. Never call Date.now() in engine tests. */
export const NOW = new Date("2026-11-06T00:00:00Z");

/** Identity fields passed as `base` to buildPlayer. Generic test values only. */
export const BASE = {
  handle: "fixture-player",
  name: "Fixture Player",
  title: "Test Subject",
  archetype: "Tester",
} as const;

/** Verified repo, weight 3, observed today, in coding.typescript. */
export const VERIFIED_REPO_TODAY: Evidence = {
  id: "fx-repo-today",
  artifact_url: "https://example.com/fixtures/repo-today",
  type: "repo",
  provenance: "verified",
  skill_nodes: ["coding.typescript"],
  weight: 3,
  observed_at: "2026-11-06",
  classified_by: "human",
  redacted: false,
  title: "Fixture TypeScript repo (today)",
};

/** Same repo, observed exactly 18 months before NOW (547.875 days). */
export const VERIFIED_REPO_18_MONTHS: Evidence = {
  ...VERIFIED_REPO_TODAY,
  id: "fx-repo-18mo",
  observed_at: "2025-05-07T03:00:00Z",
  title: "Fixture TypeScript repo (18 months old)",
};

/** Same repo, corroborated instead of verified, observed today. */
export const CORROBORATED_REPO_TODAY: Evidence = {
  ...VERIFIED_REPO_TODAY,
  id: "fx-repo-corroborated",
  provenance: "corroborated",
  title: "Fixture TypeScript repo (corroborated)",
};

/** Verified certificate, weight 5, observed today, in coding.testing. */
export const VERIFIED_CERT_TODAY: Evidence = {
  id: "fx-cert-today",
  artifact_url: "https://example.com/fixtures/cert-today",
  type: "cert",
  provenance: "verified",
  skill_nodes: ["coding.testing"],
  weight: 5,
  observed_at: "2026-11-06",
  classified_by: "human",
  redacted: false,
  title: "Fixture testing certificate (today)",
};

/** Self-claim of Kubernetes. Claims carry no artifact and no provenance credit. */
export const KUBERNETES_CLAIM: Evidence = {
  id: "fx-claim-kubernetes",
  artifact_url: null,
  type: "claim",
  provenance: "self_claimed",
  skill_nodes: ["deploy_devops.kubernetes"],
  weight: 1,
  observed_at: "2026-11-06",
  classified_by: "rule",
  redacted: false,
  title: "Fixture Kubernetes self-claim",
};
