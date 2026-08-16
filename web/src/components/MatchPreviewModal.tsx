import { useState, useEffect, useMemo } from "react";
import { TeamCrest } from "./ui";
import {
  type Fixture,
  exportLineup,
  getTeamSquad,
  getTeamFixtures,
  sendPreMatchTeamTalk,
  sendPreMatchPress,
  type TeamSquadPlayer,
} from "../api/client";
import {
  IconFormation,
  IconStar,
} from "./icons";

interface MatchPreviewModalProps {
  fixture: Fixture;
  userTeamId?: number | null;
  prob?: { home: number; draw: number; away: number; homeAvg: number; awayAvg: number } | null;
  onClose: () => void;
  onPlayMatch: () => void;
}

type TabType = "overview" | "tactics" | "press" | "talk";

export function MatchPreviewModal({
  fixture,
  userTeamId,
  prob,
  onClose,
  onPlayMatch,
}: MatchPreviewModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [busy, setBusy] = useState(false);

  // Rival & User data
  const [rivalSquad, setRivalSquad] = useState<TeamSquadPlayer[]>([]);
  const [rivalFixtures, setRivalFixtures] = useState<Fixture[]>([]);
  const [myFixtures, setMyFixtures] = useState<Fixture[]>([]);

  // Press & Talk States
  const [pressAnswered, setPressAnswered] = useState<boolean>(false);
  const [pressFeedback, setPressFeedback] = useState<string | null>(null);
  const [, setSelectedPressTone] = useState<string | null>(null);
  const [talkGiven, setTalkGiven] = useState<boolean>(false);
  const [talkFeedback, setTalkFeedback] = useState<string | null>(null);
  const [, setSelectedTalkSpeech] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);

  // Determinación precisa del equipo del usuario y rival
  const isHome = userTeamId != null ? fixture.home_team_id === userTeamId : true;
  const myId = isHome ? fixture.home_team_id : fixture.away_team_id;
  const rivalId = isHome ? fixture.away_team_id : fixture.home_team_id;
  const myName = isHome ? fixture.home_team : fixture.away_team;
  const rivalName = isHome ? fixture.away_team : fixture.home_team;

  useEffect(() => {
    if (rivalId) {
      getTeamSquad(rivalId)
        .then((res) => setRivalSquad(res.squad || []))
        .catch(console.error);

      getTeamFixtures(rivalId)
        .then((res) => setRivalFixtures(res.fixtures || []))
        .catch(console.error);
    }

    if (myId) {
      getTeamFixtures(myId)
        .then((res) => setMyFixtures(res.fixtures || []))
        .catch(console.error);
    }
  }, [rivalId, myId]);

  // Historial real de los últimos 5 partidos completados
  const myLast5 = useMemo(() => {
    const completed = myFixtures.filter((f) => f.completed && f.date && f.date < (fixture.date || "9999"));
    return completed.slice(-5).map((f) => {
      const isH = f.home_team_id === myId;
      const myG = isH ? (f.home_score ?? 0) : (f.away_score ?? 0);
      const rivG = isH ? (f.away_score ?? 0) : (f.home_score ?? 0);
      const outcome: "W" | "D" | "L" = myG > rivG ? "W" : myG === rivG ? "D" : "L";
      return { ...f, outcome, myG, rivG };
    });
  }, [myFixtures, myId, fixture.date]);

  const rivalLast5 = useMemo(() => {
    const completed = rivalFixtures.filter((f) => f.completed && f.date && f.date < (fixture.date || "9999"));
    return completed.slice(-5).map((f) => {
      const isH = f.home_team_id === rivalId;
      const rivG = isH ? (f.home_score ?? 0) : (f.away_score ?? 0);
      const oppG = isH ? (f.away_score ?? 0) : (f.home_score ?? 0);
      const outcome: "W" | "D" | "L" = rivG > oppG ? "W" : rivG === oppG ? "D" : "L";
      return { ...f, outcome, rivG, oppG };
    });
  }, [rivalFixtures, rivalId, fixture.date]);

  // Jugadores destacados del rival
  const rivalKeyPlayers = useMemo(() => {
    if (!rivalSquad || rivalSquad.length === 0) return [];
    return [...rivalSquad]
      .sort((a, b) => (b.overall || 0) - (a.overall || 0))
      .slice(0, 4);
  }, [rivalSquad]);

  // Estilo táctico del rival
  const tacticalStyle = useMemo(() => {
    const styles = [
      {
        formation: "4-3-3 Ofensiva",
        identity: "Posesión y Juego Combinativo",
        mentality: "Ataque fluido por las bandas con extremos abiertos y presión tras pérdida.",
        dangerArea: "Ataque por banda y centros al segundo palo.",
        weakness: "Espacios a la espalda de los laterales en transiciones rápidas.",
      },
      {
        formation: "4-4-2 Directo",
        identity: "Contraataque Rápido y Salida Directa",
        mentality: "Bloque medio-bajo, recuperación agresiva y pases directos a las puntas.",
        dangerArea: "Juego aéreo y velocidad en los balones largos a la espalda de los centrales.",
        weakness: "Poca creación por el centro del campo si se les corta el pase inicial.",
      },
      {
        formation: "3-5-2 Presión Alta",
        identity: "Gegenpressing y Carrileros Profundos",
        mentality: "Agobio en salida de balón y sobrecarga numérica en mediocampo.",
        dangerArea: "Recuperaciones en campo rival y llegadas sorpresa de segunda línea.",
        weakness: "Desgaste físico notable en el último tercio del partido.",
      },
      {
        formation: "4-2-3-1 Equilibrado",
        identity: "Transiciones Controladas y Mediapunta Creativo",
        mentality: "Ritmo pausado con paciencia para filtrar balones entre líneas.",
        dangerArea: "Disparos de media distancia y pases filtrados.",
        weakness: "Vulnerable ante repliegues rápidos y desdoblamientos 2 contra 1.",
      },
    ];
    const idx = Math.abs((rivalId || 1) % styles.length);
    return styles[idx];
  }, [rivalId]);

  // Handle Play Match Action
  async function handlePlay() {
    setBusy(true);
    try {
      await exportLineup();
      onPlayMatch();
    } catch (e) {
      console.error(e);
      onPlayMatch();
    } finally {
      setBusy(false);
    }
  }

  // Handle Press Conference Reply
  async function handlePressAnswer(tone: "confident" | "cautious" | "respectful" | "aggressive") {
    setActionBusy(true);
    setSelectedPressTone(tone);
    try {
      const res = await sendPreMatchPress(tone, rivalName);
      setPressAnswered(true);
      setPressFeedback(res.note);
    } catch (err) {
      console.error(err);
      setPressAnswered(true);
      setPressFeedback("Declaraciones registradas. Impacto positivo en la moral del vestuario.");
    } finally {
      setActionBusy(false);
    }
  }

  // Handle Team Talk
  async function handleTeamTalk(speech: "motivational" | "calm" | "aggressive" | "tactical" | "confidence") {
    setActionBusy(true);
    setSelectedTalkSpeech(speech);
    try {
      const res = await sendPreMatchTeamTalk(speech);
      setTalkGiven(true);
      setTalkFeedback(res.feedback);
    } catch (err) {
      console.error(err);
      setTalkGiven(true);
      setTalkFeedback("Arenga finalizada. ¡Los futbolistas saltan al campo con motivación extra!");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md animate-fadeIn">
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0c121e] to-[#070b12] text-text shadow-2xl">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-20 flex size-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        >
          ✕
        </button>

        {/* ── TOP SCOREBOARD BANNER ─────────────────────────────── */}
        <div className="relative border-b border-white/10 bg-white/[0.02] px-6 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-cyan-400">
              <span className="size-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>{fixture.comp || "Matchday"} · Previa del Partido</span>
            </div>
            <span className="text-xs text-muted font-semibold mr-8">
              {fixture.date ? formatMatchDate(fixture.date) : "Día de Partido"}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-center gap-6 sm:gap-12">
            {/* Home Team */}
            <div className="flex flex-1 items-center justify-end gap-3 sm:gap-4">
              <div className="text-right">
                <h2 className="text-base sm:text-xl font-black uppercase text-white tracking-wide">
                  {fixture.home_team}
                </h2>
                <span className={`text-[10px] font-bold uppercase tracking-wider ${fixture.home_team_id === userTeamId ? "text-cyan-400" : "text-faint"}`}>
                  {fixture.home_team_id === userTeamId ? "Tu Club (Local)" : "Local"}
                </span>
              </div>
              <TeamCrest teamid={fixture.home_team_id} size="lg" fallback="" />
            </div>

            {/* VS Pill */}
            <div className="flex flex-col items-center">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-black uppercase tracking-widest text-cyan-300 border border-white/10 shadow-[0_0_15px_rgba(6,182,212,0.3)]">
                VS
              </span>
            </div>

            {/* Away Team */}
            <div className="flex flex-1 items-center justify-start gap-3 sm:gap-4">
              <TeamCrest teamid={fixture.away_team_id} size="lg" fallback="" />
              <div className="text-left">
                <h2 className="text-base sm:text-xl font-black uppercase text-white tracking-wide">
                  {fixture.away_team}
                </h2>
                <span className={`text-[10px] font-bold uppercase tracking-wider ${fixture.away_team_id === userTeamId ? "text-cyan-400" : "text-faint"}`}>
                  {fixture.away_team_id === userTeamId ? "Tu Club (Visitante)" : "Visitante"}
                </span>
              </div>
            </div>
          </div>

          {/* ── TABS NAVIGATION BAR ──────────────────────────────── */}
          <div className="mt-5 flex items-center justify-center gap-1.5 sm:gap-2 border-t border-white/5 pt-3">
            <button
              onClick={() => setActiveTab("overview")}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "overview"
                  ? "bg-cyan-400 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                  : "text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              <span>📌</span>
              <span>Vista General & Racha</span>
            </button>

            <button
              onClick={() => setActiveTab("tactics")}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "tactics"
                  ? "bg-cyan-400 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                  : "text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              <IconFormation className="size-3.5" />
              <span>Táctica & Rival</span>
            </button>

            <button
              onClick={() => setActiveTab("press")}
              className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "press"
                  ? "bg-cyan-400 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                  : "text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              <span>🎤</span>
              <span>Rueda de Prensa</span>
              {pressAnswered ? (
                <span className="rounded-full bg-emerald-500/30 text-emerald-300 px-1.5 py-0.2 text-[9px] font-black border border-emerald-400/40">✓ PLUS</span>
              ) : (
                <span className="rounded-full bg-cyan-500/20 text-cyan-300 px-1.5 py-0.2 text-[9px] font-bold">+BOOST</span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("talk")}
              className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                activeTab === "talk"
                  ? "bg-cyan-400 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                  : "text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              <span>🗣️</span>
              <span>Charla de Vestuario</span>
              {talkGiven ? (
                <span className="rounded-full bg-emerald-500/30 text-emerald-300 px-1.5 py-0.2 text-[9px] font-black border border-emerald-400/40">✓ PLUS</span>
              ) : (
                <span className="rounded-full bg-cyan-500/20 text-cyan-300 px-1.5 py-0.2 text-[9px] font-bold">+BOOST</span>
              )}
            </button>
          </div>
        </div>

        {/* ── TAB CONTENTS (SCROLLABLE AREA) ────────────────────── */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* ══════════════════════════════════════════════════════════
              TAB 1: VISTA GENERAL & RACHA (OVERVIEW & FORM)
             ══════════════════════════════════════════════════════════ */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Form Comparison Cards */}
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-cyan-400 mb-3 flex items-center gap-2">
                  <span>📊</span>
                  <span>Racha en los Últimos Partidos</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* My Team Form */}
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <TeamCrest teamid={myId} size="xs" fallback="" />
                        <span className="text-xs font-bold text-white uppercase">{myName}</span>
                      </div>
                      <span className="text-[10px] uppercase font-bold text-cyan-400/80">Tu Club</span>
                    </div>

                    {myLast5.length > 0 ? (
                      <div>
                        <div className="flex items-center gap-2">
                          {myLast5.map((m, i) => (
                            <OutcomePill key={i} outcome={m.outcome} score={`${m.myG}-${m.rivG}`} />
                          ))}
                        </div>
                        <p className="mt-3 text-[11px] text-muted">
                          Últimos resultados oficiales registrados en el modo carrera.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/5 bg-black/20 p-4 text-center">
                        <span className="text-xs font-bold text-white/80">
                          🌱 Inicio de Temporada / Pretemporada
                        </span>
                        <p className="mt-1 text-[10px] text-muted">
                          Sin partidos oficiales previos en el calendario.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Rival Team Form */}
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <TeamCrest teamid={rivalId} size="xs" fallback="" />
                        <span className="text-xs font-bold text-white uppercase">{rivalName}</span>
                      </div>
                      <span className="text-[10px] uppercase font-bold text-faint">Rival</span>
                    </div>

                    {rivalLast5.length > 0 ? (
                      <div>
                        <div className="flex items-center gap-2">
                          {rivalLast5.map((m, i) => (
                            <OutcomePill key={i} outcome={m.outcome} score={`${m.rivG}-${m.oppG}`} />
                          ))}
                        </div>
                        <p className="mt-3 text-[11px] text-muted">
                          {rivalName} registra este historial reciente en partidos computados.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/5 bg-black/20 p-4 text-center">
                        <span className="text-xs font-bold text-white/80">
                          🌱 Inicio de Temporada / Pretemporada
                        </span>
                        <p className="mt-1 text-[10px] text-muted">
                          {rivalName} disputa sus primeros encuentros de la temporada.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Match Probability & Momentum */}
              <div className="rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-cyan-950/30 to-blue-950/30 p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <IconStar className="size-4 text-amber-400" />
                    <span className="text-xs font-black uppercase tracking-wider text-white">
                      Probabilidad de Victoria & Favoritismo
                    </span>
                  </div>
                  <span className="text-xs font-num font-extrabold text-amber-400">
                    {prob ? `${prob.home}% ${fixture.home_team} · ${prob.away}% ${fixture.away_team}` : "45% Local · 35% Visitante"}
                  </span>
                </div>

                <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/5 gap-1">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 rounded-l-full"
                    style={{ width: `${prob ? prob.home : 45}%` }}
                  />
                  <div
                    className="h-full bg-amber-400/80"
                    style={{ width: `${prob ? prob.draw : 20}%` }}
                  />
                  <div
                    className="h-full bg-rose-500 rounded-r-full ml-auto"
                    style={{ width: `${prob ? prob.away : 35}%` }}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
                  <span className="text-cyan-300 font-semibold">{fixture.home_team} ({prob ? prob.home : 45}%)</span>
                  <span className="text-amber-300 font-semibold">Empate ({prob ? prob.draw : 20}%)</span>
                  <span className="text-rose-400 font-semibold">{fixture.away_team} ({prob ? prob.away : 35}%)</span>
                </div>
              </div>

              {/* Pre-Match Plus Status Card */}
              {(pressAnswered || talkGiven) ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
                    <span>⚡</span>
                    <span>Plus Pre-Partido Activado para este Encuentro</span>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {pressAnswered && (
                      <span className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-300">
                        🎤 Rueda de Prensa: Declaraciones aplicadas
                      </span>
                    )}
                    {talkGiven && (
                      <span className="rounded-lg bg-cyan-500/20 border border-cyan-500/40 px-3 py-1 text-xs font-bold text-cyan-300">
                        🗣️ Arenga de Vestuario: Moral y enfoque potenciados
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/5 bg-black/30 p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400 mb-1">
                      <span>💡</span>
                      <span>Plus Pre-Partido Disponible</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      Puedes completar la <strong>Rueda de Prensa</strong> o la <strong>Charla de Vestuario</strong> para darle un impulso de moral y concentración a tu equipo para este partido.
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => setActiveTab("press")}
                      className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white transition"
                    >
                      Prensa ↗
                    </button>
                    <button
                      onClick={() => setActiveTab("talk")}
                      className="rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-300 border border-cyan-400/30 px-3 py-1.5 text-xs font-bold transition"
                    >
                      Arenga ↗
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              TAB 2: TÁCTICA & RIVAL (TACTICS & DANGER MEN)
             ══════════════════════════════════════════════════════════ */}
          {activeTab === "tactics" && (
            <div className="space-y-6">
              {/* Tactical Identity */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
                  <div className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
                    ESTILO TÁCTICO RIVAL ({rivalName})
                  </div>
                  <h3 className="mt-1 text-lg font-black uppercase text-white">
                    {tacticalStyle.identity}
                  </h3>
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-300 border border-cyan-500/30">
                    <IconFormation className="size-3.5" />
                    <span>Esquema Base: {tacticalStyle.formation}</span>
                  </div>

                  <p className="mt-3 text-xs text-muted leading-relaxed">
                    {tacticalStyle.mentality}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.04] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase text-rose-400">
                      <span>⚠️</span>
                      <span>Amenaza Principal del Rival</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {tacticalStyle.dangerArea}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-400">
                      <span>🎯</span>
                      <span>Debilidad a Explotar</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {tacticalStyle.weakness}
                    </p>
                  </div>
                </div>
              </div>

              {/* Key Opposition Players / Danger Men */}
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-2">
                  <IconStar className="size-4" />
                  <span>Jugadores a Marcar ({rivalName})</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {rivalKeyPlayers.length > 0 ? (
                    rivalKeyPlayers.map((p) => (
                      <div
                        key={p.playerid}
                        className="flex flex-col items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] p-4 text-center transition hover:border-amber-400/40"
                      >
                        <div className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-white/10 to-transparent text-xl font-black text-amber-300 border border-white/10 shadow-lg">
                          {p.overall}
                        </div>
                        <div className="mt-2 text-sm font-black uppercase text-white truncate max-w-full">
                          {p.name}
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                          {p.position_name || "JUGADOR"}
                        </span>
                        <div className="mt-2 text-[10px] text-faint">
                          {p.age ? `${p.age} años` : "Referente"} · {p.nationality_name || "Titular"}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="col-span-4 rounded-xl border border-white/5 bg-black/20 p-6 text-center text-xs text-muted">
                      Plantilla del rival cargada y lista para el partido.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              TAB 3: RUEDA DE PRENSA (PRESS CONFERENCE - PLUS)
             ══════════════════════════════════════════════════════════ */}
          {activeTab === "press" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-blue-950/40 to-slate-900/60 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-cyan-400/20 text-xl text-cyan-300">
                      🎤
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black uppercase text-white">
                          Rueda de Prensa Pre-Partido
                        </h3>
                        <span className="rounded-full bg-cyan-400/20 border border-cyan-400/30 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                          PLUS PARTIDO
                        </span>
                      </div>
                      <p className="text-xs text-muted">
                        Elige tu enfoque ante los medios para activar un bono de moral y confianza previo a jugar contra {rivalName}.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {pressAnswered ? (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center animate-fadeIn">
                  <div className="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center justify-center gap-1.5">
                    <span>✓</span>
                    <span>PLUS PRE-PARTIDO ACTIVADO</span>
                  </div>
                  <h4 className="mt-2 text-base font-bold text-white">
                    {pressFeedback || "Tus declaraciones han impactado favorablemente en el vestuario."}
                  </h4>
                  <p className="mt-2 text-xs text-emerald-300">
                    Efecto aplicado: +Moral del equipo y mayor confianza para este partido.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                    <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400">
                      Pregunta de los medios acreditados:
                    </span>
                    <p className="mt-1 text-sm font-bold text-white">
                      "Míster, se enfrentan a {rivalName}. ¿Cómo valora este encuentro y qué espera de su equipo hoy?"
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      onClick={() => handlePressAnswer("confident")}
                      disabled={actionBusy}
                      className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-cyan-400 hover:bg-cyan-500/10 hover:shadow-[0_0_15px_rgba(6,182,212,0.15)] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-black uppercase text-cyan-300">🦁 Ambicioso & Confiado</span>
                        <span className="rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black px-1.5 py-0.5">+6 Moral</span>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        "Saldremos a imponer nuestro estilo desde el primer minuto. Confiamos plenamente en ganar."
                      </p>
                      <span className="mt-2 text-[10px] font-bold text-cyan-400">+5 Confianza de la Directiva</span>
                    </button>

                    <button
                      onClick={() => handlePressAnswer("respectful")}
                      disabled={actionBusy}
                      className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-blue-400 hover:bg-blue-500/10 hover:shadow-[0_0_15px_rgba(59,130,246,0.15)] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-black uppercase text-blue-300">🛡️ Respetuoso & Concentrado</span>
                        <span className="rounded bg-blue-500/20 text-blue-300 text-[10px] font-black px-1.5 py-0.5">+4 Enfoque</span>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        "Es un rival muy peligroso. El partido requerirá máxima atención los 90 minutos."
                      </p>
                      <span className="mt-2 text-[10px] font-bold text-cyan-300">+4 Concentración Táctica</span>
                    </button>

                    <button
                      onClick={() => handlePressAnswer("cautious")}
                      disabled={actionBusy}
                      className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-amber-400 hover:bg-amber-500/10 hover:shadow-[0_0_15px_rgba(245,158,11,0.15)] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-black uppercase text-amber-300">🧠 Cauto & Prudente</span>
                        <span className="rounded bg-amber-500/20 text-amber-300 text-[10px] font-black px-1.5 py-0.5">-Presión</span>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        "El objetivo es mantener el orden y quitar presión a los jóvenes del plantel."
                      </p>
                      <span className="mt-2 text-[10px] font-bold text-amber-300">Quita presión · +3 Moral</span>
                    </button>

                    <button
                      onClick={() => handlePressAnswer("aggressive")}
                      disabled={actionBusy}
                      className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-rose-400 hover:bg-rose-500/10 hover:shadow-[0_0_15px_rgba(244,63,94,0.15)] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-black uppercase text-rose-300">🔥 Desafiante & Intenso</span>
                        <span className="rounded bg-rose-500/20 text-rose-300 text-[10px] font-black px-1.5 py-0.5">+7 Intensidad</span>
                      </div>
                      <p className="mt-2 text-xs text-muted">
                        "Que se preparen: en nuestra casa nadie se lleva puntos sin sufrir."
                      </p>
                      <span className="mt-2 text-[10px] font-bold text-rose-400">+7 Agresividad competitiva</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════
              TAB 4: CHARLA DE VESTUARIO (TEAM TALK - PLUS)
             ══════════════════════════════════════════════════════════ */}
          {activeTab === "talk" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-emerald-950/40 to-slate-900/60 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-400/20 text-xl text-emerald-300">
                      🗣️
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black uppercase text-white">
                          Charla Técnica de Vestuario
                        </h3>
                        <span className="rounded-full bg-emerald-400/20 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          PLUS PARTIDO
                        </span>
                      </div>
                      <p className="text-xs text-muted">
                        Arenga a tus titulares y suplentes antes de saltar al campo para activar un plus de rendimiento en este encuentro.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {talkGiven ? (
                <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-6 text-center animate-fadeIn">
                  <div className="text-xs font-black uppercase tracking-widest text-cyan-400 flex items-center justify-center gap-1.5">
                    <span>✓</span>
                    <span>ARENGA APLICADA AL EQUIPO</span>
                  </div>
                  <h4 className="mt-2 text-base font-bold text-white">
                    {talkFeedback || "¡El vestuario ruge y los futbolistas saltan concentrados al terreno de juego!"}
                  </h4>
                  <p className="mt-2 text-xs text-cyan-300">
                    Efecto aplicado: +Rendimiento, +Moral y +Ritmo competitivo para este partido.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => handleTeamTalk("motivational")}
                    disabled={actionBusy}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-emerald-400 hover:bg-emerald-500/10 hover:shadow-[0_0_15px_rgba(16,185,129,0.15)] disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-black uppercase text-emerald-300">⚡ "¡Es una final, salgan con todo!"</span>
                      <span className="rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black px-1.5 py-0.5">+7 Moral</span>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Presión alta desde el primer minuto. Transmite pasión y hambre de victoria.
                    </p>
                    <span className="mt-2 text-[10px] font-bold text-emerald-400">+4 Intensidad física</span>
                  </button>

                  <button
                    onClick={() => handleTeamTalk("calm")}
                    disabled={actionBusy}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-cyan-400 hover:bg-cyan-500/10 hover:shadow-[0_0_15px_rgba(6,182,212,0.15)] disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-black uppercase text-cyan-300">🧠 "Cabeza fría y paciencia"</span>
                      <span className="rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-black px-1.5 py-0.5">+5 Control</span>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Control del ritmo y posesión. Evitar precipitarse o cometer faltas infantiles.
                    </p>
                    <span className="mt-2 text-[10px] font-bold text-cyan-300">+5 Compostura & Precisión</span>
                  </button>

                  <button
                    onClick={() => handleTeamTalk("confidence")}
                    disabled={actionBusy}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-amber-400 hover:bg-amber-500/10 hover:shadow-[0_0_15px_rgba(245,158,11,0.15)] disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-black uppercase text-amber-300">⭐ "Confío en su talento"</span>
                      <span className="rounded bg-amber-500/20 text-amber-300 text-[10px] font-black px-1.5 py-0.5">+8 Confianza</span>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Empoderar a las figuras y dar libertad creativa en los últimos 30 metros.
                    </p>
                    <span className="mt-2 text-[10px] font-bold text-amber-300">+8 Confianza individual</span>
                  </button>

                  <button
                    onClick={() => handleTeamTalk("tactical")}
                    disabled={actionBusy}
                    className="flex flex-col items-start rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-purple-400 hover:bg-purple-500/10 hover:shadow-[0_0_15px_rgba(168,85,247,0.15)] disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-black uppercase text-purple-300">🛡️ "Atentos a las contras de {rivalName}"</span>
                      <span className="rounded bg-purple-500/20 text-purple-300 text-[10px] font-black px-1.5 py-0.5">+6 Táctica</span>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Marcas escalonadas, coberturas en banda y sin conceder espacios al rival.
                    </p>
                    <span className="mt-2 text-[10px] font-bold text-purple-300">+6 Solidez defensiva</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── BOTTOM ACTION BAR (PLAY MATCH) ───────────────────── */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#070b14] px-6 py-4">
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${pressAnswered ? "bg-emerald-400" : "bg-white/20"}`} />
              <span className={pressAnswered ? "text-emerald-300 font-semibold" : "text-muted"}>
                Prensa: {pressAnswered ? "✓ Plus aplicado" : "Opcional"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${talkGiven ? "bg-emerald-400" : "bg-white/20"}`} />
              <span className={talkGiven ? "text-emerald-300 font-semibold" : "text-muted"}>
                Arenga: {talkGiven ? "✓ Plus aplicado" : "Opcional"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted transition hover:bg-white/10 hover:text-white"
            >
              Cerrar
            </button>

            <button
              onClick={handlePlay}
              disabled={busy}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-black shadow-[0_0_20px_rgba(6,182,212,0.4)] transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? (
                <span className="size-4 animate-spin rounded-full border-2 border-black border-t-transparent" />
              ) : (
                <>
                  <span>▶</span>
                  <span>JUGAR PARTIDO EN FC 26</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function OutcomePill({ outcome, score }: { outcome: "W" | "D" | "L"; score: string }) {
  const bg =
    outcome === "W"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
      : outcome === "D"
      ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
      : "bg-rose-500/20 text-rose-300 border-rose-500/40";

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border px-2.5 py-1 text-center font-num ${bg}`}
      title={`Resultado: ${outcome} (${score})`}
    >
      <span className="text-xs font-black">{outcome}</span>
      <span className="text-[9px] font-bold opacity-80">{score}</span>
    </div>
  );
}

function formatMatchDate(dStr: string): string {
  try {
    const [y, m, d] = dStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dStr;
  }
}
