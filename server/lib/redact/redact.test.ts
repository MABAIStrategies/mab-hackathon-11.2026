// @vitest-environment node
import { describe, expect, it } from "vitest";
import { luhnValid, redact, totalHits } from "./redact";

const r = (s: string) => redact(s).text;

describe("redact: positives", () => {
  it("masks emails", () => {
    const out = redact("Reach me at jane.doe+cv@example.co.uk or bob@mail.example.com.");
    expect(out.text).toBe("Reach me at [EMAIL] or [EMAIL].");
    expect(out.hits.EMAIL).toBe(2);
  });

  it("masks NANP phone formats", () => {
    expect(r("Call 555-123-4567")).toBe("Call [PHONE]");
    expect(r("Call (555) 123-4567 today")).toBe("Call [PHONE] today");
    expect(r("Call 555.123.4567.")).toBe("Call [PHONE].");
    expect(r("Call +1 555 123 4567")).toBe("Call [PHONE]");
  });

  it("masks international phone numbers", () => {
    expect(r("London: +44 20 7946 0958")).toBe("London: [PHONE]");
    expect(r("E.164: +4915123456789")).toBe("E.164: [PHONE]");
  });

  it("masks US street addresses with unit and city line", () => {
    expect(r("I live at 742 Evergreen Terrace Way, Apt 4B, Springfield, IL 62704 now")).toBe(
      "I live at [ADDRESS] now",
    );
    expect(r("Office: 1600 Pennsylvania Ave.")).toBe("Office: [ADDRESS]");
    expect(r("Ship to 12 W 5th St #3")).toBe("Ship to [ADDRESS]");
  });

  it("masks IPv4 addresses", () => {
    const out = redact("Client 203.0.113.42 connected from 192.168.1.10");
    expect(out.text).toBe("Client [IP] connected from [IP]");
    expect(out.hits.IP).toBe(2);
  });

  it("masks IPv6 addresses, compressed, full and IPv4-mapped", () => {
    expect(r("from 2001:db8::8a2e:370:7334 ok")).toBe("from [IP] ok");
    expect(r("full 2001:0db8:85a3:0000:0000:8a2e:0370:7334")).toBe("full [IP]");
    expect(r("mapped ::ffff:192.0.2.1")).toBe("mapped [IP]");
    expect(r("url http://[fe80::1]:8080/")).toBe("url http://[[IP]]:8080/");
  });

  it("masks prefixed API keys", () => {
    const out = redact(
      "a=sk-ant-api03-AbCdEf0123456789_xyzXYZ-0001 b=sk-proj0123456789abcdefABCDEF " +
        `c=${"gh" + "p_"}0123456789abcdefghijABCDEFGHIJ012345 d=${"github" + "_pat_"}11ABCDEFG0123456789_abcdefghijklmnop`,
    );
    expect(out.text).toBe("a=[SECRET] b=[SECRET] c=[SECRET] d=[SECRET]");
    expect(out.hits.SECRET).toBe(4);
  });

  it("masks Bearer tokens but keeps the scheme word", () => {
    expect(r(`Authorization: Bearer ${"ey" + "JhbGciOiJIUzI1NiJ9"}.${"ey" + "JzdWIiOjF9"}.abc_DEF-123`)).toBe(
      "Authorization: Bearer [SECRET]",
    );
  });

  it("masks 32+ char hex/base64 values after a key-like label", () => {
    const hex32 = "0123456789abcdef0123456789abcdef";
    const b64 = "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODk=";
    expect(r(`token=${hex32}`)).toBe("token=[SECRET]");
    expect(r(`api_key: ${b64}`)).toBe("api_key: [SECRET]");
    expect(r(`{"client_secret": "${hex32}"}`)).toBe('{"client_secret": "[SECRET]"}');
    expect(r(`ANTHROPIC_API_KEY=${b64}`)).toBe("ANTHROPIC_API_KEY=[SECRET]");
  });

  it("masks values after a password label at any length >= 4", () => {
    expect(r(`DB_PASSWORD=${"hun" + "ter22"} next`)).toBe("DB_PASSWORD=[SECRET] next");
    expect(r('password: "c0rrect-h0rse"')).toBe('password: "[SECRET]"');
  });

  it("does not double-count a labeled value that was already a prefixed key", () => {
    const out = redact("api_key=sk-ant-api03-AbCdEf0123456789_xyzXYZ-0001");
    expect(out.text).toBe("api_key=[SECRET]");
    expect(out.hits.SECRET).toBe(1);
  });

  it("masks SSNs", () => {
    const out = redact("SSN 123-45-6789 and 123 45 6789");
    expect(out.text).toBe("SSN [SSN] and [SSN]");
    expect(out.hits.SSN).toBe(2);
  });

  it("masks Luhn-valid card numbers in common layouts", () => {
    const out = redact(
      "Visa 4111 1111 1111 1111, MC 5555-5555-5555-4444, Amex 378282246310005, 3782 822463 10005",
    );
    expect(out.text).toBe("Visa [CARD], MC [CARD], Amex [CARD], [CARD]");
    expect(out.hits.CARD).toBe(4);
  });

  it("returns per-type hit counts for every token type", () => {
    const out = redact(
      `jo@ex.com 555-123-4567 10 Main St 8.8.8.8 ${"tok" + "en"}=${"0123456789abcdef" + "0123456789abcdef"} 123-45-6789 4111111111111111`,
    );
    expect(out.hits).toEqual({ EMAIL: 1, PHONE: 1, ADDRESS: 1, IP: 1, SECRET: 1, SSN: 1, CARD: 1 });
    expect(totalHits(out.hits)).toBe(7);
  });
});

