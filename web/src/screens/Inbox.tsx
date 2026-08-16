import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  api,
  type DecideRes,
  type EventItem,
  type EventsRes,
  type Negotiation,
  startNegotiationSessionApi,
} from "../api/client";
import { CmdFeedback, PlayerFace, TeamCrest, formatMoney } from "../components/ui";
import { RemoteChatModal } from "../components/RemoteChatModal";
import { useLiveSync } from "../api/live";
import {
  IconBoard,
  IconGlobe,
  IconInbox,
  IconTransfer,
  IconUsers,
} from "../components/icons";

const KIND_LABEL: Record<EventItem["kind"], string> = {
  board: "JUNTA DIRECTIVA",
  offer: "OFERTA DE TRASPASO",
  market: "OPORTUNIDAD DE MERCADO",
  scout: "INFORME DE OJEADORES",
  dressing: "ASUNTO DE VESTUARIO",
  news: "NOTICIA DE PRENSA",
};

const KIND_COLOR: Record<EventItem["kind"], string> = {
  board: "bg-bad-soft text-bad border-bad/30",
  offer: "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40",
  market: "bg-good-soft text-good border-good/30",
  scout: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
  dressing: "bg-warn-soft text-warn border-warn/30",
  news: "bg-surface3 text-muted border-white/10",
};

function kindIcon(kind: EventItem["kind"], className = "size-4") {
  switch (kind) {
    case "board":
      return <IconBoard className={className} />;
    case "offer":
      return <IconTransfer className={className} />;
    case "market":
      return <IconTransfer className={className} />;
    case "scout":
      return <IconGlobe className={className} />;
    case "dressing":
      return <IconUsers className={className} />;
    case "news":
      return <IconInbox className={className} />;
  }
}

