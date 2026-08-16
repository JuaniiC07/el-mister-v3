import { useState, useEffect, useRef } from "react";
import {
  type Negotiation,
  type NegTerm,
  performNegotiationAction,
} from "../api/client";
import { PlayerFace, TeamCrest, formatMoney } from "./ui";

interface RemoteChatModalProps {
  negotiation: Negotiation | null;
  isOpen: boolean;
  onClose: () => void;
  onNegotiationUpdate: (updated: Negotiation) => void;
  transferBudget?: number;
  wageBudget?: number;
}

const PERSONALITY_MAP: Record<string, { label: string; color: string; desc: string }> = {
  shark: {
    label: "🦈 Negociador Implacable",
    color: "text-rose-400 bg-rose-500/15 border-rose-500/30",
    desc: "Exige cifras elevadas y tiene tolerancia muy baja a regateos.",
  },
  hardball: {
    label: "💼 Duro de Roer",
    color: "text-amber-400 bg-amber-500/15 border-amber-500/30",
    desc: "Firme en su postura; no dudará en romper si no hay avances.",
  },
  mercenary: {
    label: "💰 Mercenario / Ambicioso",
    color: "text-fuchsia-400 bg-fuchsia-500/15 border-fuchsia-500/30",
    desc: "Busca maximizar cifras económicas y primas en cada ronda.",
  },
  pragmatic: {
    label: "⚖️ Pragmático",
    color: "text-cyan-400 bg-cyan-500/15 border-cyan-500/30",
    desc: "Dispuesto a encontrar puntos de encuentro equilibrados.",
  },
  family: {
    label: "🤝 Conciliador / Familiar",
    color: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
    desc: "Valora la estabilidad deportiva y el rol en el equipo.",
  },
  gentleman: {
    label: "👔 Diplomático",
    color: "text-indigo-400 bg-indigo-500/15 border-indigo-500/30",
    desc: "Negociación cordial, profesional y de diálogo abierto.",
  },
};

