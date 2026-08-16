import { type FC } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSimulation } from "../context/SimulationContext";
import { useLiveSync } from "../api/live";
import {
  IconCalendar,
  IconFormation,
  IconGlobe,
  IconHome,
  IconInbox,
  IconMenu,
  IconShield,
  IconSync,
  IconTable,
  IconTraining,
  IconTransfer,
  IconUsers,
  IconYouth,
} from "./icons";

const BOOKMARKS = [
  { to: "/home", label: "Inicio", icon: IconHome },
  { to: "/club", label: "Club", icon: IconShield },
  { to: "/squad", label: "Plantel", icon: IconUsers },
  { to: "/formacion", label: "Tácticas", icon: IconFormation },
  { to: "/training", label: "Entrenamiento", icon: IconTraining },
  { to: "/calendar", label: "Calendario", icon: IconCalendar },
  { to: "/market", label: "Fichajes", icon: IconTransfer },
  { to: "/standings", label: "Posiciones", icon: IconTable },
  { to: "/academy", label: "Ojeadores", icon: IconGlobe },
  { to: "/youth", label: "Cantera", icon: IconYouth },
];

export const TopBar: FC = () => {
  const live = useLiveSync();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isSimulating,
    formattedDate,
    nextMatchInfo,
    unreadEventsCount,
    activeAlert,
    startSimulation,
    pauseSimulation,
    dismissAlert,
  } = useSimulation();

  const title = (() => {
    if (location.pathname.startsWith("/player/")) return "JUGADOR";
    if (location.pathname.startsWith("/new")) return "NUEVA CARRERA";
    if (location.pathname === "/home") return "CENTRO DE MANDO";
    if (location.pathname === "/club") return "VISIÓN DEL CLUB";
    if (location.pathname === "/squad") return "PLANTEL OFICIAL";
    if (location.pathname === "/formacion") return "PIZARRA TÁCTICA";
    if (location.pathname === "/training") return "ENTRENAMIENTO";
    if (location.pathname === "/calendar") return "CALENDARIO & PARTIDOS";
    if (location.pathname === "/market") return "MERCADO DE FICHAJES";
    if (location.pathname === "/standings") return "TABLA DE POSICIONES";
    if (location.pathname === "/academy" || location.pathname === "/scouting") return "RED DE RECLUTAMIENTO";
    if (location.pathname === "/youth") return "ACADEMIA JUVENIL";
    if (location.pathname === "/inbox") return "CENTRO DE MENSAJES";
    if (location.pathname === "/commands") return "ESTADO DEL BRIDGE";
    return "EL MISTER";
  })();

  const isMatchDay = nextMatchInfo?.daysLeft === 0;

  return (
    <>
      {/* ─────────────────────────────────────────────────────────────
          GLOBAL TOPBAR HEADER (Football Manager Aesthetic)
          ───────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0f1d]/95 backdrop-blur-2xl shadow-xl">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          {/* Left: Menu Back + Title + Quick Bookmarks */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate("/")}
              title="Volver al Menú Principal"
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-surface2/80 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-muted transition hover:border-accent/40 hover:bg-surface2 hover:text-accent shadow-sm shrink-0"
            >
              <IconMenu className="size-3.5" />
              <span className="hidden md:inline">Menú</span>
            </button>

            <div className="h-5 w-[1px] bg-white/10 hidden sm:block shrink-0" />

            <h1 className="text-xs sm:text-sm font-black uppercase tracking-wider text-text-strong truncate">
              {title}
            </h1>

            {/* Quick Navigation Bookmarks (FM-style icon bar) */}
            <div className="hidden lg:flex items-center gap-1 ml-2 border-l border-white/10 pl-3">
              {BOOKMARKS.map((b) => {
                const isActive = location.pathname === b.to;
                return (
                  <button
                    key={b.to}
                    onClick={() => navigate(b.to)}
                    title={b.label}
                    className={`flex size-7 items-center justify-center rounded-lg transition ${
                      isActive
                        ? "bg-accent/20 text-accent ring-1 ring-accent/40 shadow-sm"
                        : "text-faint hover:bg-surface2 hover:text-text"
                    }`}
                  >
                    <b.icon className="size-4" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Date Badge + Continue Button + Inbox Counter + Live Sync */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Live Connection Dot */}
            <div
              className="hidden xl:flex items-center gap-1.5 rounded-lg border border-white/5 bg-surface2/60 px-2 py-1 text-[11px] font-semibold text-muted"
              title={live.lastDump ? `Último sync ${live.lastDump.timestamp}` : "Esperando sync…"}
            >
              <IconSync className="size-3" />
              {live.connected ? (
                <span className="flex items-center gap-1 text-good">
                  <span className="live-dot size-1.5 rounded-full bg-good" />
                  LIVE
                </span>
              ) : (
                <span className="flex items-center gap-1 text-faint">
                  <span className="size-1.5 rounded-full bg-faint" />
                  OFFLINE
                </span>
              )}
            </div>

            {/* Inbox Quick Button with Badge */}
            <button
              onClick={() => navigate("/inbox")}
              title="Centro de Mensajes e Inbox"
              className={`relative flex size-9 items-center justify-center rounded-xl border transition shadow-sm ${
                location.pathname === "/inbox"
                  ? "border-accent bg-accent/20 text-accent ring-1 ring-accent/40"
                  : "border-white/10 bg-surface2/80 text-muted hover:border-white/20 hover:text-text"
              }`}
            >
              <IconInbox className="size-4.5" />
              {unreadEventsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-1 text-[9px] font-black text-white shadow-md ring-2 ring-[#0a0f1d] animate-pulse">
                  {unreadEventsCount}
                </span>
              )}
            </button>

            {/* Current Game Date Badge (FM Style) */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-surface2/90 px-3 py-1 text-center shadow-md select-none">
              <span className="text-xs font-black tracking-tight text-white flex items-center gap-1">
                <span>📅</span> {formattedDate.dateStr}
              </span>
              <div className="flex items-center gap-1.5 text-[10px] text-faint font-semibold">
                <span className="text-accent">{formattedDate.dayOfWeek}</span>
                {nextMatchInfo && (
                  <>
                    <span>•</span>
                    <span
                      className={`truncate max-w-[120px] font-bold ${
                        isMatchDay ? "text-rose-400 font-black animate-pulse" : "text-slate-300"
                      }`}
                      title={`Próximo partido vs ${nextMatchInfo.rival} (${nextMatchInfo.daysLeft === 0 ? "¡Hoy!" : nextMatchInfo.daysLeft === 1 ? "Mañana" : `en ${nextMatchInfo.daysLeft} días`})`}
                    >
                      {isMatchDay
                        ? "¡Partido Hoy!"
                        : `vs ${nextMatchInfo.rival.split(" ")[0]} (${nextMatchInfo.daysLeft}d)`}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* CONTINUE BUTTON (Iconic FM-Style Vibrant Magenta/Purple Gradient) */}
            <button
              onClick={() => {
                if (isSimulating) {
                  pauseSimulation();
                } else {
                  startSimulation("continuous");
                }
              }}
              disabled={false}
              title={
                isSimulating
                  ? "Pausar simulación del calendario"
                  : isMatchDay
                    ? "¡Día de partido! Continuar para preparar la alineación"
                    : "Avanzar días en el calendario día a día (se detiene automáticamente ante ofertas, eventos o partidos)"
              }
              className={`group relative flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xl transition-all duration-300 active:scale-95 ${
                isSimulating
                  ? "bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 shadow-orange-500/30 ring-2 ring-orange-400/50 animate-pulse"
                  : isMatchDay
                    ? "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 shadow-emerald-500/30 hover:shadow-emerald-500/50 ring-1 ring-white/30 hover:scale-105"
                    : "bg-gradient-to-r from-[#8a2be2] via-[#d946ef] to-[#ec4899] shadow-[0_0_25px_rgba(217,70,239,0.4)] hover:shadow-[0_0_35px_rgba(217,70,239,0.65)] hover:scale-105 ring-1 ring-white/30"
              }`}
            >
              {isSimulating ? (
                <>
                  <span className="size-2 rounded-full bg-white animate-ping" />
                  <span>Simulando...</span>
                  <span className="text-[10px] text-white/80 font-bold lowercase">(pausar)</span>
                </>
              ) : isMatchDay ? (
                <>
                  <span>⚽ Al Partido</span>
                  <span className="text-sm font-black transition-transform group-hover:translate-x-1">
                    ❯
                  </span>
                </>
              ) : (
                <>
                  <span>Continuar</span>
                  <span className="text-sm font-black transition-transform group-hover:translate-x-1">
                    ❯
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ─────────────────────────────────────────────────────────────
          FLOATING INTERRUPTION ALERT BANNER (When event halts simulation)
          ───────────────────────────────────────────────────────────── */}
      {activeAlert && (
        <div className="fixed top-14 left-1/2 z-50 -translate-x-1/2 w-full max-w-xl px-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-pink-500/40 bg-[#0f172a]/95 p-3.5 shadow-2xl backdrop-blur-xl ring-2 ring-pink-500/20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 text-lg shadow-lg shrink-0">
                {activeAlert.reason === "offer"
                  ? "⚡"
                  : activeAlert.reason === "scout"
                    ? "🔍"
                    : activeAlert.reason === "board"
                      ? "👔"
                      : activeAlert.reason === "dressing"
                        ? "🗣️"
                        : activeAlert.reason === "youth"
                          ? "🌱"
                          : "⚽"}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-black uppercase tracking-wider text-pink-300 truncate">
                  {activeAlert.title}
                </h4>
                <p className="text-[11px] text-slate-200 line-clamp-1">
                  {activeAlert.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  navigate(activeAlert.route);
                  dismissAlert();
                }}
                className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-3 py-1.5 text-xs font-black text-white shadow-md hover:brightness-110 active:scale-95 transition"
              >
                Ver Situación
              </button>
              <button
                onClick={dismissAlert}
                className="size-7 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition flex items-center justify-center text-xs"
                title="Descartar aviso"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
