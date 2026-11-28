/**
 * Jumping to the first unread message in a channel.
 *
 * The list already draws an "Unread" divider under the last message that
 * was read, and already knows how to jump to a message id — it loads the
 * page around it when needed, scrolls to it and highlights it. This only
 * works out which message that is: the first one sent after the last read
 * id. When nothing past the marker is loaded yet, it lands on the marker
 * itself, which loads the page around it, divider and all.
 */

import { compareIds } from "@/lib/ids";
import { useMessages } from "@/stores/messages";
import { useReadStates } from "@/stores/readStates";
import { useUI } from "@/stores/ui";

/** The first message after what was last read, when it is already loaded. */
export function firstUnreadId(channelId: string): string | null {
  const read = useReadStates.getState().byChannel[channelId];
  const ids = useMessages.getState().channels[channelId]?.ids ?? [];

  if (!read?.lastReadId) return ids[0] ?? null;

  return ids.find((id) => compareIds(id, read.lastReadId!) > 0) ?? null;
}

/** Takes the reader to the first unread message in a channel. */
export function jumpToFirstUnread(channelId: string): void {
  const first = firstUnreadId(channelId);
  if (first) {
    useUI.getState().setJumpTo({ channelId, messageId: first });
    return;
  }

  const read = useReadStates.getState().byChannel[channelId];
  if (read?.lastReadId) {
    useUI.getState().setJumpTo({ channelId, messageId: read.lastReadId });
  }
}
