import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "@/api/client";
import { board40Servers } from "@/api/board40servers";
import { Button } from "@/components/common/Button";
import { LoadError } from "@/components/common/LoadError";
import { Spinner } from "@/components/common/Spinner";
import { Field, TextArea } from "@/components/common/TextInput";
import { t } from "@/i18n";
import { useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";
import s from "./ServerQuestionsPage.module.css";

export default function ServerQuestionsPage() {
  const { serverId } = useParams();
  const server = useServers((x) => (serverId ? x.byId[serverId]?.server : undefined));
  const toast = useUI((u) => u.toast);

  const [questions, setQuestions] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!serverId) return;

    let alive = true;
    setFailed(false);

    board40Servers
      .joinQuestions(serverId)
      .then((r) => {
        if (!alive) return;
        setQuestions(r.questions);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    board40Servers
      .joinAnswersMine(serverId)
      .then((r) => {
        if (!alive) return;
        const mine: Record<number, string> = {};
        for (const a of r.answers) mine[a.position] = a.answer;
        setAnswers(mine);
        setSubmitted(r.answers.length > 0);
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [serverId, tick]);

  if (!serverId) return null;

  const save = async () => {
    if (!questions) return;

    setBusy(true);
    try {
      await board40Servers.saveJoinAnswers(
        serverId,
        questions.map((_, i) => ({ position: i, answer: answers[i] ?? "" })).filter((a) => a.answer.trim() !== ""),
      );
      setSubmitted(true);
      toast(t("board40.joinQuestions.submitted"), "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : t("board40.joinQuestions.failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.page}>
      <Link className={s.back} to={`/channels/${serverId}`}>
        ← {server?.name ?? t("board40.joinQuestions.back")}
      </Link>

      <h1 className={s.title}>{t("board40.joinQuestions.answerTitle")}</h1>
      {server ? <p className={s.sub}>{server.name}</p> : null}

      {failed ? <LoadError message={t("board40.joinQuestions.failed")} onRetry={() => setTick((n) => n + 1)} /> : null}
      {questions === null && !failed ? <Spinner label={t("chat.pins.loading")} /> : null}

      {questions !== null ? (
        questions.length === 0 ? (
          <p className={s.empty}>{t("board40.joinQuestions.noQuestions")}</p>
        ) : (
          <>
            <p className={s.intro}>{t("board40.joinQuestions.answerIntro")}</p>
            {submitted ? <p className={s.done}>{t("board40.joinQuestions.answered")}</p> : null}
            <div className={s.form}>
              {questions.map((q, i) => (
                <Field key={i} label={`${i + 1}. ${q}`}>
                  <TextArea
                    value={answers[i] ?? ""}
                    onChange={(e) => setAnswers((cur) => ({ ...cur, [i]: e.target.value }))}
                    rows={3}
                    maxLength={1000}
                    placeholder={t("board40.joinQuestions.answerPlaceholder")}
                  />
                </Field>
              ))}
            </div>
            <div className={s.actions}>
              <Button variant="primary" loading={busy} onClick={() => void save()}>
                {submitted ? t("board40.joinQuestions.updateAnswers") : t("board40.joinQuestions.submitAnswers")}
              </Button>
            </div>
          </>
        )
      ) : null}
    </div>
  );
}
