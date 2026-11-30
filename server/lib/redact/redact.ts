// PII redaction (SEC-01). Pure, deterministic regex rules; no ML-based NER (NG-1).
// Every runtime model call must pass its text through here first (MASTER_PLAN §1 rule 9).
//
// Design choices (documented here so reviewers can audit the trade-offs):
// - Rules run most-specific first: SECRET, EMAIL, CARD, SSN, PHONE, IP, ADDRESS. This stops a phone
//   pattern from eating part of a card number, and an email from being half-eaten as an address.
// - Replacement tokens ("[EMAIL]" etc.) contain no digits, "@", ":" or "." so later rules never match them.
// - We prefer misses over false positives for ambiguous shapes (addresses, bare digit runs), because
//   a false positive destroys evidence the scorer needs (versions, dates, SHAs, ports, prices).
import { isIPv4, isIPv6 } from "node:net";

export const TOKEN_TYPES = ["EMAIL", "PHONE", "ADDRESS", "IP", "SECRET", "SSN", "CARD"] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];
export type RedactionHits = Record<TokenType, number>;

export interface RedactionResult {
  text: string;
  hits: RedactionHits;
}

export const tokenFor = (type: TokenType): string => `[${type}]`;

export function emptyHits(): RedactionHits {
  return { EMAIL: 0, PHONE: 0, ADDRESS: 0, IP: 0, SECRET: 0, SSN: 0, CARD: 0 };
}

/** Sums hit counts into `into` (mutates and returns it). */
export function addHits(into: RedactionHits, from: RedactionHits): RedactionHits {
  for (const t of TOKEN_TYPES) into[t] += from[t];
  return into;
}

export function totalHits(hits: RedactionHits): number {
  return TOKEN_TYPES.reduce((sum, t) => sum + hits[t], 0);
}

/** Luhn checksum over the digits of `value` (non-digits ignored). */
export function luhnValid(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

// A value that is already a redaction token must never be re-matched (and re-counted) by a labeled rule.
const NOT_A_TOKEN = String.raw`(?!\[[A-Z]+\])`;

// ---------------------------------------------------------------------------------------------------
// SECRET
//
// When does a long hex or base64 run count as a secret? Only in two cases:
//   1. It carries a known credential prefix: sk-ant-, sk-, ghp_, github_pat_ (body >= 20 chars), or it
//      follows "Bearer ".
//   2. It is 32+ hex/base64 characters and sits right after a key-like label, e.g. `token=`,
//      `api_key:`, `GITHUB_TOKEN=`, `"secret": "..."`, `password ...`.
// An unlabeled hex or base64 run is never redacted, whatever its length. That keeps git SHAs
// (7-40 hex), SHA-256 digests and content hashes intact. So a >= 40-hex string is redacted only when
// it is labeled as a token. Values after a password-like label are redacted at any length >= 4,
// because a password is a secret by definition.
// ---------------------------------------------------------------------------------------------------
const PREFIXED_SECRET =
  /(?<![A-Za-z0-9_-])(?:sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g;

const BEARER = /\b(Bearer)(\s+)([A-Za-z0-9._~+/-]{16,}=*)/gi;

const PASSWORD_LABELED = new RegExp(
  String.raw`\b((?:[A-Za-z0-9]+[_-])*(?:password|passwd|passphrase|pwd)(?:[_-][A-Za-z0-9]+)*)` +
    String.raw`(\s*["']?\s*[:=]\s*["']?)` +
    NOT_A_TOKEN +
    String.raw`([^\s"',;]{4,})`,
  "gi",
);

const KEY_LABELED = new RegExp(
  String.raw`\b((?:[A-Za-z0-9]+[_-])*(?:api[_-]?key|access[_-]?key|secret[_-]?key|private[_-]?key|token|secret|auth|credentials?|password|passwd)(?:[_-][A-Za-z0-9]+)*)` +
    String.raw`(\s*["']?\s*(?:[:=]|\s)\s*["']?)` +
    NOT_A_TOKEN +
    String.raw`([A-Za-z0-9+/_-]{32,}={0,2})(?![A-Za-z0-9+/=_-])`,
  "gi",
);

// ---------------------------------------------------------------------------------------------------
// EMAIL. The TLD must be letters, so npm specs like `react@18.3.1` stay intact.
// ---------------------------------------------------------------------------------------------------
const EMAIL =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}(?![A-Za-z0-9-])/g;

// ---------------------------------------------------------------------------------------------------
// CARD. 13-19 digits, either contiguous or in 4-4-4-x / Amex 4-6-5 groups with one consistent
// separator. A candidate is redacted only if it passes the Luhn check; otherwise it is left for the
// later rules (so a Luhn-invalid digit run that happens to look like a phone can still become [PHONE]).
// ---------------------------------------------------------------------------------------------------
const CARD =
  /(?<![\w.])(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}|\d{4}([ -])\d{6}\2\d{4,5})(?![\w]|\.\d)/g;

