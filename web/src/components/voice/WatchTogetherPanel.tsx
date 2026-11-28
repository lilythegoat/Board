import { useEffect, useState } from "react";
import type { Snowflake } from "@/api/types";
import { watchApi, type WatchQueueState } from "@/api/watch";
import { YouTubeFrame, isYouTubeID } from "@/components/chat/YouTubePlayer";
import { Button } from "@/components/common/Button";
import { Field, TextInput } from "@/components/common/TextInput";
import { useWatchTogether } from "@/stores/watchTogether";
import { displayName, useUsers } from "@/stores/users";
import { t as tr_ } from "@/i18n";
import s from "./CallFx.module.css";

/** A YouTube video id out of a link or an id on its own. */
function extractYouTubeId(input: string): string | null {
  const text = input.trim();
  if (isYouTubeID(text)) return text;
  const m = text.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1]! : null;
}

/**
 * Watch together: a queue of YouTube videos for the call, kept on the
 * server so everyone in the call sees the same one. The video playing is
 * the queue's current one, through the server's proxied player.
 */
export function WatchTogetherPanel({ channelId, onClose }: { channelId: Snowflake; onClose: () => void }) {
  const queue = useWatchTogether((v) => v.queue);
  const current = useWatchTogether((v) => v.current);
  const loaded = useWatchTogether((v) => v.loaded);
  const users = useUsers((u) => u.byId);
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    useWatchTogether.getState().load(channelId);
    return () => useWatchTogether.getState().clear();
  }, [channelId]);
  const apply = (st: WatchQueueState) => useWatchTogether.getState().applyEvent(channelId, st);
  const add = () => {
    const id = extractYouTubeId(link);
    if (!id) {
      setProblem(tr_("board40.watch.invalidVideo"));
      return;
    }
    setProblem(null);
    setBusy(true);
    void watchApi
      .add(channelId, id, title)
      .then((st) => {
        apply(st);
        setLink("");
        setTitle("");
      })
      .catch(() => setProblem(tr_("board40.watch.failed")))
      .finally(() => setBusy(false));
  };
  const play = (videoId: string) => {
    setProblem(null);
    void watchApi
      .play(channelId, videoId)
      .then(apply)
      .catch(() => setProblem(tr_("board40.watch.failed")));
  };
  const remove = (videoId: string) => {
    setProblem(null);
    void watchApi
      .remove(channelId, videoId)
      .then(apply)
      .catch(() => setProblem(tr_("board40.watch.failed")));
  };
  return (
    <div className={s.panel} data-testid="watch-together-panel">
      <div className={s.panelHead}>
        <span className={s.panelTitle}>{tr_("board40.watch.title")}</span>
        <button type="button" className={s.panelClose} aria-label={tr_("board40.close")} onClick={onClose}>
          ✕
        </button>
      </div>
      <p className={s.hint}>{tr_("board40.watch.hint")}</p>
      {current ? (
        <div className={s.watchFrame}>
          <YouTubeFrame id={current.video_id} title={current.title || current.video_id} />
        </div>
      ) : (
        <p className={s.empty}>{tr_("board40.watch.noVideo")}</p>
      )}
      {loaded && queue.length === 0 ? <p className={s.empty}>{tr_("board40.watch.empty")}</p> : null}
      <div className={s.watchList}>
        {queue.map((item) => (
          <div key={item.video_id} className={s.watchRow} data-current={item.video_id === current?.video_id || undefined}>
            <span className={s.watchTitle}>{item.title || item.video_id}</span>
            <span className={s.watchBy}>{displayName(users[item.added_by])}</span>
            {item.video_id !== current?.video_id ? (
              <button type="button" className={s.watchBtn} onClick={() => play(item.video_id)}>
                {tr_("board40.watch.play")}
              </button>
            ) : null}
            <button type="button" className={s.watchBtn} aria-label={tr_("board40.watch.remove")} onClick={() => remove(item.video_id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className={s.watchAdd}>
        <div className={s.watchAddFields}>
          <Field label={tr_("board40.watch.addPlaceholder")}>
            <TextInput value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" data-testid="watch-add-link" />
          </Field>
          <Field label={tr_("board40.watch.titlePlaceholder")}>
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} data-testid="watch-add-title" />
          </Field>
        </div>
        <Button size="sm" onClick={add} loading={busy} disabled={!link.trim()} data-testid="watch-add">
          {tr_("board40.watch.add")}
        </Button>
      </div>
      {problem ? (
        <p className={s.error} role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
