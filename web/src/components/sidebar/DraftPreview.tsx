/**
 * Showing an unsent draft where its channel is listed, so it is not
 * forgotten: the draft's first words take the place of a conversation's
 * subtitle in the DM list, and a small "Draft" mark sits by a server
 * channel's name. The drafts themselves already exist — the composer saves
 * them per channel in settings — this only surfaces them.
 */

import type { ReactNode } from "react";

import { t } from "@/i18n";
import { useSettings } from "@/stores/settings";

import s from "./DraftPreview.module.css";

/** The unsent words held for a channel, as one short line, or null. */
export function useDraftText(channelId: string): string | null {
  const raw = useSettings((st) => st.settings.drafts[channelId]);
  if (!raw) return null;

  const oneLine = raw.replace(/\s+/g, " ").trim();
  return oneLine ? oneLine : null;
}

/**
 * A conversation's unsent draft, in place of its subtitle line;
 * the subtitle itself when there is no draft.
 */
export function DraftPreview({ channelId, fallback }: { channelId: string; fallback: ReactNode }) {
  const text = useDraftText(channelId);
  if (!text) return <>{fallback}</>;

  return (
    <span className={s.preview} dir="auto" data-testid="draft-preview">
      <span className={s.word}>{t("board40.drafts.draft")}</span> {text}
    </span>
  );
}

/** The word "Draft" alone, for a row with no subtitle line to replace. */
export function DraftMark({ channelId }: { channelId: string }) {
  const text = useDraftText(channelId);
  if (!text) return null;

  return (
    <span className={s.mark} data-testid="draft-mark" title={text}>
      {t("board40.drafts.draft")}
    </span>
  );
}
