/**
 * The fun chat commands: /roll, /flip, /8ball.
 *
 * These are pure on purpose — they only roll dice — so a test can fix the
 * random number and say exactly what the message will be. The composer
 * calls them through runCommand in ./commands, which posts the returned
 * text like any other message. They stay client-side on purpose: chat
 * payloads are end-to-end encrypted, so the server never sees the command
 * text, and every other fun command (/me, /spoiler, the kaomoji) already
 * works this way.
 */

const MAX_DICE = 100;
const MAX_SIDES = 1000;

const DICE_SPEC = /^(\d{0,3})d(\d{1,4})([+-]\d{1,4})?$/i;
const FLAT_SPEC = /^\d{1,4}$/;

/** The Magic 8-ball's twenty answers, in its usual order. */
export const EIGHT_BALL_ANSWERS: readonly string[] = [
  "It is certain.",
  "It is decidedly so.",
  "Without a doubt.",
  "Yes, definitely.",
  "You may rely on it.",
  "As I see it, yes.",
  "Most likely.",
  "Outlook good.",
  "Yes.",
  "Signs point to yes.",
  "Reply hazy, try again.",
  "Ask again later.",
  "Better not tell you now.",
  "Cannot predict now.",
  "Concentrate and ask again.",
  "Don't count on it.",
  "My reply is no.",
  "My sources say no.",
  "Outlook not so good.",
  "Very doubtful.",
];

/**
 * Rolls dice and says the result, for example "Rolled 2d6: 3 + 4 = 7".
 *
 * What follows /roll:
 * - nothing: one twenty-sided die, the usual roll.
 * - 2d6, d100, 3d8+2: that many dice with that many sides, plus or minus the bonus.
 * - 100: one die numbered 1 to 100.
 *
 * Anything else ("/roll abc", 0 dice, a one-sided die, more than 100 dice)
 * is not a roll at all, so this returns null and the composer says the
 * command does not exist rather than posting nonsense.
 */
export function rollDice(args: string, rand: () => number = Math.random): string | null {
  const spec = args.trim();

  if (!spec) return roll(1, 20, 0, rand);

  const flat = FLAT_SPEC.exec(spec);
  if (flat) {
    const sides = Number(flat[0]);
    if (sides < 2 || sides > MAX_SIDES) return null;
    return roll(1, sides, 0, rand);
  }

  const dice = DICE_SPEC.exec(spec);
  if (!dice) return null;

  const count = dice[1] ? Number(dice[1]) : 1;
  const sides = Number(dice[2]);
  const bonus = dice[3] ? Number(dice[3]) : 0;
  if (count < 1 || count > MAX_DICE || sides < 2 || sides > MAX_SIDES) return null;

  return roll(count, sides, bonus, rand);
}

function roll(count: number, sides: number, bonus: number, rand: () => number): string {
  const dice = Array.from({ length: count }, () => 1 + Math.floor(rand() * sides));
  const total = dice.reduce((sum, die) => sum + die, 0) + bonus;

  const spec = `${count === 1 ? "" : count}d${sides}${bonus > 0 ? `+${bonus}` : bonus < 0 ? `${bonus}` : ""}`;
  const shown = bonus
    ? `${dice.join(" + ")} ${bonus > 0 ? "+" : "-"} ${Math.abs(bonus)}`
    : dice.join(" + ");

  return `Rolled ${spec}: ${shown} = ${total}`;
}

/** Flips a coin and says which side came up. */
export function flipCoin(rand: () => number = Math.random): string {
  return rand() < 0.5 ? "Coin flip: Heads" : "Coin flip: Tails";
}

/** Asks the Magic 8-ball and says its answer. */
export function eightBall(rand: () => number = Math.random): string {
  const answer = EIGHT_BALL_ANSWERS[Math.floor(rand() * EIGHT_BALL_ANSWERS.length)]!;
  return `Magic 8-ball: ${answer}`;
}
