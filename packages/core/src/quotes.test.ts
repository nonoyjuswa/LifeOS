import { describe, expect, it } from "vitest";
import { pickQuote, QUOTES } from "./quotes";

describe("quotes", () => {
  it("contains unique, short quote texts", () => {
    const texts = QUOTES.map((quote) => quote.text);
    expect(QUOTES.length).toBeGreaterThan(0);
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.every((text) => text.length >= 1 && text.length <= 160)).toBe(true);
  });

  it("picks an index from the injected random value and avoids the previous one", () => {
    expect(pickQuote(5, undefined, () => 0.6)).toBe(3);
    expect(pickQuote(5, 2, () => 0.4)).toBe(3);
    expect(pickQuote(5, 4, () => 0.99)).toBe(0);
  });

  it("returns zero when there is at most one quote", () => {
    expect(pickQuote(1, 0, () => 0.9)).toBe(0);
    expect(pickQuote(0)).toBe(0);
  });
});
