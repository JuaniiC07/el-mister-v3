import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  api,
  type CareerDetail,
  type PressAnswerRes,
  type PressStateRes,
  type PressQuestion,
  type StartCareerRes,
} from "../api/client";
import { Card, Badge, Bar } from "../components/ui";
import { IconBoard, IconChevron, IconShield, IconUsers } from "../components/icons";

function prioTone(p: string): "accent" | "muted" | "good" | "warn" | "bad" {
  if (p === "top") return "bad";
  if (p === "mid") return "warn";
  return "muted";
}

type Phase = "board" | "press" | "effect" | "done";

export default function NewCareer() {
  const { uid } = useParams();
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("board");
  const [career, setCareer] = useState<CareerDetail | null>(null);
  const [press, setPress] = useState<PressStateRes | null>(null);
  const [effect, setEffect] = useState<PressAnswerRes["effect"] | null>(null);
  const [question, setQuestion] = useState<PressQuestion | null>(null);
  const [answered, setAnswered] = useState(0);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadStart = useCallback(() => {
    if (!uid) return;
    api<StartCareerRes>(`/careers/${encodeURIComponent(uid)}/start`, { method: "POST" })
      .then((r) => {
        setCareer(r.career);
        setTotal(r.board.press_total);
        setAnswered(r.press.answered.length);
        if (r.press.answered.length >= r.board.press_total) {
          finish();
        }
      })
      .catch(console.error);
  }, [uid]);

  const loadPress = useCallback(() => {
    if (!uid) return;
    api<PressStateRes>(`/careers/${encodeURIComponent(uid)}/press`)
      .then((p) => {
        setPress(p);
        setAnswered(p.answered);
        setTotal(p.total);
        setQuestion(p.question);
        if (p.done) finish();
      })
      .catch(console.error);
  }, [uid]);

  useEffect(() => {
    loadStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  function finish(): void {
    if (!uid) return;
    api<{ ok: boolean }>(`/careers/${encodeURIComponent(uid)}/finish`, { method: "POST" })
      .then(() => navigate("/home"))
      .catch(console.error);
  }

  async function acceptObjectives(): Promise<void> {
    if (!uid) return;
    setBusy(true);
    try {
      await api<{ ok: boolean }>(`/careers/${encodeURIComponent(uid)}/accept-objectives`, { method: "POST" });
      setPhase("press");
      loadPress();
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  async function answer(optionIdx: number): Promise<void> {
    if (!uid || !question) return;
    setBusy(true);
    try {
      const r = await api<PressAnswerRes>(`/careers/${encodeURIComponent(uid)}/press`, {
        method: "POST",
        body: JSON.stringify({ question_id: question.id, option: optionIdx }),
      });
      setEffect(r.effect);
      setAnswered(r.answered);
      setTotal(r.total);
      setPhase("effect");
      if (r.done) {
        setTimeout(() => finish(), 900);
      } else {
        setTimeout(() => {
          setPhase("press");
          loadPress();
        }, 900);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const objectives = career?.objectives ?? [];
  const conf = press?.board_confidence ?? career?.board_confidence ?? 50;
  const morale = press?.team_morale ?? career?.team_morale ?? 65;

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-6">
      {/* Stepper */}
      <div className="flex items-center gap-2">
        <Step n={1} label="Junta directiva" active={phase === "board"} done={phase !== "board"} />
        <Step n={2} label="Rueda de prensa" active={phase === "press" || phase === "effect"} done={phase === "done"} />
      </div>

      {/* Fase 1: junta directiva */}
      {phase === "board" && (
        <Card className="overflow-hidden">
          <div className="border-b border-white/5 bg-gradient-to-br from-accent/10 to-accent-2/10 p-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <IconBoard className="size-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold uppercase tracking-tight">Junta directiva</h1>
                <p className="text-xs text-muted">
                  {career?.club_name ?? "—"} · {career?.league ?? "—"} · Temporada {career?.season ?? "—"}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-6">
            <p className="text-sm text-muted">
              Te reciben los miembros del consejo. Sobre la mesa, los objetivos que proponen para esta
              temporada:
            </p>

            {objectives.length > 0 ? (
              <div className="space-y-3">
                {objectives.map((o, i) => (
                  <div key={i} className="rounded-xl border border-white/5 bg-surface2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-text">{o.title}</h3>
                      <Badge tone={prioTone(o.priority)}>
                        {o.priority === "top" ? "Prioritario" : o.priority === "mid" ? "Importante" : "Complementario"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted">{o.detail}</p>
                  </div>
                ))}
              </div>
            ) : (
              <Card className="p-6 text-center text-sm text-faint">
                Sin objetivos exportados desde FC26. Continúa y la directiva te irá marcando el rumbo.
              </Card>
            )}

            {/* Estado del club */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/5 p-4">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
                  <span>Confianza directiva</span>
                  <span className="font-num text-accent">{conf}%</span>
                </div>
                <Bar value={conf} />
              </div>
              <div className="rounded-xl border border-white/5 p-4">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
                  <span>Moral del vestuario</span>
                  <span className="font-num text-text">{morale}%</span>
                </div>
                <Bar value={morale} />
              </div>
            </div>

            <button
              onClick={acceptObjectives}
              disabled={busy}
              className="w-full rounded-lg bg-accent py-3 text-xs font-bold uppercase tracking-widest text-on-accent transition hover:bg-accent-strong disabled:opacity-50"
            >
              Aceptar objetivos · pasar a la rueda de prensa
            </button>
          </div>
        </Card>
      )}

      {/* Fase 2: rueda de prensa */}
      {(phase === "press" || phase === "effect") && (
        <>
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <IconShield className="size-4" />
                </div>
                <div>
                  <h1 className="text-lg font-bold uppercase tracking-tight">Rueda de prensa</h1>
                  <p className="text-xs text-muted">
                    Pregunta {Math.min(answered + 1, total)} de {total}
                  </p>
                </div>
              </div>
              <div className="w-40">
                <Bar value={total > 0 ? (answered / total) * 100 : 0} />
              </div>
            </div>

            {/* Estado tras la última respuesta */}
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/5 p-3">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
                  <span>Confianza directiva</span>
                  <span className="font-num text-accent">{conf}%</span>
                </div>
                <Bar value={conf} />
              </div>
              <div className="rounded-xl border border-white/5 p-3">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
                  <span>Moral del vestuario</span>
                  <span className="font-num text-text">{morale}%</span>
                </div>
                <Bar value={morale} />
              </div>
            </div>

            {phase === "effect" && effect && (
              <div className="animate-scale-in mb-4 rounded-xl border border-accent/20 bg-accent-soft p-4">
                <div className="flex items-center gap-4">
                  <div className="text-center">
                    <div className="text-[10px] uppercase tracking-wider text-faint">Directiva</div>
                    <div className={`font-num text-lg font-bold ${effect.board_delta >= 0 ? "text-good" : "text-bad"}`}>
                      {effect.board_delta >= 0 ? `+${effect.board_delta}` : effect.board_delta}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-[10px] uppercase tracking-wider text-faint">Moral</div>
                    <div className={`font-num text-lg font-bold ${effect.morale_delta >= 0 ? "text-good" : "text-bad"}`}>
                      {effect.morale_delta >= 0 ? `+${effect.morale_delta}` : effect.morale_delta}
                    </div>
                  </div>
                  <p className="flex-1 text-xs text-muted">{effect.note}</p>
                </div>
              </div>
            )}

            {phase === "press" && question && (
              <div>
                <p className="text-xs text-faint">{question.context}</p>
                <h2 className="mt-2 text-xl font-bold text-text">{question.question}</h2>
                <div className="mt-4 space-y-2">
                  {question.options.map((o, i) => (
                    <button
                      key={i}
                      onClick={() => answer(i)}
                      disabled={busy}
                      className="group flex w-full items-center justify-between gap-3 rounded-xl border border-white/5 bg-surface2 px-4 py-3 text-left text-sm text-muted transition hover:border-accent/40 hover:text-text disabled:opacity-50"
                    >
                      <span className="flex-1">{o.label}</span>
                      <IconChevron className="size-4 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Step({ n, label, active, done }: { n: number; label: string; active: boolean; done: boolean }) {
  return (
    <div className={`flex items-center gap-2 ${done ? "text-good" : active ? "text-accent" : "text-faint"}`}>
      <div
        className={`flex size-6 items-center justify-center rounded-full text-[11px] font-bold ${
          done ? "bg-good-soft" : active ? "bg-accent-soft" : "bg-surface2"
        }`}
      >
        {done ? "✓" : n}
      </div>
      <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
      <IconUsers className="sr-only" />
    </div>
  );
}
