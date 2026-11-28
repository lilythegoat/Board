import { useEffect, useState } from "react";

import { ApiError } from "@/api/client";
import { board40Servers } from "@/api/board40servers";
import { describeError } from "@/lib/errors";
import { Field, TextArea } from "@/components/common/TextInput";
import { Select } from "@/components/common/Select";
import { Spinner } from "@/components/common/Spinner";
import { isolate } from "../bidi";
import { t } from "@/i18n";
import { selectServerChannels, useChannels } from "@/stores/channels";
import { useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";
import st from "@/components/settings/Settings.module.css";
import { SaveBar } from "../SettingsLayer";

/**
 * A server's welcome message: the words every new member is greeted with,
 * and the channel they are posted in. Empty words turn the welcome off, and
 * no channel means the system channel, where the join message already goes.
 * {user} in the words becomes the new member's name when it is posted.
 */
export default function WelcomePage({ serverId }: { serverId: string }) {
  const server = useServers((x) => x.byId[serverId]?.server);
  const channels = useChannels((c) => c.byId);
  const toast = useUI((u) => u.toast);

  const [text, setText] = useState("");
  const [channel, setChannel] = useState("");
  const [loaded, setLoaded] = useState<{ text: string; channel: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;

    board40Servers
      .welcome(serverId)
      .then((r) => {
        if (!alive) return;
        setText(r.text);
        setChannel(r.channel_id ?? "");
        setLoaded({ text: r.text, channel: r.channel_id ?? "" });
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [serverId]);

  if (!server) return null;

  const texts = selectServerChannels(channels, serverId).filter((c) => c.type === "text");
  const dirty = loaded !== null && (text !== loaded.text || channel !== loaded.channel);

  const reset = () => {
    if (!loaded) return;
    setText(loaded.text);
    setChannel(loaded.channel);
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await board40Servers.setWelcome(serverId, { text: text.trim(), channel_id: channel || null });
      setText(r.text);
      setChannel(r.channel_id ?? "");
      setLoaded({ text: r.text, channel: r.channel_id ?? "" });
      toast(t("board40.welcome.saved"), "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : describeError(err, t("board40.welcome.failed")), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className={st.title}>{t("board40.welcome.title")}</h2>

      {!loaded ? (
        <Spinner label={t("chat.pins.loading")} />
      ) : (
        <div className={st.form}>
          <p className={st.hint} style={{ marginTop: 0 }}>{t("board40.welcome.intro")}</p>

          <Field label={t("board40.welcome.textLabel")} hint={t("board40.welcome.textHint")}>
            <TextArea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={1000} placeholder={t("board40.welcome.placeholder")} />
          </Field>

          <Field label={t("board40.welcome.channelLabel")} hint={t("board40.welcome.channelHint")}>
            <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">{t("board40.welcome.systemChannel")}</option>
              {texts.map((c) => <option key={c.id} value={c.id}>{isolate(`#${c.name}`)}</option>)}
            </Select>
          </Field>
        </div>
      )}

      <SaveBar dirty={dirty} busy={busy} onReset={reset} onSave={() => void save()} />
    </>
  );
}
