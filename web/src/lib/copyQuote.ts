/**
 * Copying a message as a quoted block.
 *
 * The menu's Copy text already turns mentions into @names, so the text
 * handed here names people without pinging them again when it is pasted.
 * This only lays the text out: each line under "> ", then who said it and
 * when, on a plain line of its own.
 */

const MAX_QUOTE_CHARS = 3500;

/**
 * A message as a quoted block, ready to paste into the box.
 *
 *   > the first line
 *   > the second line
 *   — Alice, 28 Nov 2026, 14:03
 *
 * Very long messages are cut short, so the quote still fits in one message.
 */
export function formatQuote(text: string, author: string, when: string): string {
  const kept = text.length > MAX_QUOTE_CHARS ? `${text.slice(0, MAX_QUOTE_CHARS)}…` : text;
  const quoted = kept
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
  return `${quoted}\n— ${author}, ${when}`;
}
