import { useEffect, useRef, useState, type ReactNode } from "react";
import type { UnfurlResult } from "@/api/types";
import { useMediaSrc } from "@/lib/mediaLinks";
import s from "./LinkHoverPreview.module.css";

import { t } from "@/i18n";

/** How long a pointer rests on a link before its card is shown. */
const HOVER_MS = 400;

/**
 * A link's card on hover: what the page calls itself, a line about it, and
 * the site it is on. The words come from the message's own unfurl (the embed
 * the server already fetched for this link), so no second fetch is made and
 * a link with no unfurl still shows its address and host. The card never
 * takes a click: it is a preview, and the link underneath still opens.
 */
export function LinkHoverPreview({ url, embed, children }: { url: string; embed?: UnfurlResult | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const thumb = useMediaSrc(embed?.image ?? null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), HOVER_MS);
  };
  const hide = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setOpen(false);
  };
  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    host = "";
  }
  const site = embed?.site_name || host;
  const title = embed?.title || null;
  const description = embed?.description || null;
  return (
    <span
      className={s.wrap}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open ? (
        <span className={s.card} role="tooltip" aria-hidden="true">
          {thumb ? <img className={s.thumb} src={thumb} alt="" referrerPolicy="no-referrer" /> : null}
          <span className={s.body}>
            {site ? <span className={s.site} dir="ltr">{site}</span> : null}
            {title ? (
              <span className={s.title} dir="auto">{title}</span>
            ) : (
              <span className={s.url} dir="ltr">{url}</span>
            )}
            {description ? <span className={s.desc} dir="auto">{description}</span> : null}
            {!title && !description ? <span className={s.hint}>{t("board40.linkPreview.openInBrowser")}</span> : null}
          </span>
        </span>
      ) : null}
    </span>
  );
}