// ---------------------------------------------------------------------------------------------------
// SSN. Separated form only (123-45-6789 or 123 45 6789); a bare 9-digit run is too ambiguous.
// Area 000, 666 and 9xx, group 00 and serial 0000 are never issued, so they are skipped.
// ---------------------------------------------------------------------------------------------------
const SSN = /(?<![\w-])(?!000|666|9\d\d)\d{3}([- ])(?!00)\d{2}\1(?!0000)\d{4}(?![\w-])/g;

// ---------------------------------------------------------------------------------------------------
// PHONE. NANP shapes (555-123-4567, (555) 123-4567, 555.123.4567, +1 555 123 4567) and
// "+"-prefixed international numbers with 8-15 digits. A bare unseparated 10-digit run is not
// redacted (too often an ID). Short shapes (ports, versions, dates, prices) cannot match.
// ---------------------------------------------------------------------------------------------------
const PHONE_NANP = /(?<![\w+.-])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\w-]|\.\d)/g;
const PHONE_INTL = /(?<![\w+])\+\d(?:[\s.-]?\(?\d+\)?){1,6}(?![\w]|\.\d)/g;

// ---------------------------------------------------------------------------------------------------
// IP. Candidates are validated with node:net, so an IPv4-like version string is redacted only when
// every octet is <= 255 (10.4.12.300 stays). Loopback and unspecified addresses (127.0.0.0/8,
// 0.0.0.0, ::, ::1) identify no one, so they stay; that keeps `127.0.0.1:5173` dev URLs readable.
// IPv6 runs first so an IPv4-mapped address (::ffff:192.0.2.1) is redacted whole.
// ---------------------------------------------------------------------------------------------------
const IPV6_CANDIDATE =
  /(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}(?:[0-9A-Fa-f]{1,4}|(?:\d{1,3}\.){3}\d{1,3})?(?![\w:]|\.\d)/g;
const IPV4_CANDIDATE = /(?<![\w.])\d{1,3}(?:\.\d{1,3}){3}(?![\w]|\.\d)/g;

const isNonPersonalIPv6 = (ip: string) => ip === "::" || ip === "::1";
const isNonPersonalIPv4 = (ip: string) => ip.startsWith("127.") || ip === "0.0.0.0";

