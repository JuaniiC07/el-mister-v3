import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type MenuRes, type CareerItem } from "../api/client";
import { useLiveSync } from "../api/live";
import { useFreshSync } from "../hooks/useFreshSync";
import { Bar, Badge, TeamCrest } from "../components/ui";
import {
  IconSync,
  IconBoard,
  IconChevron,
  IconPlay,
  IconFolder,
  IconQuestion,
  IconClose,
  IconPulse,
} from "../components/icons";

interface StatusRes {
  bridgeDir: string | null;
  leScriptsDir: string | null;
  activeSave: string | null;
  files: string[];
}

export default function Menu() {
  const navigate = useNavigate();
  const live = useLiveSync();
  const sync = useFreshSync();
  const [menu, setMenu] = useState<MenuRes>({ careers: [], activeSave: null });
  const [status, setStatus] = useState<StatusRes>({
    bridgeDir: null,
    leScriptsDir: null,
    activeSave: null,
    files: [],
  });
  const [busy, setBusy] = useState(false);

  // Modals state
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [showNewCareerModal, setShowNewCareerModal] = useState(false);
  const [showDoctorModal, setShowDoctorModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const load = () => {
    api<MenuRes>("/menu").then(setMenu).catch(console.error);
    api<StatusRes>("/status").then(setStatus).catch(console.error);
  };

  useEffect(() => {
    load();
  }, [live.lastDump?.timestamp]);

  async function startNewCareer(uid: string): Promise<void> {
    setBusy(true);
    try {
      await api<{ ok: boolean }>(`/careers/${encodeURIComponent(uid)}/start`, { method: "POST" });
      navigate(`/new/${encodeURIComponent(uid)}`);
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  async function loadCareer(c: CareerItem): Promise<void> {
    setBusy(true);
    try {
      if (!c.onboarding_done) {
        await api<{ ok: boolean }>(`/careers/${encodeURIComponent(c.save_uid)}/start`, { method: "POST" });
        navigate(`/new/${encodeURIComponent(c.save_uid)}`);
        return;
      }
      await api<{ ok: boolean }>(`/careers/${encodeURIComponent(c.save_uid)}/activate`, { method: "POST" });
      navigate("/home");
    } catch (err) {
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  const connected = live.connected;
  const anyCareer = menu.careers.length > 0;
  const activeCareer = menu.careers.find((c) => c.active) ?? (menu.careers.length > 0 ? menu.careers[0] : null);

  return (
    <div className="relative min-h-screen w-full select-none overflow-x-hidden bg-[#060a14] text-text">
      {/* Background with Cinematic Stadium & Atmosphere (Right side completely clear) */}
      <div
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-95 transition-opacity duration-1000"
        style={{ backgroundImage: "url('/menu_bg_cinematic.jpg')" }}
      />
      {/* Smooth gradient on left only to ensure high contrast for UI cards */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-r from-[#060a14] via-[#060a14]/65 to-transparent w-full max-w-[720px]" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-t from-[#060a14]/80 via-transparent to-[#060a14]/70" />

      {/* Main Content Container */}
      <div className="relative z-10 flex min-h-screen flex-col justify-between p-6 sm:p-8 lg:p-10">
        {/* Top Header Bar (FM26 Style) */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4">
          {/* Logo & Brand Lockup */}
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="El Mister"
              className="h-11 w-auto object-contain drop-shadow-[0_4px_16px_rgba(0,229,255,0.25)]"
            />
            <div className="flex flex-col justify-center">
              <div className="flex items-center gap-2">
                <span className="font-num text-xl font-black tracking-wider text-white">
                  EL MISTER
                </span>
                <span className="rounded bg-accent/15 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-accent border border-accent/30">
                  FC26
                </span>
              </div>
              <span className="text-[10px] font-medium tracking-wide text-faint">
                Career Mode Companion
              </span>
            </div>
          </div>

          {/* Top Actions & Bridge Live Status */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Bridge Status Indicator */}
            <div
              className="flex items-center gap-2 rounded-full border border-white/10 bg-surface/70 px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md"
              title={live.lastDump ? `Último dump: ${live.lastDump.timestamp}` : "Esperando conexión…"}
            >
              {connected ? (
                <span className="flex items-center gap-1.5 text-good">
                  <span className="live-dot size-2 rounded-full bg-good" />
                  BRIDGE CONECTADO
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-faint">
                  <span className="size-2 rounded-full bg-faint" />
                  BRIDGE SIN CONEXIÓN
                </span>
              )}
            </div>

            {/* Fresh Sync Button */}
            <button
              onClick={() => void sync.run()}
              disabled={sync.fb.kind === "busy"}
              className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-accent transition hover:border-accent hover:bg-accent/20 disabled:opacity-50"
              title="Forzar actualización de datos desde FC26"
            >
              <IconSync className={`size-3.5 ${sync.fb.kind === "busy" ? "animate-spin" : ""}`} />
              <span>{sync.fb.kind === "busy" ? "Sincronizando…" : "Fresh Sync"}</span>
            </button>

            {/* Bridge Doctor Button */}
            <button
              onClick={() => setShowDoctorModal(true)}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-muted transition hover:border-white/20 hover:bg-surface hover:text-text-strong backdrop-blur-md"
            >
              <IconPulse className="size-3.5 text-accent" />
              <span>Bridge Doctor</span>
            </button>

            {/* Quick Guide Button */}
            <button
              onClick={() => setShowGuideModal(true)}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-muted transition hover:border-white/20 hover:bg-surface hover:text-text-strong backdrop-blur-md"
            >
              <IconQuestion className="size-3.5 text-accent" />
              <span>Primeros Pasos</span>
            </button>
          </div>
        </header>

        {/* Sync Toast Feedback */}
        {sync.fb.kind !== "idle" && (
          <div className="animate-fade-up my-2 flex justify-start">
            <div
              className={`rounded-lg border px-4 py-2 text-xs font-medium shadow-lg backdrop-blur-md ${
                sync.fb.kind === "ok"
                  ? "border-good/30 bg-good-soft/90 text-good"
                  : sync.fb.kind === "error"
                    ? "border-bad/30 bg-bad-soft/90 text-bad"
                    : "border-accent/30 bg-accent-soft/90 text-accent"
              }`}
            >
              {sync.fb.text}
            </div>
          </div>
        )}

        {/* Main Area: Compact Left Column & Clear Panoramic Right Area */}
        <main className="my-auto py-6 flex flex-col justify-center">
          {/* Left Column: Game Options & Hero Card */}
          <div className="w-full max-w-[460px] flex flex-col gap-4">
            {/* LOAD MOST RECENT CAREER HERO CARD */}
            {activeCareer ? (
              <div
                onClick={() => void loadCareer(activeCareer)}
                role="button"
                tabIndex={0}
                className="group relative cursor-pointer overflow-hidden rounded-2xl border border-accent/30 bg-surface/90 p-5 shadow-2xl backdrop-blur-xl transition-all duration-300 hover:border-accent hover:shadow-[0_0_30px_rgba(0,229,255,0.25)] hover:-translate-y-0.5"
              >
                {/* Subtle Ambient Glow */}
                <div className="pointer-events-none absolute -right-12 -top-12 size-40 rounded-full bg-accent/15 blur-3xl group-hover:bg-accent/25 transition-all" />

                {/* Header Tag */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-accent">
                    Continuar partida reciente
                  </span>
                  <div className="flex items-center gap-1.5">
                    {activeCareer.active && (
                      <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-accent ring-1 ring-accent/40">
                        ACTIVA
                      </span>
                    )}
                    {!activeCareer.onboarding_done && (
                      <span className="rounded-full bg-warn/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-warn ring-1 ring-warn/40">
                        ONBOARDING
                      </span>
                    )}
                  </div>
                </div>

                {/* Club Identity with Real Crest */}
                <div className="mt-3.5 flex items-center gap-3.5">
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-surface2/80 p-1 ring-1 ring-white/10 shadow-lg group-hover:scale-105 transition-transform">
                    <TeamCrest
                      teamid={activeCareer.teamid}
                      size="xl"
                      className="size-full"
                      fallback={
                        <span className="flex size-full items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-xl font-black text-on-accent">
                          {(activeCareer.club_name ?? activeCareer.save_uid).charAt(0).toUpperCase()}
                        </span>
                      }
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-2xl font-black uppercase tracking-tight text-text-strong">
                      {activeCareer.club_name ?? activeCareer.save_uid}
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-muted">
                      {[activeCareer.league, activeCareer.season ? `Temporada ${activeCareer.season}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                {/* Meta details grid */}
                <div className="mt-4 grid grid-cols-2 gap-2 border-y border-white/5 py-2.5 text-xs">
                  <div>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
                      Fecha en juego
                    </span>
                    <p className="mt-0.5 font-num font-semibold text-text-strong">
                      {activeCareer.game_date || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
                      Último guardado
                    </span>
                    <p className="mt-0.5 font-num font-semibold text-text-strong">
                      {activeCareer.last_ingested
                        ? new Date(activeCareer.last_ingested).toLocaleDateString("es-ES", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </p>
                  </div>
                </div>

                {/* Confidence & Morale gauges */}
                <div className="mt-3.5 grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-faint">
                      <span className="font-bold uppercase tracking-wider">Confianza</span>
                      <span className="font-num font-bold text-muted">{activeCareer.board_confidence ?? "—"}%</span>
                    </div>
                    <Bar value={activeCareer.board_confidence ?? 0} />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-faint">
                      <span className="font-bold uppercase tracking-wider">Moral</span>
                      <span className="font-num font-bold text-muted">{activeCareer.team_morale ?? 0}%</span>
                    </div>
                    <Bar value={activeCareer.team_morale ?? 0} />
                  </div>
                </div>

                {/* Big Action Button */}
                <button
                  disabled={busy}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-accent-strong py-3 text-xs font-black uppercase tracking-wider text-on-accent shadow-lg shadow-accent/20 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                >
                  <IconPlay className="size-3.5 fill-current" />
                  <span>{activeCareer.onboarding_done ? "Continuar Partida" : "Retomar Onboarding"}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/10 bg-surface/70 p-6 text-center backdrop-blur-md">
                <div className="mx-auto mb-2.5 flex size-12 items-center justify-center rounded-xl bg-surface2 text-faint">
                  <IconFolder className="size-5 text-accent" />
                </div>
                <h3 className="text-base font-bold text-text-strong">No hay partidas detectadas</h3>
                <p className="mx-auto mt-1.5 max-w-xs text-xs text-muted">
                  Abre tu Modo Carrera en FC26 con el bridge instalado para sincronizar automáticamente.
                </p>
                <button
                  onClick={() => setShowGuideModal(true)}
                  className="mt-3.5 inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                >
                  <IconQuestion className="size-3.5" />
                  Ver Guía de Instalación
                </button>
              </div>
            )}

            {/* SECONDARY ACTION CARDS ROW */}
            <div className="grid gap-3 grid-cols-2">
              {/* Load Game Card */}
              <button
                onClick={() => setShowLoadModal(true)}
                className="group flex flex-col items-start justify-between rounded-xl border border-white/10 bg-surface/80 p-3.5 text-left backdrop-blur-md transition-all duration-200 hover:border-accent/50 hover:bg-surface2 hover:-translate-y-0.5"
              >
                <div>
                  <div className="mb-2 flex size-8 items-center justify-center rounded-lg bg-surface2 text-accent group-hover:bg-accent group-hover:text-on-accent transition-colors">
                    <IconFolder className="size-4" />
                  </div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-text-strong group-hover:text-accent transition-colors">
                    Cargar Partida
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted line-clamp-2">
                    Reanuda cualquiera de tus carreras guardadas.
                  </p>
                </div>
                <div className="mt-2.5 flex items-center gap-1 text-[10px] font-bold text-accent">
                  <span>{menu.careers.length} partidas</span>
                  <IconChevron className="size-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>

              {/* Start New Career Card */}
              <button
                onClick={() => setShowNewCareerModal(true)}
                className="group flex flex-col items-start justify-between rounded-xl border border-white/10 bg-surface/80 p-3.5 text-left backdrop-blur-md transition-all duration-200 hover:border-accent/50 hover:bg-surface2 hover:-translate-y-0.5"
              >
                <div>
                  <div className="mb-2 flex size-8 items-center justify-center rounded-lg bg-surface2 text-accent group-hover:bg-accent group-hover:text-on-accent transition-colors">
                    <IconBoard className="size-4" />
                  </div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-text-strong group-hover:text-accent transition-colors">
                    Nueva Carrera
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted line-clamp-2">
                    Inicia el onboarding con la junta y rueda de prensa.
                  </p>
                </div>
                <div className="mt-2.5 flex items-center gap-1 text-[10px] font-bold text-accent">
                  <span>Comenzar</span>
                  <IconChevron className="size-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            </div>
          </div>
        </main>

        {/* Bottom Footer Info */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-3 text-[11px] text-faint">
          <div>
            EL MISTER v3.0 · FC26 Companion
          </div>
          <div className="flex items-center gap-4">
            <span>Partidas: <strong className="text-muted">{menu.careers.length}</strong></span>
            <span>·</span>
            <span>Tablas dump: <strong className="text-muted">{status.files.length}</strong></span>
          </div>
        </footer>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          MODAL: CARGAR PARTIDA (LOAD GAME)
          ───────────────────────────────────────────────────────────── */}
      {showLoadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="animate-scale-in flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-white/10 bg-surface shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <IconFolder className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold uppercase tracking-wide text-text-strong">
                    Cargar Carrera Guardada
                  </h3>
                  <p className="text-xs text-muted">
                    Elige qué partida de FC26 deseas reanudar
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowLoadModal(false)}
                className="rounded-lg p-1.5 text-faint transition hover:bg-white/5 hover:text-text-strong"
              >
                <IconClose className="size-5" />
              </button>
            </div>

            {/* Modal List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {anyCareer ? (
                menu.careers.map((c) => (
                  <div
                    key={c.save_uid}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border p-4 transition ${
                      c.active
                        ? "border-accent/40 bg-accent-soft/20 shadow-md"
                        : "border-white/5 bg-surface2/60 hover:border-white/15 hover:bg-surface2"
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface2/80 p-1 ring-1 ring-white/10">
                        <TeamCrest
                          teamid={c.teamid}
                          size="lg"
                          className="size-full"
                          fallback={
                            <span className="flex size-full items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-base font-bold text-on-accent">
                              {(c.club_name ?? c.save_uid).charAt(0).toUpperCase()}
                            </span>
                          }
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-base font-bold text-text-strong">
                            {c.club_name ?? c.save_uid}
                          </span>
                          {c.active && <Badge tone="accent">ACTIVA</Badge>}
                          {!c.onboarding_done && <Badge tone="warn">ONBOARDING</Badge>}
                        </div>
                        <p className="text-xs text-muted">
                          {[c.league, c.season ? `Temporada ${c.season}` : null, c.game_date]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <div className="mt-2 flex gap-4 text-[10px] text-faint">
                          <span>Confianza: <strong className="text-muted">{c.board_confidence ?? "—"}%</strong></span>
                          <span>Moral: <strong className="text-muted">{c.team_morale ?? "—"}%</strong></span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setShowLoadModal(false);
                        void loadCareer(c);
                      }}
                      disabled={busy}
                      className="shrink-0 rounded-lg bg-accent px-4 py-2 text-xs font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110 disabled:opacity-50"
                    >
                      {c.onboarding_done ? "Cargar Carrera" : "Comenzar Onboarding"}
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-sm text-muted">
                  No hay carreras guardadas. Sincroniza un dump desde FC26.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-white/5 p-4 bg-surface2/30">
              <button
                onClick={() => setShowLoadModal(false)}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-muted hover:text-text-strong"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: NUEVA CARRERA (START NEW CAREER)
          ───────────────────────────────────────────────────────────── */}
      {showNewCareerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="animate-scale-in flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-white/10 bg-surface shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <IconBoard className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold uppercase tracking-wide text-text-strong">
                    Comenzar Nueva Carrera
                  </h3>
                  <p className="text-xs text-muted">
                    Elige un save exportado para pasar por la junta directiva y rueda de prensa inicial
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowNewCareerModal(false)}
                className="rounded-lg p-1.5 text-faint transition hover:bg-white/5 hover:text-text-strong"
              >
                <IconClose className="size-5" />
              </button>
            </div>

            {/* Modal List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {anyCareer ? (
                menu.careers.map((c) => (
                  <button
                    key={c.save_uid}
                    onClick={() => {
                      setShowNewCareerModal(false);
                      void startNewCareer(c.save_uid);
                    }}
                    disabled={busy}
                    className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-surface2/60 p-3.5 text-left transition hover:border-accent/40 hover:bg-surface2 disabled:opacity-50"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 items-center justify-center rounded-lg bg-surface2/80 p-1 ring-1 ring-white/10">
                        <TeamCrest
                          teamid={c.teamid}
                          size="md"
                          className="size-full"
                          fallback={
                            <span className="flex size-full items-center justify-center rounded-lg bg-accent-soft text-xs font-bold text-accent">
                              {(c.club_name ?? c.save_uid).charAt(0).toUpperCase()}
                            </span>
                          }
                        />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-text-strong">
                          {c.club_name ?? c.save_uid}
                        </div>
                        <div className="text-xs text-muted">
                          {[c.league, c.game_date].filter(Boolean).join(" · ") || "Save de FC26"}
                        </div>
                      </div>
                    </div>
                    <IconChevron className="size-4 text-faint" />
                  </button>
                ))
              ) : (
                <div className="py-8 text-center text-sm text-muted">
                  No hay dumps disponibles. Abre una partida en FC26 para exportar.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-white/5 p-4 bg-surface2/30">
              <button
                onClick={() => setShowNewCareerModal(false)}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-muted hover:text-text-strong"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: BRIDGE DOCTOR (DIAGNÓSTICOS)
          ───────────────────────────────────────────────────────────── */}
      {showDoctorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="animate-scale-in flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-white/10 bg-surface shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <IconPulse className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold uppercase tracking-wide text-text-strong">
                    Bridge Doctor · Diagnósticos
                  </h3>
                  <p className="text-xs text-muted">
                    Estado de comunicación entre FC26 y El Mister
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDoctorModal(false)}
                className="rounded-lg p-1.5 text-faint transition hover:bg-white/5 hover:text-text-strong"
              >
                <IconClose className="size-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="rounded-xl border border-white/5 bg-surface2 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-faint font-semibold uppercase">Estado de Conexión</span>
                  {connected ? (
                    <Badge tone="good">CONECTADO AL SERVER</Badge>
                  ) : (
                    <Badge tone="warn">OFFLINE / ESPERANDO DUMP</Badge>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint font-semibold uppercase">Carpeta Bridge</span>
                  <code className="rounded bg-surface3 px-2 py-0.5 text-[11px] text-muted">
                    {status.bridgeDir || "Documents\\ElMisterBridge"}
                  </code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint font-semibold uppercase">Live Editor Scripts</span>
                  <code className="rounded bg-surface3 px-2 py-0.5 text-[11px] text-muted">
                    {status.leScriptsDir || "LE\\lua\\scripts\\elmister_auto.lua"}
                  </code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint font-semibold uppercase">Save Activo</span>
                  <code className="rounded bg-surface3 px-2 py-0.5 text-[11px] text-accent">
                    {status.activeSave || "Ninguno"}
                  </code>
                </div>
              </div>

              {status.files.length > 0 && (
                <div>
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-faint">
                    Archivos de dump sincronizados ({status.files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto rounded-xl border border-white/5 bg-surface2 p-3">
                    {status.files.map((f) => (
                      <span
                        key={f}
                        className="rounded bg-surface3 px-2 py-0.5 text-[10px] text-muted font-mono"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-between border-t border-white/5 p-4 bg-surface2/30">
              <button
                onClick={() => void sync.run()}
                disabled={sync.fb.kind === "busy"}
                className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-bold text-accent"
              >
                <IconSync className="size-3.5" />
                Forzar Fresh Sync
              </button>
              <button
                onClick={() => setShowDoctorModal(false)}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-muted hover:text-text-strong"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: PRIMEROS PASOS (GUÍA DE INICIO)
          ───────────────────────────────────────────────────────────── */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="animate-scale-in flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-white/10 bg-surface shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <IconQuestion className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold uppercase tracking-wide text-text-strong">
                    Guía de Inicio Rápido
                  </h3>
                  <p className="text-xs text-muted">
                    Cómo sincronizar tu Modo Carrera de FC26 con El Mister
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1.5 text-faint transition hover:bg-white/5 hover:text-text-strong"
              >
                <IconClose className="size-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex gap-3.5 rounded-xl border border-white/5 bg-surface2 p-4">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-black text-on-accent">
                  1
                </div>
                <div>
                  <h4 className="font-bold text-text-strong">Instala el script bridge</h4>
                  <p className="mt-1 text-muted">
                    Copia el archivo <code className="rounded bg-surface3 px-1.5 py-0.5 text-accent">fc_auto.lua</code> a tu carpeta de Live Editor:
                  </p>
                  <code className="mt-1.5 block rounded bg-surface3 p-2 font-mono text-[11px] text-muted">
                    LE\lua\scripts\elmister_auto.lua
                  </code>
                </div>
              </div>

              <div className="flex gap-3.5 rounded-xl border border-white/5 bg-surface2 p-4">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-black text-on-accent">
                  2
                </div>
                <div>
                  <h4 className="font-bold text-text-strong">Abre tu Modo Carrera en FC26</h4>
                  <p className="mt-1 text-muted">
                    Inicia el juego con Live Editor. Al cargar o avanzar en tu carrera, el script exportará automáticamente las tablas a la carpeta Bridge.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 rounded-xl border border-white/5 bg-surface2 p-4">
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-black text-on-accent">
                  3
                </div>
                <div>
                  <h4 className="font-bold text-text-strong">Disfruta de El Mister</h4>
                  <p className="mt-1 text-muted">
                    Pulsa «Continuar Partida» o «Nueva Carrera» en este menú principal para comenzar tu gestión táctica.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-white/5 p-4 bg-surface2/30">
              <button
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-bold uppercase tracking-wider text-on-accent hover:brightness-110"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

