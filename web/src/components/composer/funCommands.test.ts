import { describe, expect, it } from "vitest";

import { eightBall, flipCoin, rollDice } from "./funCommands";

/** A rigged die: always rolls the lowest face, so the message is exact. */
const lowest = () => 0;
/** A rigged die: always rolls the highest face. */
const highest = () => 0.999999;

describe("rollDice", () => {
  it("rolls one twenty-sided die when nothing follows /roll", () => {
    expect(rollDice("", lowest)).toBe("Rolled d20: 1 = 1");
    expect(rollDice("", highest)).toBe("Rolled d20: 20 = 20");
  });

  it("rolls several dice and adds them up", () => {
    expect(rollDice("2d6", lowest)).toBe("Rolled 2d6: 1 + 1 = 2");
    expect(rollDice("2d6", highest)).toBe("Rolled 2d6: 6 + 6 = 12");
    expect(rollDice("d100", lowest)).toBe("Rolled d100: 1 = 1");
  });

  it("rolls one die numbered 1 to N when given only a number", () => {
    expect(rollDice("100", lowest)).toBe("Rolled d100: 1 = 1");
  });

  it("adds a bonus or takes a penalty after the dice", () => {
    expect(rollDice("2d6+3", lowest)).toBe("Rolled 2d6+3: 1 + 1 + 3 = 5");
    expect(rollDice("1d4-1", lowest)).toBe("Rolled d4-1: 1 - 1 = 0");
  });

  it("refuses what is not a roll", () => {
    expect(rollDice("abc")).toBeNull();
    expect(rollDice("0d6")).toBeNull();
    expect(rollDice("d1")).toBeNull();
    expect(rollDice("101d6")).toBeNull();
    expect(rollDice("1d1001")).toBeNull();
    expect(rollDice("1")).toBeNull();
  });
});

describe("flipCoin", () => {
  it("lands on heads or tails", () => {
    expect(flipCoin(lowest)).toBe("Coin flip: Heads");
    expect(flipCoin(highest)).toBe("Coin flip: Tails");
  });
});

describe("eightBall", () => {
  it("answers from its twenty answers", () => {
    expect(eightBall(lowest)).toBe("Magic 8-ball: It is certain.");
    expect(eightBall(highest)).toBe("Magic 8-ball: Very doubtful.");
  });
});
