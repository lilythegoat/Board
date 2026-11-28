import { describe, expect, it } from "vitest";

import { formatQuote } from "./copyQuote";

describe("formatQuote", () => {
  it("quotes each line and names who said it and when", () => {
    expect(formatQuote("hello\nworld", "Alice", "28 Nov 2026, 14:03")).toBe(
      "> hello\n> world\n— Alice, 28 Nov 2026, 14:03",
    );
  });

  it("keeps blank lines inside the quote", () => {
    expect(formatQuote("one\n\nthree", "Bob", "today")).toBe("> one\n>\n> three\n— Bob, today");
  });

  it("quotes a single line", () => {
    expect(formatQuote("hi", "Alice", "today")).toBe("> hi\n— Alice, today");
  });

  it("cuts a very long message short so the quote still fits in one message", () => {
    const long = "x".repeat(4000);
    const quoted = formatQuote(long, "Alice", "today");
    expect(quoted.startsWith(`> ${"x".repeat(3500)}…`)).toBe(true);
    expect(quoted.endsWith("— Alice, today")).toBe(true);
  });
});
