/**
 * Board's message snowflakes, as time.
 *
 * A snowflake is 64 bits: the milliseconds since the epoch, then a node
 * and a sequence, so snowflakes sort in the order messages were sent and
 * a moment in time can be turned into the snowflake of the first message
 * that could follow it. The epoch is 2026-01-01T00:00:00Z, in Unix
 * milliseconds — the same number as internal/ids.Epoch on the server.
 *
 * The messages list only takes a message id for its around/before/after
 * filters, and the server compares ids alone, so a snowflake made from a
 * date works as "around" even though no message carries that exact id.
 * That is how Jump to date loads messages around a chosen day without a
 * new endpoint.
 */

export const SNOWFLAKE_EPOCH = 1767225600000;

/** The snowflake of the first message that could be sent at `ms` (Unix milliseconds). */
export function snowflakeForTime(ms: number): string {
  const sinceEpoch = Math.max(0, Math.floor(ms) - SNOWFLAKE_EPOCH);
  return ((BigInt(sinceEpoch) << 22n) | 0n).toString();
}

/** The snowflake of the first message that could be sent on a day, local midnight. */
export function snowflakeForDate(year: number, month: number, day: number): string {
  return snowflakeForTime(new Date(year, month - 1, day).getTime());
}

/** When a snowflake was sent, in Unix milliseconds. */
export function timeOfSnowflake(id: string): number {
  return Number(BigInt(id) >> 22n) + SNOWFLAKE_EPOCH;
}