export default function Inbox() {
  const live = useLiveSync();
  const navigate = useNavigate();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterKind, setFilterKind] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [activeNegotiation, setActiveNegotiation] = useState<Negotiation | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [negotiationLoading, setNegotiationLoading] = useState(false);

  const [fb, setFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });
  const lastDumpTs = useRef<string | null>(null);

  const refresh = useCallback(() => {
    api<EventsRes>("/events")
      .then((res) => {
        setEvents(res.events);
        setLoading(false);
      })
      .catch((e) => {
        setLoading(false);
        setFb({ kind: "error", text: String(e) });
      });
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (live.lastDump?.timestamp && live.lastDump.timestamp !== lastDumpTs.current) {
      lastDumpTs.current = live.lastDump.timestamp;
      refresh();
    }
  }, [live.lastDump, refresh]);

  const openCount = useMemo(() => events.filter((e) => e.status === "open").length, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (filterKind !== "all" && e.kind !== filterKind) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          e.body.toLowerCase().includes(q) ||
          (e.context?.player && String(e.context.player).toLowerCase().includes(q)) ||
          (e.context?.buyer && String(e.context.buyer).toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [events, filterKind, searchQuery]);

  const selected = useMemo(() => {
    return (
      filteredEvents.find((e) => e.id === selectedId) ??
      filteredEvents.find((e) => e.status === "open") ??
      filteredEvents[0] ??
      null
    );
  }, [filteredEvents, selectedId]);

  const decide = async (item: EventItem, optionId: string) => {
    setFb({ kind: "busy", text: "Enviando decisión…" });
    try {
      const res = await api<DecideRes>(`/events/${item.id}/decide`, {
        method: "POST",
        body: JSON.stringify({ option_id: optionId }),
      });
      if (res.command) {
        setFb({
          kind: "ok",
          text: `Comando de traspaso encolado con éxito. Se reflejará en el juego.`,
        });
      } else {
        setFb({ kind: "ok", text: "Decisión registrada correctamente." });
      }
      refresh();
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const dismiss = async (item: EventItem) => {
    setFb({ kind: "busy", text: "Descartando…" });
    try {
      await api(`/events/${item.id}/dismiss`, { method: "POST", body: "{}" });
      setFb({ kind: "ok", text: "Mensaje descartado." });
      refresh();
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  // Abrir la negociación / conversación interactiva (Remote Chat)
  const handleOpenNegotiation = async (item: EventItem) => {
    if (item.status !== "open") {
      setFb({ kind: "error", text: "Esta oferta ya ha sido cerrada o resuelta y no puede ser renegociada." });
      return;
    }

    const ctx = item.context ?? {};
    const playerId = Number(ctx.playerid);
    if (!playerId) {
      setFb({ kind: "error", text: "No se identificó el ID del jugador para negociar." });
      return;
    }

    setNegotiationLoading(true);
    try {
      const isOffer = item.kind === "offer";
      const isMarket = item.kind === "market";

      const sessionKind = isOffer ? "incoming" : isMarket ? "signing" : "renewal";
      const buyerName = ctx.buyer ? String(ctx.buyer) : undefined;
      const buyerTeamId = ctx.buyer_teamid ? Number(ctx.buyer_teamid) : undefined;
      const offerFee = ctx.amount ? Number(ctx.amount) : ctx.value ? Number(ctx.value) : undefined;
      const playerName = ctx.player ? String(ctx.player) : undefined;
      const playerOverall = ctx.overall ? Number(ctx.overall) : undefined;
      const playerPosition = ctx.position ? Number(ctx.position) : undefined;
      const playerValue = ctx.value ? Number(ctx.value) : undefined;

      const res = await startNegotiationSessionApi(sessionKind, playerId, isOffer ? "squad" : "market", {
        buyerName,
        buyerTeamId,
        offerFee,
        playerName,
        playerOverall,
        playerPosition,
        playerValue,
      });

      if (res.negotiation) {
        setActiveNegotiation(res.negotiation);
        setIsChatOpen(true);
      }
    } catch (err) {
      console.error(err);
      setFb({ kind: "error", text: `No se pudo iniciar la conversación: ${String(err)}` });
    } finally {
      setNegotiationLoading(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-90px)] min-h-[580px] gap-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0f1d]/90 shadow-2xl backdrop-blur-xl">
      {/* ─────────────────────────────────────────────────────────────
          LEFT PANEL: MESSAGE INBOX LIST
          ───────────────────────────────────────────────────────────── */}
      <aside className="flex w-80 sm:w-96 shrink-0 flex-col border-r border-white/10 bg-[#070c18]/90">
        {/* Header & Unread Counter */}
        <div className="border-b border-white/10 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-pink-500/20 text-pink-400">
                <IconInbox className="size-4" />
              </span>
              <h2 className="text-xs font-black uppercase tracking-wider text-white">Centro de Mensajes</h2>
            </div>
            {openCount > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-pink-500/20 border border-pink-500/40 px-2.5 py-0.5 text-[10px] font-black text-pink-300 animate-pulse">
                <span className="size-1.5 rounded-full bg-pink-400" />
                {openCount} pendiente{openCount === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {/* Search Box */}
          <div className="relative">
            <svg
              className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              placeholder="Buscar mensaje, club o jugador..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-surface2/60 py-1.5 pl-8 pr-3 text-xs text-text placeholder-faint focus:border-accent focus:outline-none"
            />
          </div>

          {/* Filter Chips */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none text-[10px] font-bold">
            {[
              { id: "all", label: "Todos" },
              { id: "offer", label: "⚡ Ofertas" },
              { id: "board", label: "👔 Junta" },
              { id: "scout", label: "🔍 Ojeadores" },
              { id: "dressing", label: "🗣️ Vestuario" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterKind(f.id)}
                className={`rounded-lg px-2 py-1 whitespace-nowrap transition ${
                  filterKind === f.id
                    ? "bg-accent text-black font-black shadow-sm"
                    : "bg-surface2/40 text-faint hover:bg-surface2 hover:text-text"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Message Items List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {loading && (
            <div className="flex items-center justify-center p-8 text-xs text-faint animate-pulse">
              Cargando bandeja de entrada…
            </div>
          )}

          {!loading && filteredEvents.length === 0 && (
            <div className="p-8 text-center">
              <div className="text-3xl mb-2">📫</div>
              <div className="text-xs font-bold text-muted">Bandeja al día</div>
              <div className="text-[11px] text-faint mt-1">
                No hay comunicaciones pendientes que coincidan con el filtro.
              </div>
            </div>
          )}

          {filteredEvents.map((it) => {
            const isSelected = selected?.id === it.id;
            const isOpen = it.status === "open";
            const amountVal = it.context?.amount != null ? Number(it.context.amount) : null;
            const buyerVal = it.context?.buyer != null ? String(it.context.buyer) : null;

            return (
              <button
                key={it.id}
                onClick={() => setSelectedId(it.id)}
                className={`w-full p-3.5 text-left transition-all relative ${
                  isSelected
                    ? "bg-gradient-to-r from-accent/15 via-accent/5 to-transparent border-l-2 border-accent shadow-inner"
                    : "hover:bg-white/[0.04]"
                } ${isOpen ? "opacity-100" : "opacity-60"}`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-xl border text-sm shadow-sm ${
                      KIND_COLOR[it.kind]
                    }`}
                  >
                    {kindIcon(it.kind, "size-4.5")}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[9px] font-black uppercase tracking-wider text-pink-400 truncate">
                        {KIND_LABEL[it.kind]}
                      </span>
                      <span className="text-[10px] text-faint font-semibold shrink-0">
                        {it.game_date ?? ""}
                      </span>
                    </div>

                    <div className="mt-0.5 truncate text-xs font-bold text-text-strong flex items-center gap-1.5">
                      {isOpen && <span className="size-1.5 rounded-full bg-accent animate-ping shrink-0" />}
                      <span className="truncate">{it.title}</span>
                    </div>

                    <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{it.body}</p>

                    {/* Context Mini Badge */}
                    {amountVal != null && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-black text-good">
                        <span>💰 {formatMoney(amountVal)}</span>
                        {buyerVal && <span className="text-faint font-normal">• {buyerVal}</span>}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ─────────────────────────────────────────────────────────────
          RIGHT PANEL: RICH INTERACTIVE MESSAGE & NEGOTIATION HUB
          ───────────────────────────────────────────────────────────── */}
      <main className="flex flex-1 flex-col overflow-y-auto bg-[#090e1a]/80 p-5 sm:p-7">
        {selected ? (
          <div className="flex flex-1 flex-col animate-fade-in max-w-4xl mx-auto w-full">
            {/* Header Meta Status */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
              <div className="flex items-center gap-2.5">
                <span
                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider shadow-sm ${
                    KIND_COLOR[selected.kind]
                  }`}
                >
                  {KIND_LABEL[selected.kind]}
                </span>
                <span className="text-xs font-semibold text-faint">📅 {selected.game_date ?? ""}</span>
              </div>

              <div>
                {selected.status === "open" ? (
                  <span className="rounded-full bg-pink-500/20 border border-pink-500/40 px-3 py-1 text-xs font-bold text-pink-300">
                    ● Acción Requerida
                  </span>
                ) : (
                  <span className="rounded-full bg-surface2 border border-white/10 px-3 py-1 text-xs font-semibold text-faint">
                    {selected.status === "resolved" ? "✓ Resuelto" : "✕ Descartado"}
                  </span>
                )}
              </div>
            </div>

            {/* Title */}
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight mb-4">
              {selected.title}
            </h1>

            {/* ── SPECIALIZED CARD: INCOMING TRANSFER / LOAN OFFER ──── */}
            {selected.kind === "offer" && (
              <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-950/20 via-surface2/60 to-surface/90 p-5 mb-5 shadow-xl">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {/* Left: Buyer Club & Amount */}
                  <div className="md:col-span-6 flex flex-col justify-between space-y-4 border-b md:border-b-0 md:border-r border-white/10 pb-4 md:pb-0 md:pr-4">
                    <div className="flex items-center gap-3">
                      <TeamCrest
                        teamid={Number(selected.context?.buyer_teamid ?? 18)}
                        size="md"
                        fallback="🛡️"
                      />
                      <div>
                        <span className="text-[10px] font-black tracking-widest text-fuchsia-400 uppercase block">
                          Club Comprador Interesado
                        </span>
                        <h3 className="text-base font-black text-white">
                          {String(selected.context?.buyer || "Club Interesado")}
                        </h3>
                        <span className="text-[11px] text-muted font-medium">
                          {selected.context?.loan ? "Solicitud de Cesión Anual" : "Oferta Formal de Traspaso Definitivo"}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-fuchsia-500/20 bg-fuchsia-950/30 p-3.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-fuchsia-300 block mb-1">
                        Cifra Ofertada en Firme
                      </span>
                      <div className="text-2xl sm:text-3xl font-black text-amber-300 font-num">
                        {selected.context?.amount != null
                          ? formatMoney(Number(selected.context.amount))
                          : selected.context?.loan
                            ? "Cesión Temporal"
                            : "A convenir"}
                      </div>
                      {selected.context?.value != null && (
                        <div className="mt-1 text-[11px] text-faint flex items-center gap-1.5">
                          <span>Valor de mercado estimado:</span>
                          <span className="font-bold text-slate-300">
                            {formatMoney(Number(selected.context.value))}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Target Player Info Card */}
                  <div className="md:col-span-6 flex items-center gap-4">
                    <div className="relative shrink-0">
                      <PlayerFace
                        playerid={Number(selected.context?.playerid ?? 0)}
                        size="lg"
                        fallback={String(selected.context?.player ?? "J").charAt(0)}
                      />
                      <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-black text-black ring-2 ring-[#0a0f1d]">
                        {selected.context?.overall != null ? `${Number(selected.context.overall)}` : "★"}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <span className="text-[10px] font-black tracking-wider text-accent uppercase">
                        Jugador Ofertado
                      </span>
                      <h4 className="text-base font-black text-white truncate">
                        {String(selected.context?.player || "Jugador del Plantel")}
                      </h4>

                      <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                        <div className="rounded-lg bg-surface3/60 px-2 py-1">
                          <span className="text-[9px] text-faint block">Media</span>
                          <span className="font-bold text-text">
                            {selected.context?.overall != null ? `${Number(selected.context.overall)} OVR` : "—"}
                          </span>
                        </div>
                        <div className="rounded-lg bg-surface3/60 px-2 py-1">
                          <span className="text-[9px] text-faint block">Edad</span>
                          <span className="font-bold text-text">
                            {selected.context?.age != null ? `${Number(selected.context.age)} años` : "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary Button to Negotiate with Agent / Director */}
                {selected.status === "open" && (
                  <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-muted">
                      💡 Puedes negociar el precio de venta y las cláusulas directamente con el director deportivo del club comprador.
                    </div>

                    <button
                      onClick={() => void handleOpenNegotiation(selected)}
                      disabled={negotiationLoading}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8a2be2] via-[#d946ef] to-[#ec4899] px-4 py-2 text-xs font-black text-white shadow-lg shadow-fuchsia-600/30 hover:scale-105 active:scale-95 transition"
                    >
                      <span>💬 Hablar con el Representante del Club</span>
                      <span className="text-sm font-black">❯</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* General Letter / Body text */}
            <div className="rounded-2xl border border-white/5 bg-surface2/40 p-5 mb-6 text-sm leading-relaxed text-slate-300 shadow-sm">
              <p className="whitespace-pre-wrap">{selected.body}</p>
            </div>

            {/* ── ACTION BUTTONS ──────────────────────────────────── */}
            {selected.status === "open" && (
              <div className="mt-auto pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                {selected.options.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => void decide(selected, opt.id)}
                    className="rounded-xl bg-accent px-4 py-2.5 text-xs font-black text-black shadow-md transition hover:brightness-110 active:scale-95"
                  >
                    {opt.label}
                  </button>
                ))}

                {selected.kind === "offer" && (
                  <button
                    onClick={() => void handleOpenNegotiation(selected)}
                    disabled={negotiationLoading}
                    className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 px-4 py-2.5 text-xs font-black text-fuchsia-300 hover:bg-fuchsia-500/20 active:scale-95 transition"
                  >
                    💬 Negociar en Directo
                  </button>
                )}

                {selected.kind === "scout" && (
                  <button
                    onClick={() => navigate("/academy")}
                    className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-black text-cyan-300 hover:bg-cyan-500/20 active:scale-95 transition"
                  >
                    🔍 Ver en Red de Ojeadores
                  </button>
                )}

                {selected.kind === "market" && Boolean(selected.context?.playerid) && (
                  <button
                    onClick={() => void handleOpenNegotiation(selected)}
                    className="rounded-xl border border-good/40 bg-good/10 px-4 py-2.5 text-xs font-black text-good hover:bg-good/20 active:scale-95 transition"
                  >
                    💼 Iniciar Negociación de Fichaje
                  </button>
                )}

                <button
                  onClick={() => void dismiss(selected)}
                  className="rounded-xl border border-white/10 bg-surface2 px-4 py-2.5 text-xs font-bold text-faint hover:border-white/20 hover:text-white transition active:scale-95 ml-auto"
                >
                  DESCARTAR
                </button>
              </div>
            )}

            {selected.status !== "open" && selected.decided && (
              <div className="mt-auto pt-4 border-t border-white/10 flex items-center gap-2 text-xs text-muted">
                <span className="text-faint font-semibold">Resolución formal:</span>
                <span className="font-bold text-accent">{String(selected.decided.label ?? "Resuelto")}</span>
              </div>
            )}

            <CmdFeedback kind={fb.kind} text={fb.text} className="mt-4" />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-faint p-8">
            <div className="text-4xl mb-3">✉️</div>
            <div className="text-sm font-bold text-muted">Selecciona una comunicación</div>
            <div className="text-xs text-faint mt-1">
              Aquí verás los detalles y podrás responder ofertas o negociar con los representantes.
            </div>
          </div>
        )}
      </main>

      {/* ─────────────────────────────────────────────────────────────
          REMOTE NEGOTIATION CHAT MODAL (Agent & Buyer Dialogues)
          ───────────────────────────────────────────────────────────── */}
      <RemoteChatModal
        isOpen={isChatOpen}
        negotiation={activeNegotiation}
        onClose={() => {
          setIsChatOpen(false);
          setActiveNegotiation(null);
          refresh();
        }}
        onNegotiationUpdate={(updated) => {
          setActiveNegotiation(updated);
          if (updated.status === "accepted") {
            setFb({ kind: "ok", text: "¡Traspaso acordado formalmente! Se reflejará en el juego." });
            refresh();
          } else if (updated.status === "walked" || updated.status === "cancelled") {
            setFb({ kind: "ok", text: "Oferta rechazada y cerrada en la bandeja de entrada." });
            refresh();
          }
        }}
      />
    </div>
  );
}