describe("redact: ordering", () => {
  it("does not let the phone rule eat part of a card number", () => {
    const out = redact("card 4111-1111-1111-1111");
    expect(out.text).toBe("card [CARD]");
    expect(out.hits.PHONE).toBe(0);
  });

  it("finds a card that overlaps a rejected card-shaped candidate", () => {
    // "4567 4111 1111 1111" is card-shaped but Luhn-invalid; the real card starts 5 chars later.
    const out = redact("phone 555-123-4567 4111 1111 1111 1111");
    expect(out.text).toBe("phone [PHONE] [CARD]");
    expect(out.hits).toMatchObject({ PHONE: 1, CARD: 1 });
  });

  it("stays fast on large, digit- and colon-heavy input", () => {
    const chunk = "1234567890 :::: 1.2.3.4.5.6 aaaa@ 12-34-56 0123456789abcdef ".repeat(2000);
    const started = performance.now();
    redact(chunk);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("does not let the address rule eat the domain of an email", () => {
    expect(r("mail 10 Main St or main@10-main-st.com")).toBe("mail [ADDRESS] or [EMAIL]");
  });
});

describe("redact: false-positive guards", () => {
  it("leaves Luhn-invalid card-shaped numbers alone", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    const out = redact("order 4111 1111 1111 1112");
    expect(out.text).toBe("order 4111 1111 1111 1112");
    expect(out.hits.CARD).toBe(0);
  });

  it("keeps semver strings", () => {
    const s = "Upgraded from 1.2.3 to v10.4.12 and react@18.3.1.";
    expect(r(s)).toBe(s);
  });

  it("keeps ISO dates", () => {
    const s = "Shipped 2026-11-30 (and 2026-11-05T06:19:00Z).";
    expect(r(s)).toBe(s);
  });

  it("keeps unlabeled git SHAs from 7 to 40+ hex characters", () => {
    const s =
      "commits 4c731c7, 37d46bb0a1, 0123456789abcdef0123456789abcdef01234 and " +
      "78d5dc0f4e0c8a1b2c3d4e5f60718293a4b5c6d7 and sha256 " +
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    expect(r(s)).toBe(s);
  });

  it("redacts a >= 40-hex string only when it is labeled as a token", () => {
    const sha = "78d5dc0f4e0c8a1b2c3d4e5f60718293a4b5c6d7";
    expect(r(`HEAD is ${sha}`)).toBe(`HEAD is ${sha}`);
    expect(r(`GITHUB_TOKEN=${sha}`)).toBe("GITHUB_TOKEN=[SECRET]");
    expect(r(`token ${sha}`)).toBe("token [SECRET]");
  });

  it("keeps localhost ports and loopback addresses", () => {
    const s = "Open http://localhost:5173 or http://127.0.0.1:5173 (bind 0.0.0.0, ::1).";
    expect(r(s)).toBe(s);
  });

  it("keeps the Node version 22.22.2", () => {
    const s = "engines: node >=22.22.2";
    expect(r(s)).toBe(s);
  });

  it("keeps prices", () => {
    const s = "Coffee is $2.50, a seat is $1,299.99 and tax is 2.5%.";
    expect(r(s)).toBe(s);
  });

  it("redacts IP-like version strings only when every octet is <= 255", () => {
    expect(r("build 10.4.12.300")).toBe("build 10.4.12.300");
    expect(r("build 1.2.3.999")).toBe("build 1.2.3.999");
    expect(r("build 10.4.12.200")).toBe("build [IP]");
    expect(r("tag v1.2.3.4")).toBe("tag v1.2.3.4");
  });

  it("keeps a US ZIP code on its own", () => {
    const s = "Based in Wilmington, DE 19801 and zip 19801-1234.";
    expect(r(s)).toBe(s);
  });

  it("keeps the repo slug intact", () => {
    const s =
      "Repo MABAIStrategies/mab-hackathon-11.2026 on github.com/MABAIStrategies/mab-hackathon-11.2026";
    expect(r(s)).toBe(s);
  });

  it("keeps times, ratios, C++ scopes and MAC addresses", () => {
    const s = "At 12:30:45 a 16:9 ratio; std::vector; MAC 00:1A:2B:3C:4D:5E.";
    expect(r(s)).toBe(s);
  });

  it("keeps ordinary prose that mentions keys, tokens and roads", () => {
    const s = "Pass the token to the next step; the secret is practice. I drove 3 miles down the road.";
    expect(r(s)).toBe(s);
  });

  it("keeps unlabeled long base64 runs (no prefix, no label)", () => {
    const s = "blob QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODk= end";
    expect(r(s)).toBe(s);
  });

  it("is safe on empty and non-string input", () => {
    expect(redact("").text).toBe("");
    expect(redact(undefined as unknown as string)).toEqual({
      text: "",
      hits: { EMAIL: 0, PHONE: 0, ADDRESS: 0, IP: 0, SECRET: 0, SSN: 0, CARD: 0 },
    });
  });

  it("is idempotent: redacting redacted text changes nothing", () => {
    const once = r("jo@ex.com 555-123-4567 10 Main St 8.8.8.8 4111111111111111 password=hunter22");
    const twice = redact(once);
    expect(twice.text).toBe(once);
    expect(totalHits(twice.hits)).toBe(0);
  });
});
