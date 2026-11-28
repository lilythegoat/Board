import { describe, expect, it } from "vitest";

import { SNOWFLAKE_EPOCH, snowflakeForDate, snowflakeForTime, timeOfSnowflake } from "./snowflake";

describe("snowflakeForTime", () => {
  it("turns the epoch into zero", () => {
    expect(snowflakeForTime(SNOWFLAKE_EPOCH)).toBe("0");
  });

  it("turns a moment into a snowflake and back", () => {
    const at = Date.parse("2026-11-28T12:00:00.000Z");
    const id = snowflakeForTime(at);
    expect(timeOfSnowflake(id)).toBe(at);
  });

  it("never goes before the epoch", () => {
    expect(snowflakeForTime(0)).toBe("0");
  });

  it("grows with time", () => {
    const earlier = snowflakeForTime(Date.parse("2026-06-01T00:00:00.000Z"));
    const later = snowflakeForTime(Date.parse("2026-06-02T00:00:00.000Z"));
    expect(BigInt(later) > BigInt(earlier)).toBe(true);
  });
});

describe("snowflakeForDate", () => {
  it("is the snowflake of local midnight on that day", () => {
    const at = new Date(2026, 10, 28).getTime();
    expect(snowflakeForDate(2026, 11, 28)).toBe(snowflakeForTime(at));
  });
});
