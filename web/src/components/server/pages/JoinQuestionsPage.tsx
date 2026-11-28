import { useEffect, useMemo, useState } from "react";

import { ApiError } from "@/api/client";
import { board40Servers, type JoinAnswer } from "@/api/board40servers";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { describeError } from "@/lib/errors";
import { Field, TextInput } from "@/components/common/TextInput";
import { Spinner } from "@/components/common/Spinner";
import { t } from "@/i18n";
import { formatFull } from "@/lib/time";
import { displayName, useUsers } from "@/stores/users";
import { useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";
import st from "@/components/settings/Settings.module.css";
import { SaveBar } from "../SettingsLayer";
import s from "./JoinQuestionsPage.module.css";

const MAX_QUESTIONS = 3;

/**
 * A server's screening questions: up to three things every new member is
 * asked, and the answers that came back. Joining is never blocked on them —
 * members answer from the server's menu, and moderators read the answers
 * here. An empty question is no question at all.
 */
export default function JoinQuestionsPage({ serverId }: { serverId: string }) {
  const server = useServers((x) => x.byId[serverId]?.server);
  const users = useUsers((u) => u.byId);
  const toast = useUI((u) => u.toast);

  const [questions, setQuestions] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState<JoinAnswer[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;

    board40Servers
      .joinQuestions(serverId)
      .then((r) => {
        if (!alive) return;
        setQuestions(r.questions);
        setLoaded(r.questions);
      })
      .catch(() => undefined);

    board40Servers
      .joinAnswers(serverId)
      .then((r) => {
        if (!alive) return;
        useUsers.getState().upsert(r.users);
        setAnswers(r.answers);
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [serverId]);

  const byUser = useMemo(() => {
    const groups = new Map<string, JoinAnswer[]>();
    for (const a of answers) {
      const list = groups.get(a.user_id) ?? [];
      list.push(a);
      groups.set(a.user_id, list);
    }
    return [...groups.entries()].map(([userId, list]) => ({ userId, list: list.sort((a, b) => a.position - b.position) }));
  }, [answers]);

  if (!server) return null;

  const dirty = loaded !== null && (questions.length !== loaded.length || questions.some((q, i) => q !== loaded[i]));

  const setQuestion = (i: number, value: string) => {
    setQuestions((cur) => {
      const next = [...cur];
      while (next.length <= i) next.push("");
      next[i] = value;
      return next;
    });
  };

  const reset = () => {
    if (loaded) setQuestions(loaded);
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await board40Servers.setJoinQuestions(serverId, questions.map((q) => q.trim()).filter((q) => q !== ""));
      setQuestions(r.questions);
      setLoaded(r.questions);
      toast(t("board40.joinQuestions.saved"), "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : describeError(err, t("board40.joinQuestions.failed")), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className={st.title}>{t("board40.joinQuestions.title")}</h2>

      {loaded === null ? (
        <Spinner label={t("chat.pins.loading")} />
      ) : (
        <div className={st.form}>
          <p className={st.hint} style={{ marginTop: 0 }}>{t("board40.joinQuestions.intro")}</p>

          {Array.from({ length: MAX_QUESTIONS }, (_, i) => (
            <Field key={i} label={t("board40.joinQuestions.questionLabel", { n: i + 1 })}>
              <TextInput value={questions[i] ?? ""} onChange={(e) => setQuestion(i, e.target.value)} maxLength={200} placeholder={t("board40.joinQuestions.questionPlaceholder")} />
            </Field>
          ))}
        </div>
      )}

      <SaveBar dirty={dirty} busy={busy} onReset={reset} onSave={() => void save()} />

      <div className={s.answers}>
        <h3 className={s.answersTitle}>{t("board40.joinQuestions.answersTitle")}</h3>
        {byUser.length === 0 ? (
          <p className={st.hint}>{t("board40.joinQuestions.noAnswers")}</p>
        ) : (
          byUser.map(({ userId, list }) => (
            <div key={userId} className={s.answerCard}>
              <div className={s.answerWho}>
                <Avatar id={userId} avatarId={users[userId]?.avatar_id ?? null} name={displayName(users[userId])} size={28} />
                <span className={s.answerName}>{displayName(users[userId])}</span>
                <span className={s.answerWhen}>{formatFull(list[0].updated_at)}</span>
              </div>
              {list.map((a) => (
                <div key={a.position} className={s.answerLine}>
                  <div className={s.answerQ}>{questions[a.position] ?? t("board40.joinQuestions.questionLabel", { n: a.position + 1 })}</div>
                  <div className={s.answerA}>{a.answer}</div>
                </div>
              ))}
            </div>
          ))
        )}
        {byUser.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => void board40Servers.joinAnswers(serverId).then((r) => { useUsers.getState().upsert(r.users); setAnswers(r.answers); }).catch(() => undefined)}>
            {t("board40.joinQuestions.refresh")}
          </Button>
        ) : null}
      </div>
    </>
  );
}
