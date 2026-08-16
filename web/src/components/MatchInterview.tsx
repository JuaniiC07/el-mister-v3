// Modal de entrevista post-partido: muestra preguntas basadas en el resultado
// y aplica efectos en moral/confianza según las respuestas del usuario.

import { useState, useEffect } from "react";
import {
  getPendingInterview,
  answerInterview,
  type MatchInterview,
  type InterviewOption,
} from "../api/client";
import { Badge, CmdFeedback } from "./ui";

interface Props {
  onDismiss: () => void;
}

export function MatchInterview({ onDismiss }: Props) {
  const [interview, setInterview] = useState<MatchInterview | null>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fb, setFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [results, setResults] = useState<Array<{ question: string; answer: string; morale_delta: number }>>([]);

  useEffect(() => {
    getPendingInterview()
      .then((r) => {
        setInterview(r.interview);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) return null;
  if (!interview) return null;

  const questions = interview.questions;
  const q = questions[currentQ];
  const totalMoraleDelta = results.reduce((acc, r) => acc + r.morale_delta, 0);

  const handleAnswer = async (option: InterviewOption) => {
    setSelectedOption(option.id);
    setFb({ kind: "busy", text: "Procesando respuesta..." });

    try {
      await answerInterview(
        interview.fixture_date,
        interview.home_team_id ?? 0,
        interview.away_team_id ?? 0,
        q.id,
        option.id,
      );

      setResults((prev) => [
        ...prev,
        { question: q.question, answer: option.label, morale_delta: option.morale_delta },
      ]);
      setFb({ kind: "ok", text: option.morale_delta > 0 ? `+${option.morale_delta} moral` : option.morale_delta < 0 ? `${option.morale_delta} moral` : "Sin efecto" });

      // Move to next question after a short delay
      setTimeout(() => {
        setSelectedOption(null);
        setFb({ kind: "idle", text: "" });
        if (currentQ < questions.length - 1) {
          setCurrentQ(currentQ + 1);
        } else {
          // Interview complete
          setFb({ kind: "ok", text: "Entrevista completada" });
        }
      }, 1200);
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
      setSelectedOption(null);
    }
  };

  const isComplete = results.length === questions.length;
  const resultLabel = interview.result === "win" ? "VICTORIA" : interview.result === "draw" ? "EMPATE" : "DERROTA";
  const resultColor = interview.result === "win" ? "text-good" : interview.result === "draw" ? "text-warn" : "text-bad";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-2xl">
        {/* Header */}
        <div className="border-b border-white/5 px-6 py-4 text-center">
          <div className="text-[10px] font-bold uppercase tracking-widest text-faint mb-2">Entrevista Post-Partido</div>
          <div className={`text-2xl font-black uppercase tracking-tight ${resultColor}`}>
            {resultLabel}
          </div>
          <div className="mt-1 text-sm text-muted">
            {interview.my_score} - {interview.rival_score} vs {interview.away_team}
          </div>
          {interview.comp && (
            <span className="mt-2 inline-block"><Badge tone="muted">{interview.comp}</Badge></span>
          )}
        </div>

        {/* Questions */}
        {!isComplete && q && (
          <div className="px-6 py-5">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-faint">
              Pregunta {currentQ + 1} de {questions.length}
            </div>
            <h3 className="mb-4 text-sm font-bold text-text leading-relaxed">{q.question}</h3>
            <div className="space-y-2">
              {q.options.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => void handleAnswer(opt)}
                  disabled={selectedOption !== null}
                  className={`w-full rounded-lg border px-4 py-3 text-left text-xs transition ${
                    selectedOption === opt.id
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-white/10 bg-surface2 text-text hover:border-accent/40 hover:bg-white/[0.03]"
                  } disabled:cursor-not-allowed`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <CmdFeedback kind={fb.kind} text={fb.text} className="mt-3" />
          </div>
        )}

        {/* Summary */}
        {isComplete && (
          <div className="px-6 py-5">
            <div className="mb-3 text-[10px] font-bold uppercase tracking-wider text-faint">
              Resumen de la entrevista
            </div>
            <div className="space-y-2">
              {results.map((r, i) => (
                <div key={i} className="rounded-lg bg-surface2 px-3 py-2">
                  <div className="text-[10px] text-faint">{r.question}</div>
                  <div className="mt-0.5 text-xs text-text">{r.answer}</div>
                  <div className={`mt-0.5 text-[10px] font-bold ${
                    r.morale_delta > 0 ? "text-good" : r.morale_delta < 0 ? "text-bad" : "text-muted"
                  }`}>
                    {r.morale_delta > 0 ? `+${r.morale_delta}` : r.morale_delta} moral
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-lg border border-white/5 bg-surface2 px-4 py-3">
              <span className="text-xs text-faint">Efecto total en moral</span>
              <span className={`font-num text-sm font-bold ${
                totalMoraleDelta > 0 ? "text-good" : totalMoraleDelta < 0 ? "text-bad" : "text-muted"
              }`}>
                {totalMoraleDelta > 0 ? "+" : ""}{totalMoraleDelta}
              </span>
            </div>
            <button
              onClick={onDismiss}
              className="mt-4 w-full rounded-lg bg-accent py-2.5 text-xs font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
