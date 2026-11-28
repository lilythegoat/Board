import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { describeError } from "@/lib/errors";
import { useSettings } from "@/stores/settings";
import { audioContext, getMic, LevelMeter } from "@/voice/media";
import { t as tr_ } from "@/i18n";
import st from "./Settings.module.css";
import v from "@/components/voice/Voice.module.css";

/** How long the echo test records for. */
const RECORD_MS = 5000;

type Phase = "idle" | "recording" | "playing" | "error";

interface Recording {
  stream: MediaStream;
  recorder: MediaRecorder;
  meter: LevelMeter;
  timer: ReturnType<typeof setInterval>;
  stopAt: ReturnType<typeof setTimeout>;
  audio: HTMLAudioElement | null;
  url: string | null;
}

/**
 * Echo test: records a few seconds of the microphone and plays it back, so
 * the call's own level can be heard the way the others hear it. The
 * microphone test above it only shows levels; this one plays sound back.
 */
export function EchoTest() {
  const settings = useSettings((s) => s.settings.voice);
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  const aliveRef = useRef(true);

  const stopAll = () => {
    const r = recRef.current;
    if (!r) return;
    recRef.current = null;
    clearInterval(r.timer);
    clearTimeout(r.stopAt);
    try {
      if (r.recorder.state !== "inactive") r.recorder.stop();
    } catch {
      /* already stopped */
    }
    r.meter.close();
    r.audio?.pause();
    if (r.url) URL.revokeObjectURL(r.url);
    r.stream.getTracks().forEach((t) => t.stop());
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    if (typeof MediaRecorder === "undefined") {
      setProblem(tr_("board40.echo.unsupported"));
      setPhase("error");
      return;
    }
    stopAll();
    setProblem(null);
    setLevel(0);
    let stream: MediaStream;
    try {
      const ctx = audioContext();
      stream = await getMic(settings);
      if (ctx.state === "suspended") await ctx.resume();
      if (!aliveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const meter = new LevelMeter(ctx, stream);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        if (!aliveRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size === 0) {
          stopAll();
          setPhase("idle");
          return;
        }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        const cur = recRef.current;
        if (cur) {
          cur.audio = audio;
          cur.url = url;
        }
        setPhase("playing");
        audio.onended = () => {
          if (!aliveRef.current) return;
          stopAll();
          setLevel(0);
          setPhase("idle");
        };
        audio.onerror = () => {
          if (!aliveRef.current) return;
          stopAll();
          setLevel(0);
          setPhase("idle");
        };
        void audio.play().catch(() => {
          if (!aliveRef.current) return;
          stopAll();
          setLevel(0);
          setPhase("idle");
        });
      };
      recorder.start();
      const timer = setInterval(() => setLevel(meter.level()), 60);
      const stopAt = setTimeout(() => {
        try {
          recorder.stop();
        } catch {
          /* already stopped */
        }
      }, RECORD_MS);
      recRef.current = { stream, recorder, meter, timer, stopAt, audio: null, url: null };
      setPhase("recording");
    } catch (err) {
      console.error("echo test failed", err);
      setProblem(describeError(err, tr_("board40.echo.failed")));
      setPhase("error");
    }
  };

  // Stopping early still plays back what was recorded so far.
  const stopEarly = () => {
    const r = recRef.current;
    if (!r) return;
    clearTimeout(r.stopAt);
    try {
      r.recorder.stop();
    } catch {
      /* already stopped */
    }
  };

  return (
    <>
      <h3 data-setting="echoTest" className={st.h5}>
        {tr_("board40.echo.title")}
      </h3>
      <p className={st.hint}>{tr_("board40.echo.hint")}</p>
      <div>
        <Button
          size="sm"
          variant={phase === "recording" ? "danger" : "secondary"}
          onClick={() => (phase === "recording" ? stopEarly() : void start())}
          disabled={phase === "playing"}
          data-testid="echo-test"
        >
          {phase === "recording" ? tr_("board40.echo.stop") : phase === "playing" ? tr_("board40.echo.playing") : tr_("board40.echo.record")}
        </Button>
        {phase === "recording" ? (
          <div className={v.meter} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} aria-label={tr_("board40.echo.recording")} data-testid="echo-level" style={{ marginTop: 8 }}>
            <div className={v.meterFill} style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
        ) : null}
        {phase === "recording" ? (
          <p className={st.hint} style={{ marginTop: 6 }}>
            {tr_("board40.echo.recording")}
          </p>
        ) : null}
        {problem ? (
          <div className={st.dangerBox} style={{ marginTop: 8 }} role="alert" data-testid="echo-error">
            {problem}
          </div>
        ) : null}
      </div>
    </>
  );
}
