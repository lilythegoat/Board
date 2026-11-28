import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "@/api/client";
import { board40Servers, type RSVPStatus, type ServerEvent } from "@/api/board40servers";
import { Button } from "@/components/common/Button";
import { LoadError } from "@/components/common/LoadError";
import { Modal } from "@/components/common/Modal";
import { Spinner } from "@/components/common/Spinner";
import { Field, TextArea, TextInput } from "@/components/common/TextInput";
import { Select } from "@/components/common/Select";
import { t } from "@/i18n";
import { P } from "@/lib/perms";
import { formatFull, formatRelative } from "@/lib/time";
import { selectServerChannels, useChannels } from "@/stores/channels";
import { canI, useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";
import { isolate } from "@/components/server/bidi";
import s from "./ServerEventsPage.module.css";

const SOON_MS = 60 * 60 * 1000;

/** A Unix-ms time as a datetime-local value, in the device's own time. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): number {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** The form for a new event, or for changing one. */
function EventForm({ serverId, event, onClose, onSaved }: { serverId: string; event: ServerEvent | null; onClose: () => void; onSaved: () => void }) {
  const channels = useChannels((c) => c.byId);
  const toast = useUI((u) => u.toast);

  const texts = selectServerChannels(channels, serverId).filter((c) => c.type === "text");

  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [starts, setStarts] = useState(event ? toLocalInput(event.starts_at) : toLocalInput(Date.now() + 60 * 60 * 1000));
  const [ends, setEnds] = useState(event?.ends_at ? toLocalInput(event.ends_at) : "");
  const [channel, setChannel] = useState(event?.channel_id && event.channel_id !== "0" ? event.channel_id : "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const startsAt = fromLocalInput(starts);
    const endsAt = ends ? fromLocalInput(ends) : 0;

    if (!title.trim() || !startsAt) {
      toast(t("board40.events.needTitleAndTime"), "error");
      return;
    }

    setBusy(true);

    try {
      const body = { title: title.trim(), description: description.trim(), starts_at: startsAt, ends_at: endsAt, channel_id: channel || "0" };

      if (event) await board40Servers.updateEvent(serverId, event.id, body);
      else await board40Servers.createEvent(serverId, body);

      toast(t("board40.events.saved"), "success");
      onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : t("board40.events.failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={event ? t("board40.events.editEvent") : t("board40.events.createEvent")}
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t("chat.editMessage.cancel")}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>{t("board40.events.save")}</Button>
        </>
      }
    >
      <div className={s.form}>
        <Field label={t("board40.events.titleLabel")} required>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </Field>
        <Field label={t("board40.events.descriptionLabel")}>
          <TextArea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} />
        </Field>
        <Field label={t("board40.events.startsLabel")} required>
          <TextInput type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </Field>
        <Field label={t("board40.events.endsLabel")}>
          <TextInput type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </Field>
        <Field label={t("board40.events.channelLabel")} hint={t("board40.events.channelHint")}>
          <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">{t("board40.events.noChannel")}</option>
            {texts.map((c) => <option key={c.id} value={c.id}>{isolate(`#${c.name}`)}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

/** One event, with its RSVPs and, for whoever manages the server, its edit and delete. */
function EventRow({ serverId, event, canManage, onEdit, onChanged }: { serverId: string; event: ServerEvent; canManage: boolean; onEdit: (e: ServerEvent) => void; onChanged: () => void }) {
  const channels = useChannels((c) => c.byId);
  const toast = useUI((u) => u.toast);
  const [busy, setBusy] = useState(false);

  const ch = event.channel_id && event.channel_id !== "0" ? channels[event.channel_id] : undefined;
  const past = event.starts_at <= Date.now();
  const soon = !past && event.starts_at - Date.now() <= SOON_MS;

  const rsvp = async (status: RSVPStatus) => {
    setBusy(true);
    try {
      await board40Servers.rsvp(serverId, event.id, status);
      onChanged();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : t("board40.events.rsvpFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    useUI.getState().openModal("confirm", {
      title: t("board40.events.deleteTitle", { title: event.title }),
      body: t("board40.events.deleteBody"),
      confirmLabel: t("board40.events.delete"),
      danger: true,
      onConfirm: async () => {
        try {
          await board40Servers.deleteEvent(serverId, event.id);
          toast(t("board40.events.deleted"), "success");
          onChanged();
        } catch (err) {
          toast(err instanceof ApiError ? err.message : t("board40.events.failed"), "error");
        }
      },
    });
  };

  const counts: { status: RSVPStatus; label: string; n: number }[] = [
    { status: "going", label: t("board40.events.going"), n: event.rsvp.going },
    { status: "interested", label: t("board40.events.interested"), n: event.rsvp.interested },
    { status: "not_going", label: t("board40.events.notGoing"), n: event.rsvp.not_going },
  ];

  return (
    <div className={s.event} data-soon={soon ? "" : undefined} data-past={past ? "" : undefined}>
      <div className={s.eventTop}>
        <span className={s.eventTitle}>{event.title}</span>
        {soon ? <span className={s.soonBadge}>{t("board40.events.startingSoon", { when: formatRelative(event.starts_at) })}</span> : null}
      </div>
      <div className={s.eventMeta}>
        <time dateTime={new Date(event.starts_at).toISOString()}>{formatFull(event.starts_at)}</time>
        {event.ends_at ? <> · {t("board40.events.endsAt", { when: formatFull(event.ends_at) })}</> : null}
        {ch ? <> · #{ch.name}</> : null}
      </div>
      {event.description ? <p className={s.eventDesc}>{event.description}</p> : null}
      <div className={s.rsvpRow}>
        {counts.map((c) => (
          <button key={c.status} type="button" className={s.rsvpBtn} data-on={event.my_rsvp === c.status ? "" : undefined} disabled={busy} onClick={() => void rsvp(c.status)}>
            {c.label} · {c.n}
          </button>
        ))}
        {canManage ? (
          <>
            <span className={s.spacer} />
            <Button size="sm" variant="ghost" onClick={() => onEdit(event)}>{t("board40.events.edit")}</Button>
            <Button size="sm" variant="ghost" onClick={remove}>{t("board40.events.delete")}</Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export default function ServerEventsPage() {
  const { serverId } = useParams();
  const entry = useServers((x) => (serverId ? x.byId[serverId] : undefined));
  const server = entry?.server;
  const canManage = canI(entry, P.MANAGE_SERVER);

  const [events, setEvents] = useState<ServerEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<{ open: boolean; event: ServerEvent | null }>({ open: false, event: null });

  useEffect(() => {
    if (!serverId) return;

    let alive = true;
    setFailed(false);

    board40Servers
      .events(serverId)
      .then((r) => {
        if (alive) setEvents(r.events);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
    };
  }, [serverId, tick]);

  if (!serverId) return null;

  const now = Date.now();
  const upcoming = (events ?? []).filter((e) => e.starts_at > now);
  const past = (events ?? []).filter((e) => e.starts_at <= now);
  const soon = upcoming.filter((e) => e.starts_at - now <= SOON_MS);

  return (
    <div className={s.page}>
      <Link className={s.back} to={`/channels/${serverId}`}>
        ← {server?.name ?? t("board40.events.back")}
      </Link>

      <h1 className={s.title}>{t("board40.events.title")}</h1>
      {server ? <p className={s.sub}>{server.name}</p> : null}

      {canManage ? (
        <div className={s.actions}>
          <Button variant="primary" size="sm" onClick={() => setForm({ open: true, event: null })}>{t("board40.events.createEvent")}</Button>
        </div>
      ) : null}

      {failed ? (
        <LoadError message={t("board40.events.failed")} onRetry={() => setTick((n) => n + 1)} />
      ) : null}
      {events === null && !failed ? <Spinner label={t("chat.pins.loading")} /> : null}

      {events !== null ? (
        <>
          {soon.length > 0 ? (
            <div className={s.soonBox} role="status">
              <strong>{t("board40.events.startingSoonTitle")}</strong>
              {soon.map((e) => (
                <div key={e.id}>{e.title} · {formatRelative(e.starts_at)}</div>
              ))}
            </div>
          ) : null}

          {upcoming.length === 0 && past.length === 0 ? (
            <p className={s.empty}>{t("board40.events.noEvents")}</p>
          ) : null}

          {upcoming.map((e) => (
            <EventRow key={e.id} serverId={serverId} event={e} canManage={canManage} onEdit={(ev) => setForm({ open: true, event: ev })} onChanged={() => setTick((n) => n + 1)} />
          ))}

          {past.length > 0 ? (
            <>
              <h2 className={s.sectionTitle}>{t("board40.events.past")}</h2>
              {past.map((e) => (
                <EventRow key={e.id} serverId={serverId} event={e} canManage={canManage} onEdit={(ev) => setForm({ open: true, event: ev })} onChanged={() => setTick((n) => n + 1)} />
              ))}
            </>
          ) : null}
        </>
      ) : null}

      {form.open ? (
        <EventForm serverId={serverId} event={form.event} onClose={() => setForm({ open: false, event: null })} onSaved={() => setTick((n) => n + 1)} />
      ) : null}
    </div>
  );
}