// ---------------------------------------------------------------------------------------------------
// ADDRESS. Pragmatic US street pattern: house number + 1-4 capitalized street words + a suffix
// (St, Street, Ave, Rd, Blvd, Ln, Dr, Ct, Way, and long forms), an optional unit (Apt/Suite/Unit/#),
// and an optional trailing ", City, ST 12345". We accept misses (no suffix, PO boxes, non-US formats)
// over false positives. A ZIP code on its own is not an address and is never redacted.
// ---------------------------------------------------------------------------------------------------
const STREET_SUFFIX = String.raw`(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way)`;
const ADDRESS = new RegExp(
  String.raw`(?<![\w.$#-])\d{1,6}[A-Za-z]?\s+(?:[A-Z0-9][A-Za-z0-9'-]*\.?\s+){1,4}` +
    STREET_SUFFIX +
    String.raw`\b\.?` +
    String.raw`(?:,?\s*(?:Apt|Apartment|Suite|Ste|Unit|#)\.?\s*#?[A-Za-z0-9-]+)?` +
    String.raw`(?:,\s*[A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+){0,3},?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?` +
    String.raw`(?![\w])`,
  "g",
);

interface Rule {
  type: TokenType;
  apply: (text: string, count: () => void) => string;
}

/**
 * Like String.replace, but a candidate that fails `isValid` is not consumed: the scan resumes one
 * character later, so an overlapping valid candidate (e.g. a real card right after a phone's last
 * four digits) is still found.
 */
function replaceValidated(
  text: string,
  re: RegExp,
  isValid: (candidate: string) => boolean,
  type: TokenType,
  count: () => void,
): string {
  const scanner = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = scanner.exec(text)) !== null) {
    if (isValid(m[0])) {
      out += text.slice(last, m.index) + tokenFor(type);
      last = m.index + m[0].length;
      count();
    } else {
      scanner.lastIndex = m.index + 1;
    }
  }
  return out + text.slice(last);
}

function validatedRule(type: TokenType, re: RegExp, isValid: (candidate: string) => boolean): Rule {
  return { type, apply: (text, count) => replaceValidated(text, re, isValid, type, count) };
}

function makeRule(type: TokenType, re: RegExp): Rule {
  return {
    type,
    apply: (text, count) =>
      text.replace(re, () => {
        count();
        return tokenFor(type);
      }),
  };
}

// Order matters: most specific first (see header).
const RULES: readonly Rule[] = [
  makeRule("SECRET", PREFIXED_SECRET),
  {
    type: "SECRET",
    apply: (text, count) =>
      text.replace(BEARER, (_m, label: string, space: string) => {
        count();
        return `${label}${space}${tokenFor("SECRET")}`;
      }),
  },
  {
    type: "SECRET",
    apply: (text, count) =>
      text.replace(PASSWORD_LABELED, (_m, label: string, sep: string) => {
        count();
        return `${label}${sep}${tokenFor("SECRET")}`;
      }),
  },
  {
    type: "SECRET",
    apply: (text, count) =>
      text.replace(KEY_LABELED, (_m, label: string, sep: string) => {
        count();
        return `${label}${sep}${tokenFor("SECRET")}`;
      }),
  },
  makeRule("EMAIL", EMAIL),
  validatedRule("CARD", CARD, luhnValid),
  makeRule("SSN", SSN),
  makeRule("PHONE", PHONE_NANP),
  validatedRule("PHONE", PHONE_INTL, (m) => {
    const digits = m.replace(/\D/g, "").length;
    return digits >= 8 && digits <= 15;
  }),
  validatedRule("IP", IPV6_CANDIDATE, (m) => isIPv6(m) && !isNonPersonalIPv6(m)),
  validatedRule("IP", IPV4_CANDIDATE, (m) => isIPv4(m) && !isNonPersonalIPv4(m)),
  makeRule("ADDRESS", ADDRESS),
];

/**
 * Masks personal data and credentials in `text` with typed tokens such as `[EMAIL]`.
 * Returns the redacted text and how many values of each type were masked. Never throws: a
 * non-string input is treated as an empty string.
 */
export function redact(text: string): RedactionResult {
  const hits = emptyHits();
  let out = typeof text === "string" ? text : "";
  if (out.length === 0) return { text: out, hits };
  for (const rule of RULES) {
    out = rule.apply(out, () => {
      hits[rule.type] += 1;
    });
  }
  return { text: out, hits };
}