export function RemoteChatModal({
  negotiation,
  isOpen,
  onClose,
  onNegotiationUpdate,
  transferBudget = 25_000_000,
  wageBudget = 120_000,
}: RemoteChatModalProps) {
  const [neg, setNeg] = useState<Negotiation | null>(negotiation);
  const [loading, setLoading] = useState(false);
  const [showCustomOffer, setShowCustomOffer] = useState(false);

  // Custom offer form state
  const [customWage, setCustomWage] = useState<number>(2000);
  const [customMonths, setCustomMonths] = useState<number>(36);
  const [customBonus, setCustomBonus] = useState<number>(5000);
  const [customFee, setCustomFee] = useState<number>(0);
  const [customSellOn, setCustomSellOn] = useState<number>(0);
  const [customRole, setCustomRole] = useState<string>("Titular habitual");
  const [customClause, setCustomClause] = useState<number | "">("");

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNeg(negotiation);
    if (negotiation) {
      setCustomWage(negotiation.demands?.wage_max ?? negotiation.terms?.wage ?? 2000);
      setCustomMonths(negotiation.demands?.months ?? negotiation.terms?.months ?? 36);
      setCustomBonus(negotiation.demands?.bonus ?? negotiation.terms?.bonus ?? 0);
      setCustomFee(negotiation.terms?.fee ?? (negotiation.kind === "signing" ? negotiation.player_value : negotiation.player_value));
      setCustomSellOn(negotiation.terms?.sell_on ?? 0);
      setCustomRole(negotiation.demands?.role ?? "Titular habitual");
      setCustomClause(negotiation.demands?.release_clause ?? "");
    }
  }, [negotiation]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [neg?.log]);

  if (!isOpen || !neg) return null;

  const isClosed = neg.status !== "open";
  const isAccepted = neg.status === "accepted";
  const isWalked = neg.status === "walked" || neg.status === "cancelled";
  const isIncoming = neg.kind === "incoming";

  const personalityInfo =
    PERSONALITY_MAP[neg.agent_personality] ?? {
      label: "⚖️ Pragmático",
      color: "text-cyan-400 bg-cyan-500/15 border-cyan-500/30",
      desc: "Dispuesto a escuchar propuestas equilibradas.",
    };

  const handleAction = async (
    type: "offer" | "contest" | "stall" | "accept" | "walkaway",
    dialogueKey?: string,
    terms?: NegTerm,
  ) => {
    if (loading || isClosed) return;
    setLoading(true);
    try {
      const res = await performNegotiationAction(neg.id, {
        type,
        dialogueKey,
        terms,
      });
      setNeg(res.negotiation);
      onNegotiationUpdate(res.negotiation);
      setShowCustomOffer(false);
    } catch (e) {
      alert(`Error en la negociación: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSendCustomOffer = () => {
    handleAction("offer", undefined, {
      fee: customFee,
      wage: isIncoming ? neg.player_data.current_wage ?? 1500 : customWage,
      months: isIncoming ? 48 : customMonths,
      bonus: isIncoming ? 0 : customBonus,
      sell_on: customSellOn,
      role: isIncoming ? "Traspaso Definitivo" : customRole,
      release_clause: customClause ? Number(customClause) : null,
    });
  };

  // Financial calculations
  const effectiveFee = customFee || neg.terms?.fee || neg.player_value;
  const currentWeeklyWage = customWage || neg.demands?.wage_max || 2000;
  const yearlyWageImpact = currentWeeklyWage * 52;
  const profitOverValuation = Math.max(0, effectiveFee - neg.player_value);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4 md:p-6 backdrop-blur-xl animate-fade-in">
      <div className="flex h-[92vh] max-h-[860px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b111c] shadow-[0_25px_70px_rgba(0,0,0,0.8)] text-text">
        {/* ─────────────────────────────────────────────────────────────
            MODAL TOP HEADER
            ───────────────────────────────────────────────────────────── */}
        <header className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#070d18]/95 px-5 py-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-600 to-indigo-600 text-white shadow-md">
              <svg className="size-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xs font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-300 via-pink-300 to-cyan-300 uppercase">
                  {isIncoming
                    ? "NEGOCIACIÓN DE VENTA / OFERTA ENTRANTE"
                    : neg.kind === "renewal"
                      ? "RENOVACIÓN DE CONTRATO"
                      : "DISPONIBILIDAD Y FICHAJE"}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    isAccepted
                      ? "bg-good/20 text-good border border-good/40"
                      : isWalked
                        ? "bg-bad/20 text-bad border border-bad/40"
                        : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 animate-pulse"
                  }`}
                >
                  {isAccepted ? "✓ Acuerdo Alcanzado" : isWalked ? "✕ Negociación Rota" : "● En Negociación"}
                </span>
              </div>
              <p className="text-[11px] text-faint truncate mt-0.5">
                {neg.player_name} · {isIncoming ? `Club solicitante: ${neg.club_name}` : `Representado por ${neg.agent_name}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 ml-3">
            <button
              onClick={onClose}
              className="rounded-xl border border-white/15 bg-surface2/80 px-4 py-1.5 text-xs font-bold text-muted transition hover:border-white/30 hover:bg-surface3 hover:text-white"
            >
              {isClosed ? "Cerrar" : "Salir de la Reunión"}
            </button>
          </div>
        </header>

        {/* ─────────────────────────────────────────────────────────────
            3-COLUMN MAIN BODY (Spacious FM Layout)
            ───────────────────────────────────────────────────────────── */}
        <div className="flex flex-1 overflow-hidden">
          {/* ── 1. LEFT COLUMN: AGENT & PLAYER PROFILE (320px) ────── */}
          <aside className="hidden lg:flex w-[320px] shrink-0 flex-col gap-3.5 overflow-y-auto border-r border-white/10 bg-[#070c16]/90 p-4 scrollbar-thin">
            {/* AGENT CARD */}
            <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 shadow-sm space-y-3">
              <div className="flex items-start gap-3">
                <div className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-900 via-indigo-900 to-slate-800 border border-purple-500/30 text-xl font-black text-purple-200 shadow-md">
                  {neg.agent_name.charAt(0)}
                  <span className="absolute -bottom-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-accent text-[9px] font-bold text-black ring-2 ring-[#070c16]">
                    💼
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {neg.player_data.team_id ? <TeamCrest teamid={neg.player_data.team_id} size="xs" fallback="🛡️" /> : null}
                    <span className="text-[9px] font-black uppercase tracking-wider text-faint block truncate">
                      {isIncoming ? `Director Deportivo · ${neg.club_name}` : "Representante"}
                    </span>
                  </div>
                  <h3 className="text-xs font-black text-white leading-snug break-words">
                    {neg.agent_name}
                  </h3>
                  <div className="mt-1.5">
                    <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10px] font-black ${personalityInfo.color}`}>
                      {personalityInfo.label}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/5 pt-2.5 text-[11px]">
                <div>
                  <span className="block text-[9px] font-black tracking-wider text-faint uppercase">Perfil del Intermediario</span>
                  <span className="text-muted text-[11px] leading-tight block mt-0.5">{personalityInfo.desc}</span>
                </div>
                <div>
                  <span className="block text-[9px] font-black tracking-wider text-faint uppercase">Cargo / Club</span>
                  <span className="font-semibold text-slate-300">{neg.agent_influence}</span>
                </div>
                <div>
                  <div className="flex justify-between text-[9px] font-black tracking-wider text-faint uppercase mb-1">
                    <span>Nivel de Paciencia</span>
                    <span className={neg.patience <= 1 ? "text-bad font-black" : "text-cyan-300"}>
                      {neg.patience} / {neg.max_patience} rondas
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface3/80 p-0.5">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        neg.patience <= 1
                          ? "bg-bad shadow-[0_0_8px_rgba(239,68,68,0.6)]"
                          : neg.patience <= 3
                            ? "bg-warn shadow-[0_0_8px_rgba(234,179,8,0.6)]"
                            : "bg-good shadow-[0_0_8px_rgba(34,197,94,0.6)]"
                      }`}
                      style={{ width: `${Math.max(10, (neg.patience / neg.max_patience) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* TARGET PLAYER CARD */}
            <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <PlayerFace playerid={neg.player_id} size="md" fallback={neg.player_name.charAt(0)} />
                  <span className="absolute -bottom-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-black text-black ring-2 ring-[#070c16]">
                    {neg.player_overall}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-black text-white truncate leading-snug">{neg.player_name}</h4>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted mt-0.5">
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-black text-accent">
                      {neg.player_data.position_name || "DFC"}
                    </span>
                    <span>·</span>
                    <span>{neg.player_data.age || 25} años</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-white/5 pt-2.5 text-[11px]">
                <div className="rounded-xl bg-surface2/60 p-2 border border-white/5">
                  <span className="block text-[9px] text-faint font-bold">OVR / POT</span>
                  <span className="font-black text-white text-xs">{neg.player_overall} / {neg.player_potential}</span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2 border border-white/5">
                  <span className="block text-[9px] text-faint font-bold">Valor Tasado</span>
                  <span className="font-black text-amber-300 text-xs font-num">{formatMoney(neg.player_value)}</span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2 border border-white/5">
                  <span className="block text-[9px] text-faint font-bold">Pie Hábil</span>
                  <span className="font-semibold text-slate-300">{neg.player_data.preferred_foot || "Derecho"}</span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2 border border-white/5">
                  <span className="block text-[9px] text-faint font-bold">Personalidad</span>
                  <span className="font-semibold text-slate-300 truncate block">{neg.player_data.personality_name || "Profesional"}</span>
                </div>
              </div>

              {neg.player_data.current_wage ? (
                <div className="rounded-xl bg-surface2/40 px-3 py-2 text-[10px] text-faint flex items-center justify-between">
                  <span>Sueldo actual en tu club:</span>
                  <span className="font-bold text-slate-300 font-num">{formatMoney(neg.player_data.current_wage)}/sem</span>
                </div>
              ) : null}
            </div>
          </aside>

          {/* ── 2. CENTER COLUMN: INTERACTIVE CHAT STREAM & ACTIONS ── */}
          <main className="flex flex-1 flex-col overflow-hidden bg-[#090f19] min-w-0">
            {/* CHAT LOG STREAM */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 scrollbar-thin">
              {neg.log.map((msg, i) => {
                const isAgent = msg.from === "agent";
                const isYou = msg.from === "you";

                return (
                  <div
                    key={i}
                    className={`flex flex-col ${isYou ? "items-end" : "items-start"} animate-fade-in max-w-full`}
                  >
                    <div className="flex items-center gap-2 text-[10px] font-black text-faint mb-1 px-1">
                      {isAgent ? (
                        <>
                          <span className="size-2 rounded-full bg-cyan-400 inline-block shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
                          <span className="text-cyan-300">{isIncoming ? `Director Deportivo · ${neg.club_name}` : neg.agent_name}</span>
                        </>
                      ) : (
                        <>
                          <span className="text-accent">Tú (Mánager)</span>
                          <span className="size-2 rounded-full bg-accent inline-block shadow-[0_0_6px_rgba(20,184,166,0.8)]" />
                        </>
                      )}
                    </div>

                    <div
                      className={`max-w-[85%] sm:max-w-[78%] rounded-2xl p-4 text-xs shadow-lg leading-relaxed ${
                        isYou
                          ? "bg-gradient-to-br from-teal-950/60 to-emerald-950/60 border border-teal-500/40 text-slate-100 rounded-tr-none"
                          : msg.tone === "good"
                            ? "bg-gradient-to-br from-emerald-950/70 to-surface2 border border-emerald-500/40 text-slate-100 rounded-tl-none"
                            : msg.tone === "bad"
                              ? "bg-gradient-to-br from-rose-950/70 to-surface2 border border-rose-500/40 text-slate-100 rounded-tl-none"
                              : msg.tone === "warn"
                                ? "bg-gradient-to-br from-amber-950/70 to-surface2 border border-amber-500/40 text-slate-100 rounded-tl-none"
                                : "bg-surface2/90 border border-white/10 text-slate-200 rounded-tl-none"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {/* INCOMING OFFER HIGHLIGHT CARD */}
                      {isIncoming && msg.terms?.fee ? (
                        <div className="mt-3 rounded-xl border border-fuchsia-500/30 bg-fuchsia-950/40 p-3 text-[11px] space-y-1.5">
                          <div className="font-black text-fuchsia-300 flex items-center gap-1.5">
                            <span>📋 Propuesta de Traspaso Entrante</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[10px]">
                            <div>
                              <span className="text-faint block">Cuota Ofertada:</span>
                              <span className="font-black text-amber-300 text-xs font-num">
                                {formatMoney(msg.terms.fee)}
                              </span>
                            </div>
                            <div>
                              <span className="text-faint block">Plusvalía Reventa:</span>
                              <span className="font-bold text-slate-200">
                                {msg.terms.sell_on ? `${msg.terms.sell_on}%` : "0% (Sin cláusula)"}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* CONTRACT DEMANDS HIGHLIGHT BOX (ONLY FOR SIGNING/RENEWAL) */}
                      {!isIncoming && msg.demands ? (
                        <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-950/40 p-3 text-[11px]">
                          <div className="font-black text-cyan-300 mb-1.5 flex items-center gap-1.5">
                            <span>📄 Pretensiones del Jugador</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-muted">
                            <div>
                              Sueldo pretendido:{" "}
                              <span className="font-bold text-white">
                                {formatMoney(msg.demands.wage_min)} - {formatMoney(msg.demands.wage_max)}/sem
                              </span>
                            </div>
                            <div>
                              Duración:{" "}
                              <span className="font-bold text-white">
                                {Math.round(msg.demands.months / 12)} años
                              </span>
                            </div>
                            <div>
                              Rol: <span className="font-bold text-white">{msg.demands.role}</span>
                            </div>
                            {msg.demands.bonus ? (
                              <div>
                                Prima de firma:{" "}
                                <span className="font-bold text-white">{formatMoney(msg.demands.bonus)}</span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className="flex items-center gap-2.5 text-xs text-faint italic animate-pulse p-2">
                  <span className="size-2 rounded-full bg-cyan-400 animate-ping" />
                  <span>{neg.agent_name} está redactando su respuesta…</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* ── ACTION SELECTION PANEL (FOOTBALL MANAGER STYLE) ──── */}
            <div className="border-t border-white/10 bg-[#070d18] p-4 sm:p-5">
              {!isClosed ? (
                <>
                  {!showCustomOffer ? (
                    <div className="space-y-3">
                      {/* CATEGORY: AGREE / ACEPTAR */}
                      <div>
                        <span className="text-[9px] font-black tracking-widest text-good uppercase block mb-1.5">
                          {isIncoming ? "ACEPTAR OFERTA DE TRASPASO" : "ACEPTAR CONDICIONES"}
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            onClick={() => handleAction("accept")}
                            disabled={loading}
                            className="flex items-center justify-between rounded-xl border border-good/40 bg-good/15 p-3 text-left text-xs font-black text-good hover:bg-good/25 hover:border-good/60 transition disabled:opacity-50 shadow-sm"
                          >
                            <span>
                              {isIncoming
                                ? `✓ Aceptar venta por ${formatMoney(neg.terms.fee || neg.player_value)}`
                                : `✓ Aceptar demandas (${formatMoney(neg.demands?.wage_max)}/sem)`}
                            </span>
                            <span className="text-sm font-black">❯</span>
                          </button>
                          <button
                            onClick={() => setShowCustomOffer(true)}
                            disabled={loading}
                            className="flex items-center justify-between rounded-xl border border-accent/40 bg-accent/15 p-3 text-left text-xs font-black text-accent hover:bg-accent/25 hover:border-accent/60 transition disabled:opacity-50 shadow-sm"
                          >
                            <span>✍ Hacer contraoferta personalizada</span>
                            <span className="text-sm font-black">❯</span>
                          </button>
                        </div>
                      </div>

                      {/* CATEGORY: CONTEST / DISPUTAR O NEGOCIAR */}
                      <div>
                        <span className="text-[9px] font-black tracking-widest text-warn uppercase block mb-1.5">
                          {isIncoming ? "RÉPLICAS Y NEGOCIACIÓN DE PRECIO" : "NEGOCIAR CONDICIONES"}
                        </span>
                        <div className="space-y-1.5">
                          {isIncoming ? (
                            <>
                              <button
                                onClick={() => handleAction("contest", "wage_too_high")}
                                disabled={loading}
                                className="w-full rounded-xl border border-white/10 bg-surface/80 p-2.5 text-left text-[11px] font-medium text-slate-300 hover:border-warn/50 hover:bg-surface2 hover:text-white transition disabled:opacity-50"
                              >
                                «La oferta presentada está por debajo de nuestra tasación deportiva para {neg.player_name}. Deberán mejorar la cuota fija.»
                              </button>
                              <button
                                onClick={() => handleAction("contest", "longer_contract")}
                                disabled={loading}
                                className="w-full rounded-xl border border-white/10 bg-surface/80 p-2.5 text-left text-[11px] font-medium text-slate-300 hover:border-warn/50 hover:bg-surface2 hover:text-white transition disabled:opacity-50"
                              >
                                «Podríamos valorar la venta si incluimos una cláusula del 15% sobre la plusvalía de una futura venta del jugador.»
                              </button>
                              <button
                                onClick={() => handleAction("contest", "bonus_reduced")}
                                disabled={loading}
                                className="w-full rounded-xl border border-white/10 bg-surface/80 p-2.5 text-left text-[11px] font-medium text-slate-300 hover:border-warn/50 hover:bg-surface2 hover:text-white transition disabled:opacity-50"
                              >
                                «Es un futbolista fundamental en nuestro esquema. Solo saldrá si realizan un esfuerzo económico significativo.»
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => handleAction("contest", "wage_too_high")}
                                disabled={loading}
                                className="w-full rounded-xl border border-white/10 bg-surface/80 p-2.5 text-left text-[11px] font-medium text-slate-300 hover:border-warn/50 hover:bg-surface2 hover:text-white transition disabled:opacity-50"
                              >
                                «Las pretensiones de sueldo son muy elevadas para la estructura del club. ¿Hay margen para reducirlas?»
                              </button>
                              <button
                                onClick={() => handleAction("contest", "longer_contract")}
                                disabled={loading}
                                className="w-full rounded-xl border border-white/10 bg-surface/80 p-2.5 text-left text-[11px] font-medium text-slate-300 hover:border-warn/50 hover:bg-surface2 hover:text-white transition disabled:opacity-50"
                              >
                                «Podemos garantizar un contrato de mayor duración (4-5 años) si moderamos el sueldo base.»
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* CATEGORY: STALL & WALK AWAY */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <button
                          onClick={() => handleAction("stall")}
                          disabled={loading}
                          className="rounded-xl border border-white/10 bg-surface2/60 p-2.5 text-center text-xs font-bold text-muted hover:border-white/25 hover:text-white transition disabled:opacity-50"
                        >
                          ⏳ Postergar y consultar con la directiva
                        </button>
                        <button
                          onClick={() => handleAction("walkaway")}
                          disabled={loading}
                          className="rounded-xl border border-bad/30 bg-bad/10 p-2.5 text-center text-xs font-black text-bad hover:bg-bad/20 hover:border-bad/60 transition disabled:opacity-50"
                        >
                          ✕ Rechazar oferta y romper conversaciones
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* CUSTOM OFFER EDITING PANEL */
                    <div className="space-y-3.5 rounded-2xl border border-accent/30 bg-surface/90 p-4 animate-fade-in shadow-xl">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-accent uppercase tracking-wider">
                          {isIncoming ? "Contraoferta de Venta al Club Comprador" : "Ajustar Propuesta Formal"}
                        </span>
                        <button
                          onClick={() => setShowCustomOffer(false)}
                          className="text-xs text-faint hover:text-white font-bold"
                        >
                          ✕ Volver
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {/* TRANSFER FEE */}
                        <div>
                          <label className="text-[10px] text-faint font-bold block mb-1">
                            {isIncoming ? "Precio de venta exigido (€)" : "Cuota de traspaso (€)"}
                          </label>
                          <input
                            type="number"
                            step={250000}
                            value={customFee}
                            onChange={(e) => setCustomFee(Number(e.target.value))}
                            className="w-full rounded-xl border border-white/15 bg-surface2 px-3 py-2 font-black text-amber-300 text-sm focus:border-accent focus:outline-none"
                          />
                        </div>

                        {/* SELL ON CLAUSE */}
                        {isIncoming && (
                          <div>
                            <label className="text-[10px] text-faint font-bold block mb-1">
                              Cláusula de futura venta (%)
                            </label>
                            <select
                              value={customSellOn}
                              onChange={(e) => setCustomSellOn(Number(e.target.value))}
                              className="w-full rounded-xl border border-white/15 bg-surface2 px-3 py-2 text-text font-bold focus:border-accent focus:outline-none"
                            >
                              <option value={0}>Sin porcentaje (0%)</option>
                              <option value={10}>10% de plusvalía</option>
                              <option value={15}>15% de plusvalía</option>
                              <option value={20}>20% de plusvalía</option>
                              <option value={25}>25% de plusvalía</option>
                            </select>
                          </div>
                        )}

                        {/* WAGE (IF SIGNING / RENEWAL) */}
                        {!isIncoming && (
                          <div>
                            <label className="text-[10px] text-faint font-bold block mb-1">Sueldo semanal (€/sem)</label>
                            <input
                              type="number"
                              step={250}
                              value={customWage}
                              onChange={(e) => setCustomWage(Number(e.target.value))}
                              className="w-full rounded-xl border border-white/15 bg-surface2 px-3 py-2 font-bold text-text focus:border-accent"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end gap-2.5 pt-1">
                        <button
                          onClick={() => setShowCustomOffer(false)}
                          className="rounded-xl px-4 py-2 text-xs font-bold text-muted hover:text-white"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={handleSendCustomOffer}
                          disabled={loading}
                          className="rounded-xl bg-gradient-to-r from-accent to-emerald-500 px-5 py-2 text-xs font-black text-black hover:brightness-110 transition shadow-lg"
                        >
                          {isIncoming ? "Enviar Contraoferta de Traspaso" : "Enviar Propuesta"}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* CLOSED NOTICE */
                <div
                  className={`rounded-2xl p-4 text-center text-xs font-black flex items-center justify-between gap-4 ${
                    isAccepted
                      ? "bg-good/15 border border-good/40 text-good"
                      : "bg-bad/15 border border-bad/40 text-bad"
                  }`}
                >
                  <div className="text-left">
                    <span className="text-sm block">
                      {isAccepted ? "🎉 ¡Traspaso Formal Acordado!" : "✕ Negociación Rota / Rechazada"}
                    </span>
                    <span className="text-[11px] font-normal text-muted block mt-0.5">
                      {isAccepted
                        ? "Se ha encolado la orden de traspaso para que se refleje en el juego."
                        : "La oferta ha sido descartada y no se realizarán transferencias."}
                    </span>
                  </div>
                  <button
                    onClick={onClose}
                    className="rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-xs text-white font-bold transition shrink-0"
                  >
                    Cerrar Sala
                  </button>
                </div>
              )}
            </div>
          </main>

          {/* ── 3. RIGHT COLUMN: CLUB FINANCES & STRATEGIC BALANCE (300px) ── */}
          <aside className="hidden lg:flex w-[300px] shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-white/10 bg-[#070c16]/90 p-4 scrollbar-thin">
            {/* MANAGER & CLUB CARD */}
            <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-600 to-amber-950 border border-amber-500/30 text-lg font-black text-amber-100 shadow-md">
                  👔
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-faint block">
                    Tu Club (Mánager)
                  </span>
                  <h3 className="text-xs font-black text-white truncate">
                    {isIncoming ? "Club Vendedor" : "Club Comprador"}
                  </h3>
                </div>
              </div>
            </div>

            {/* FINANCIAL HEALTH & OPERATION SUMMARY */}
            <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 shadow-sm space-y-3 text-[11px]">
              <h4 className="text-[10px] font-black tracking-wider text-accent uppercase">
                {isIncoming ? "Balance de la Venta" : "Contexto Financiero"}
              </h4>

              {isIncoming ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/30 p-3">
                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400 block mb-0.5">
                      Ingreso Neto para tu Club
                    </span>
                    <div className="text-xl font-black text-emerald-300 font-num">
                      +{formatMoney(effectiveFee)}
                    </div>
                  </div>

                  <div className="flex justify-between border-t border-white/5 pt-2">
                    <span className="text-faint">Valor contable:</span>
                    <span className="font-bold text-slate-300 font-num">{formatMoney(neg.player_value)}</span>
                  </div>

                  {profitOverValuation > 0 && (
                    <div className="flex justify-between">
                      <span className="text-faint">Plusvalía estimada:</span>
                      <span className="font-bold text-emerald-400 font-num">+{formatMoney(profitOverValuation)}</span>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span className="text-faint">Puesto a cubrir:</span>
                    <span className="font-bold text-accent">{neg.player_data.position_name || "DFC"}</span>
                  </div>

                  <div className="rounded-xl bg-surface2/60 p-2.5 text-[10px] text-faint leading-relaxed border border-white/5 mt-2">
                    💡 Consejo: Los ingresos de esta venta se sumarán directamente al presupuesto disponible para reinvertir en el mercado o en la cantera.
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-faint">Presupuesto salarial:</span>
                    <span className="font-bold text-white font-num">{formatMoney(wageBudget)}/sem</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-faint">Sueldo pactado:</span>
                    <span className="font-bold text-cyan-400 font-num">{formatMoney(currentWeeklyWage)}/sem</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-faint">Impacto anual:</span>
                    <span className="font-semibold text-slate-300 font-num">{formatMoney(yearlyWageImpact)}/año</span>
                  </div>
                  <div className="flex justify-between border-t border-white/5 pt-2">
                    <span className="text-faint">Presupuesto fichajes:</span>
                    <span className="font-bold text-white font-num">{formatMoney(transferBudget)}</span>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
