import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { api, type Fixture, type SaveMeta, type CareerDetail, type EventItem, getTeamSquad, type TeamSquadPlayer, getPendingInterview } from "../api/client";
import { useLiveSync } from "../api/live";
import { Card, Badge, TeamCrest, SectionTitle, formatMoney } from "../components/ui";
import { MatchInterview as MatchInterviewModal } from "../components/MatchInterview";
import { MatchPreviewModal } from "../components/MatchPreviewModal";
import { FcLaunchModal } from "../components/FcLaunchModal";
import { MatchResultModal } from "../components/MatchResultModal";
import { getLastMatchResult, type LastMatchResult } from "../api/client";
import {
  IconUsers,
  IconInbox,
  IconTransfer,
  IconYouth,
  IconScope,
  IconBoard,
  IconSync,
  IconStar,
} from "../components/icons";
import { LiveFeed } from "../components/LiveFeed";
import { useFreshSync } from "../hooks/useFreshSync";
import { useSimulate } from "../hooks/useSimulate";

interface MetaRes {
  save: (SaveMeta & { user_teamid?: number }) | null;
}
interface ClubRes {
  club: { teamid: number; name: string; transfer_budget?: number; wage_budget?: number } | null;
}
interface SquadRes {
  squad: Array<{
    playerid: number;
    name: string;
    overall: number;
    age: number;
    position: number;
    position_name: string;
    form: number | null;
    morale: number | null;
  }>;
}
interface FixturesRes {
  fixtures: Fixture[];
  saveUid: string;
}
interface CareerRes {
  career: CareerDetail | null;
}
interface EventsRes {
  events: EventItem[];
  saveUid: string | null;
}
interface StreakRes {
  streak: {
    winningStreak: number;
    losingStreak: number;
    drawStreak: number;
    lastFive: Array<"win" | "draw" | "loss">;
    status: string;
  } | null;
  saveUid: string | null;
}

// Map morale number to display text (GAFFER style)
function moraleLabel(morale: number | null): string {
  if (morale == null) return "—";
  if (morale >= 80) return "MUY ALTA";
  if (morale >= 65) return "ALTA";
  if (morale >= 45) return "MEDIA";
  if (morale >= 30) return "BAJA";
  return "MUY BAJA";
}

function moraleColor(morale: number | null): string {
  if (morale == null) return "text-muted";
  if (morale >= 65) return "text-good";
  if (morale >= 45) return "text-warn";
  return "text-bad";
}

// Parsear fecha del bridge (ISO YYYY-MM-DD o compacta YYYYMMDD) a Date local.
function parseGameDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const iso = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
  const compact = dateStr.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return new Date(+compact[1], +compact[2] - 1, +compact[3]);
  return null;
}

// Days until a match date, measured from the save's in-game date (not the
// wall clock) so the countdown is correct even though the season is in 2025.
function daysUntil(dateStr: string, fromStr?: string | null): number | null {
  const matchDate = parseGameDate(dateStr);
  if (!matchDate) return null;
  const from = parseGameDate(fromStr ?? "") ?? new Date();
  from.setHours(0, 0, 0, 0);
  matchDate.setHours(0, 0, 0, 0);
  return Math.ceil((matchDate.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

// Format date for display (DD MMM)
function fmtDate(dateStr: string): string {
  const d = parseGameDate(dateStr);
  if (!d) return dateStr;
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" }).toUpperCase();
}

// Get position color class
function posClass(pos: number): string {
  if (pos === 0) return "pos-gk";
  if (pos <= 4) return "pos-def";
  if (pos <= 8) return "pos-mid";
  return "pos-fwd";
}

// Get top players by overall for a team
function topPlayers(
  squad: SquadRes["squad"],
  count: number,
): Array<{ playerid: number; name: string; overall: number; position: number; position_name: string }> {
  return squad
    .slice()
    .sort((a, b) => b.overall - a.overall)
    .slice(0, count);
}

interface XIPlayer {
  playerid: number;
  name: string;
  overall: number;
  position: number;
  position_name: string;
}

// Construye un once probable desde una plantilla: elige el mejor GK, los 4
// mejores defensas, 4 medios y 2 delanteros por OVR; completa huecos con los
// mejores restantes. Devuelve el XI + su OVR medio ponderado.
function buildXI(
  squad: Array<{ playerid: number; name: string; overall: number; position: number | null; position_name: string | null }>,
): { xi: XIPlayer[]; avg: number } {
  const pool = squad
    .filter((p) => p.overall != null && p.position != null)
    .sort((a, b) => b.overall - a.overall);
  const byPos = (min: number, max: number) => pool.filter((p) => p.position! >= min && p.position! <= max);
  const gk = byPos(0, 0).slice(0, 1);
  const def = byPos(1, 7).slice(0, 4);
  const mid = byPos(8, 18).slice(0, 4);
  const fwd = byPos(19, 26).slice(0, 2);
  const xi = [...gk, ...def, ...mid, ...fwd];
  const used = new Set(xi.map((p) => p.playerid));
  const rest = pool.filter((p) => !used.has(p.playerid));
  for (const p of rest) {
    if (xi.length >= 11) break;
    xi.push(p);
  }
  const avg = xi.length
    ? Math.round(xi.reduce((a, p) => a + p.overall, 0) / xi.length)
    : 0;
  return { xi: xi as XIPlayer[], avg };
}

// Previsión 11v11: los porcentajes salen de enfrentar el once probable de cada
// equipo (OVR medio por posición), con ligera ventaja de local.
function predictionFromXI(
  homeOvr: number,
  awayOvr: number,
): { home: number; draw: number; away: number } {
  const diff = homeOvr - awayOvr;
  const homeWin = Math.round(40 + diff * 1.5);
  const awayWin = Math.round(40 - diff * 1.5);
  const draw = Math.max(15, Math.min(30, 100 - homeWin - awayWin));
  const total = homeWin + draw + awayWin;
  return {
    home: Math.round((homeWin / total) * 100),
    draw: Math.round((draw / total) * 100),
    away: 100 - Math.round((homeWin / total) * 100) - Math.round((draw / total) * 100),
  };
}

export default function Home() {
  const live = useLiveSync();
  const sync = useFreshSync();
  const sim = useSimulate();
  const [meta, setMeta] = useState<MetaRes>({ save: null });
  const [club, setClub] = useState<ClubRes>({ club: null });
  const [squad, setSquad] = useState<SquadRes>({ squad: [] });
  const [fixtures, setFixtures] = useState<FixturesRes>({ fixtures: [], saveUid: "" });
  const [career, setCareer] = useState<CareerRes>({ career: null });
  const [events, setEvents] = useState<EventsRes>({ events: [], saveUid: null });
  const [streakData, setStreakData] = useState<StreakRes>({ streak: null, saveUid: null });
  const [oppSquad, setOppSquad] = useState<TeamSquadPlayer[]>([]);
  const [showInterview, setShowInterview] = useState(false);
  const [showMatchPreview, setShowMatchPreview] = useState(false);
  const [showFcLaunch, setShowFcLaunch] = useState(false);
  const [lastSyncedMatch, setLastSyncedMatch] = useState<LastMatchResult | null>(null);

  const handleSyncResult = async () => {
    await sync.run();
    // Refrescar inmediatamente todo el estado para reflejar el dump de FC 26
    api<MetaRes>("/meta").then(setMeta).catch(console.error);
    api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
    api<SquadRes>("/squad").then(setSquad).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
    api<EventsRes>("/events").then(setEvents).catch(console.error);
    api<StreakRes>("/careers/streak").then(setStreakData).catch(console.error);

    const res = await getLastMatchResult();
    if (res.match) {
      setLastSyncedMatch(res.match);
    }
    setShowFcLaunch(false);
  };

  const handleContinueAfterResult = async () => {
    setLastSyncedMatch(null);
    api<MetaRes>("/meta").then(setMeta).catch(console.error);
    api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
    api<EventsRes>("/events").then(setEvents).catch(console.error);
    getPendingInterview().then((r) => {
      if (r.interview) setShowInterview(true);
    }).catch(console.error);
  };

  useEffect(() => {
    api<MetaRes>("/meta").then(setMeta).catch(console.error);
    api<ClubRes>("/club").then(setClub).catch(console.error);
    api<SquadRes>("/squad").then(setSquad).catch(console.error);
    api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
    api<EventsRes>("/events").then(setEvents).catch(console.error);
    api<StreakRes>("/careers/streak").then(setStreakData).catch(console.error);
    // Check for pending post-match interview
    getPendingInterview().then((r) => {
      if (r.interview) setShowInterview(true);
    }).catch(console.error);
  }, [live.lastDump?.timestamp]);

  const handleSimToMatch = async () => {
    const res = await sim.run({ to_next_match: true });
    if (res) {
      // Recarga todo tras avanzar el calendario.
      api<MetaRes>("/meta").then(setMeta).catch(console.error);
      api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
      api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
      api<EventsRes>("/events").then(setEvents).catch(console.error);
    }
  };

  const morale = career.career?.team_morale ?? null;
  const boardConfidence = career.career?.board_confidence ?? null;  const upcoming = fixtures.fixtures.filter((f) => !f.completed);
  const past = fixtures.fixtures.filter((f) => f.completed).slice(-5).reverse();
  const next = upcoming[0];
  const teamid = meta.save?.user_teamid ?? null;

  // Carga la plantilla del próximo rival para la previsión 11v11 (de teams.json).
  useEffect(() => {
    if (!next) return;
    const rivalId =
      next.home_team_id === teamid ? next.away_team_id : next.home_team_id;
    if (rivalId == null) return;
    let alive = true;
    getTeamSquad(rivalId)
      .then((res) => {
        if (alive) {
          setOppSquad(res.squad);
        }
      })
      .catch((err) => {
        if (alive) setOppSquad([]);
        console.error(err);
      });
    return () => {
      alive = false;
    };
  }, [next, teamid]);

  // Compute squad average overall
  const ovrs = squad.squad.map((p) => p.overall).filter((v): v is number => v != null);
  const avgOvr = ovrs.length ? Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length) : null;

  // Recent form (last 5 matches)
  const recentResults = past
    .filter((f) => f.home_team_id === teamid || f.away_team_id === teamid)
    .slice(0, 5);

  const formDots = recentResults
    .map((f) => {
      if (f.home_team_id === teamid || f.away_team_id === teamid) {
        const won =
          (f.home_team_id === teamid && (f.home_score ?? 0) > (f.away_score ?? 0)) ||
          (f.away_team_id === teamid && (f.away_score ?? 0) > (f.home_score ?? 0));
        const drawn = (f.home_score ?? 0) === (f.away_score ?? 0);
        return won ? "W" : drawn ? "D" : "L";
      }
      return null;
    })
    .filter(Boolean);

  // Open events count (pending actions)
  const openEvents = events.events.filter((e) => e.status === "open").length;

  // Days until next match (from the save's in-game date)
  const daysUntilMatch = next ? daysUntil(next.date, meta.save?.game_date) : null;

  // Previsión 11v11: construye un once probable de cada equipo y compara
  const prob = useMemo(() => {
    if (!next) return null;
    const homeXI = buildXI(squad.squad);
    const awayXI = oppSquad.length > 0 ? buildXI(oppSquad) : { xi: [], avg: avgOvr ?? 70 };
    const isHome = next.home_team_id === teamid;
    const homeOvr = isHome ? homeXI.avg : awayXI.avg;
    const awayOvr = isHome ? awayXI.avg : homeXI.avg;
    const result = predictionFromXI(homeOvr, awayOvr);
    return { ...result, homeAvg: isHome ? homeXI.avg : awayXI.avg, awayAvg: isHome ? awayXI.avg : homeXI.avg };
  }, [next, teamid, squad.squad, oppSquad, avgOvr]);

  // Top 3 players for "key players" section
  const keyPlayers = useMemo(() => topPlayers(squad.squad, 3), [squad.squad]);

  // Time since last sync
  const syncAge = useMemo(() => {
    if (!live.lastDump?.timestamp) return null;
    const diff = Date.now() - new Date(live.lastDump.timestamp).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "ahora mismo";
    if (mins < 60) return `hace ${mins} minutos`;
    const hrs = Math.floor(mins / 60);
    return `hace ${hrs}h ${mins % 60}m`;
  }, [live.lastDump?.timestamp]);

  // Get greeting based on time of day
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return "Buenos días";
    if (h < 18) return "Buenas tardes";
    return "Buenas noches";
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {/* ── HEADER BAR ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-6 rounded-[var(--radius-card)] border border-white/5 bg-surface px-6 py-4">
        {/* Left: Club crest + greeting + name */}
        <div className="flex items-center gap-4">
          <TeamCrest
            teamid={club.club?.teamid}
            size="xl"
            fallback={meta.save?.club_name?.charAt(0) ?? ""}
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-accent">
              {greeting}, Gaffer
            </p>
            <h1 className="text-2xl font-bold uppercase tracking-tight">
              {meta.save?.club_name ?? "—"}
            </h1>
          </div>
        </div>

        {/* Right: Stats row */}
        <div className="flex items-center gap-8">
          {/* Board Confidence */}
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">
              Directiva
            </div>
            <div className="font-num mt-0.5 text-2xl font-bold text-text-strong">
              {boardConfidence != null ? `${boardConfidence}%` : "—"}
            </div>
          </div>

          {/* Morale */}
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Moral</div>
            <div
              className={`font-num mt-0.5 text-lg font-bold uppercase ${moraleColor(morale)}`}
            >
              {moraleLabel(morale)}
            </div>
          </div>

          {/* Budget */}
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">
              Presupuesto
            </div>
            <div className="font-num mt-0.5 text-xl font-bold text-text-strong">
              {formatMoney(club.club?.transfer_budget)}
            </div>
          </div>

          {/* Streak */}
          {streakData.streak && (streakData.streak.winningStreak > 0 || streakData.streak.losingStreak > 0) && (
            <div className="text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Racha</div>
              <div
                className={`font-num mt-0.5 text-xl font-bold ${
                  streakData.streak.status === "on_fire" ? "text-orange-400 animate-pulse" :
                  streakData.streak.status === "great_form" || streakData.streak.status === "good_form" ? "text-good" :
                  streakData.streak.status === "crisis" ? "text-bad animate-pulse" :
                  streakData.streak.status === "bad_form" || streakData.streak.status === "struggling" ? "text-warn" :
                  "text-muted"
                }`}
              >
                {streakData.streak.winningStreak > 0
                  ? `${streakData.streak.winningStreak >= 5 ? "🔥" : "✅"} ${streakData.streak.winningStreak}V`
                  : `${streakData.streak.losingStreak >= 5 ? "💀" : "⚠️"} ${streakData.streak.losingStreak}D`}
              </div>
            </div>
          )}

          {/* Divider */}
          <div className="h-10 w-px bg-white/10" />

          {/* Game date + Save UID */}
          <div className="text-right">
            <div className="flex items-center gap-2">
              {live.connected ? (
                <span className="flex items-center gap-1.5 text-xs text-good">
                  <span className="live-dot size-1.5 rounded-full bg-good" />
                  FC26 ACTIVO
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-xs text-faint">
                  <span className="size-1.5 rounded-full bg-faint" />
                  OFFLINE
                </span>
              )}
              {syncAge && (
                <span className="text-[10px] text-faint">· Sincronizado {syncAge}</span>
              )}
            </div>
            <div className="font-num mt-1 text-sm font-bold text-text">
              {meta.save?.game_date ?? "—"}
            </div>
          </div>

          {/* Pending changes */}
          {openEvents > 0 && (
            <div className="rounded-lg border border-accent/30 bg-accent-soft px-3 py-1.5 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-accent">
                Pendientes
              </div>
              <div className="font-num mt-0.5 text-lg font-bold text-accent">{openEvents}</div>
            </div>
          )}
        </div>
      </div>

      <div className="flex gap-4">
        {/* ── MAIN CONTENT ──────────────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {/* ── MATCH CARD ──────────────────────────────────────── */}
          {next && (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-white/5 bg-surface">
              {/* Match header */}
              <div className="px-5 pt-4 pb-3">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge tone="accent">{next.comp}</Badge>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-faint">
                      {next.date}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {daysUntilMatch != null && daysUntilMatch > 1 && (
                      <button
                        onClick={() => void handleSimToMatch()}
                        disabled={sim.fb.kind === "busy"}
                        className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20 disabled:opacity-60"
                        title="Simula los días hasta el día antes del partido (la gestión avanza en la app, FC26 solo se usa para jugar)"
                      >
                        <span className={`${sim.fb.kind === "busy" ? "animate-spin" : ""}`}>⏭</span>
                        {sim.fb.kind === "busy" ? "Simulando…" : "Simular hasta el partido"}
                      </button>
                    )}
                    {daysUntilMatch != null && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
                        {daysUntilMatch <= 0
                          ? "HOY"
                          : daysUntilMatch === 1
                            ? "MAÑANA"
                            : `EN ${daysUntilMatch} DÍAS`}
                      </span>
                    )}
                  </div>
                </div>

                {/* Teams */}
                <div className="flex items-center justify-center gap-8 py-4">
                  <div className="text-right">
                    <div className="mb-1 flex justify-end">
                      <TeamCrest teamid={next.home_team_id} size="lg" fallback="" />
                    </div>
                    <div className="text-xl font-bold text-text">{next.home_team}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-faint">
                      LOCAL
                    </div>
                  </div>
                  <div className="text-sm font-bold text-faint">VS</div>
                  <div className="text-left">
                    <div className="mb-1">
                      <TeamCrest teamid={next.away_team_id} size="lg" fallback="" />
                    </div>
                    <div className="text-xl font-bold text-text">{next.away_team}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-faint">
                      VISITANTE
                    </div>
                  </div>
                </div>
              </div>

              {/* Win probability bar */}
              {prob && (
                <div className="border-t border-white/5 px-5 py-3">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-faint">
                    <span>Previsión del partido · 11 vs 11</span>
                    <span>OVR: {prob.homeAvg} vs {prob.awayAvg}</span>
                  </div>
                  <div className="mb-2 flex h-2.5 overflow-hidden rounded-full bg-surface3">
                    <div
                      className="bar-fill-anim bg-accent"
                      style={{ width: `${prob.home}%` }}
                    />
                    <div
                      className="bar-fill-anim bg-muted/40"
                      style={{ width: `${prob.draw}%` }}
                    />
                    <div
                      className="bar-fill-anim bg-accent-2"
                      style={{ width: `${prob.away}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-accent" />
                      <span className="font-bold text-text">{next.home_team}</span>
                      <span className="font-num font-bold text-accent">{prob.home}%</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-muted/40" />
                      <span className="text-muted">Empate</span>
                      <span className="font-num font-bold text-muted">{prob.draw}%</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-num font-bold text-accent-2">{prob.away}%</span>
                      <span className="font-bold text-text">{next.away_team}</span>
                      <span className="size-2 rounded-full bg-accent-2" />
                    </span>
                  </div>
                </div>
              )}

              {/* Key players */}
              {keyPlayers.length > 0 && (
                <div className="border-t border-white/5 px-5 py-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-faint">
                    Jugadores Clave
                  </div>
                  <div className="flex gap-4">
                    {keyPlayers.map((p) => (
                      <Link
                        key={p.playerid}
                        to={`/player/${p.playerid}`}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 transition hover:bg-white/[0.03]"
                      >
                        <span className={`font-num text-sm font-bold ${posClass(p.position)}`}>
                          {p.position_name}
                        </span>
                        <span className="text-sm font-bold text-text">{p.name}</span>
                        <span className="font-num rounded bg-surface3 px-1.5 py-0.5 text-xs font-bold text-muted">
                          {p.overall}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Form + Objectives */}
              <div className="flex border-t border-white/5">
                {/* Form */}
                <div className="flex-1 border-r border-white/5 px-5 py-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-faint">
                    Forma del equipo
                  </div>
                  {formDots.length > 0 ? (
                    <div className="flex gap-1.5">
                      {formDots.map((d, i) => (
                        <span
                          key={i}
                          className={`flex size-7 items-center justify-center rounded text-[10px] font-bold ${
                            d === "W"
                              ? "bg-good-soft text-good"
                              : d === "D"
                                ? "bg-warn-soft text-warn"
                                : "bg-bad-soft text-bad"
                          }`}
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-faint">Sin partidos recientes</span>
                  )}
                </div>

                {/* Objectives */}
                <div className="flex-1 px-5 py-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-faint">
                    Objetivos estratégicos
                  </div>
                  {career.career?.objectives && career.career.objectives.length > 0 ? (
                    <ul className="space-y-1">
                      {career.career.objectives.slice(0, 2).map((obj, i) => (
                        <li key={i} className="flex items-center gap-2 text-xs text-muted">
                          <IconStar className="size-3 text-accent" />
                          <span className="truncate">{obj.title}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-xs text-faint">Sin objetivos definidos</span>
                  )}
                </div>
              </div>

              {/* Matchday Action Bar (Screenshot 1) */}
              <div className="flex items-center justify-between border-t border-white/5 bg-black/30 px-5 py-3">
                <button
                  onClick={() => setShowMatchPreview(true)}
                  className="flex items-center gap-2 rounded-lg bg-cyan-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-black shadow-lg shadow-cyan-400/20 transition hover:bg-cyan-300"
                >
                  ▶ PLAY MATCH IN FC 26
                </button>

                <div className="flex items-center gap-2">
                  <Link
                    to="/scouting"
                    className="rounded-lg border border-white/10 bg-surface2 px-3.5 py-2 text-xs font-semibold text-muted hover:text-text transition"
                  >
                    Scout Report
                  </Link>
                  <button
                    onClick={() => void sync.run()}
                    disabled={sync.fb.kind === "busy"}
                    className="rounded-lg border border-white/10 bg-surface2 px-3.5 py-2 text-xs font-semibold text-muted hover:text-text transition disabled:opacity-50"
                  >
                    {sync.fb.kind === "busy" ? "Sincronizando…" : "Fresh Sync"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {sim.fb.kind !== "idle" && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                sim.fb.kind === "ok"
                  ? "border-good/30 bg-good-soft text-good"
                  : sim.fb.kind === "error"
                    ? "border-bad/30 bg-bad-soft text-bad"
                    : "border-accent/30 bg-accent-soft text-accent"
              }`}
            >
              <span>{sim.fb.text}</span>
            </div>
          )}

          {/* ── ACTION BUTTONS ─────────────────────────────────── */}
          <div className="grid grid-cols-4 gap-3">            <Link
              to="/inbox"
              className="group flex items-center gap-3 rounded-[var(--radius-card)] border border-accent/40 bg-accent-soft px-4 py-3 transition hover:bg-accent/20"
            >
              <IconInbox className="size-5 text-accent" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-accent">
                  Bandeja de entrada
                </div>
                <div className="text-[10px] text-accent/70">
                  {openEvents > 0
                    ? `${openEvents} ${openEvents === 1 ? "requiere" : "requieren"} acción`
                    : "Sin pendientes"}
                </div>
              </div>
            </Link>
            <Link
              to="/scouting"
              className="gaffer-stat-tile flex items-center gap-3 hover:border-accent/40 transition-colors"
            >
              <IconScope className="size-5 text-accent" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-muted">
                  Informe de ojeadores
                </div>
                <div className="text-[10px] text-faint">Reclutamiento</div>
              </div>
            </Link>
            <Link
              to="/market"
              className="gaffer-stat-tile flex items-center gap-3 hover:border-accent/40 transition-colors"
            >
              <IconTransfer className="size-5 text-accent" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-muted">
                  Fichajes
                </div>
                <div className="text-[10px] text-faint">Mercado de transferencias</div>
              </div>
            </Link>
            <button
              onClick={() => void sync.run()}
              disabled={sync.fb.kind === "busy"}
              className="gaffer-stat-tile flex items-center gap-3 hover:border-accent/40 transition-colors disabled:opacity-60"
            >
              <IconSync className={`size-5 text-accent ${sync.fb.kind === "busy" ? "animate-spin" : ""}`} />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-muted">
                  {sync.fb.kind === "busy" ? "Sincronizando…" : "Sincronización"}
                </div>
                <div className="text-[10px] text-faint">
                  {sync.fb.kind === "busy" ? "Leyendo FC26…" : "Sync fresco con FC26"}
                </div>
              </div>
            </button>
          </div>

          {sync.fb.kind !== "idle" && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                sync.fb.kind === "ok"
                  ? "border-good/30 bg-good-soft text-good"
                  : sync.fb.kind === "error"
                    ? "border-bad/30 bg-bad-soft text-bad"
                    : "border-accent/30 bg-accent-soft text-accent"
              }`}
            >
              {sync.fb.kind === "busy" && (
                <span className="size-2.5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              )}
              <span>{sync.fb.text}</span>
            </div>
          )}

          {/* ── DASHBOARD TILES ────────────────────────────────── */}
          <div className="grid grid-cols-5 gap-3">
            {/* Squad */}
            <Link
              to="/squad"
              className="gaffer-stat-tile flex flex-col items-start gap-2 hover:border-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between w-full">
                <IconUsers className="size-5 text-accent" />
                <span className="text-[10px] font-bold text-faint">→</span>
              </div>
              <div className="text-lg font-bold text-text">ELENCO</div>
              <div className="text-[10px] text-faint">
                {squad.squad.length} jugadores
              </div>
            </Link>

            {/* Inbox */}
            <Link
              to="/inbox"
              className="gaffer-stat-tile flex flex-col items-start gap-2 hover:border-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between w-full">
                <IconInbox className="size-5 text-accent" />
                {openEvents > 0 && (
                  <span className="flex size-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-on-accent">
                    {openEvents}
                  </span>
                )}
              </div>
              <div className="text-lg font-bold text-text">BANDEJA</div>
              <div className="text-[10px] text-faint">
                {openEvents > 0 ? `${openEvents} pendientes` : "Vacía"}
              </div>
            </Link>

            {/* Press */}
            <Link
              to="/boardroom"
              className="gaffer-stat-tile flex flex-col items-start gap-2 hover:border-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between w-full">
                <IconBoard className="size-5 text-accent" />
                <span className="text-[10px] font-bold text-faint">→</span>
              </div>
              <div className="text-lg font-bold text-text">PRENSA</div>
              <div className="text-[10px] text-faint">
                {career.career?.press_log && career.career.press_log.length > 0
                  ? "Respondida"
                  : "Pendiente"}
              </div>
            </Link>

            {/* Transfers */}
            <Link
              to="/market"
              className="gaffer-stat-tile flex flex-col items-start gap-2 hover:border-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between w-full">
                <IconTransfer className="size-5 text-accent" />
                <span className="text-[10px] font-bold text-faint">→</span>
              </div>
              <div className="text-lg font-bold text-text">FICHAJES</div>
              <div className="text-[10px] text-faint">0 propuestas</div>
            </Link>

            {/* Youth */}
            <Link
              to="/youth"
              className="gaffer-stat-tile flex flex-col items-start gap-2 hover:border-accent/40 transition-colors"
            >
              <div className="flex items-center justify-between w-full">
                <IconYouth className="size-5 text-accent" />
                <span className="text-[10px] font-bold text-faint">→</span>
              </div>
              <div className="text-lg font-bold text-text">ACADEMIA</div>
              <div className="text-[10px] text-faint">Cantera juvenil</div>
            </Link>
          </div>

          {/* ── RECENT RESULTS ─────────────────────────────────── */}
          {recentResults.length > 0 && (
            <Card className="p-5">
              <SectionTitle>Resultados recientes</SectionTitle>
              <ul className="space-y-1">
                {recentResults.map((f) => {
                  const won =
                    (f.home_team_id === teamid && (f.home_score ?? 0) > (f.away_score ?? 0)) ||
                    (f.away_team_id === teamid && (f.away_score ?? 0) > (f.home_score ?? 0));
                  const drawn = (f.home_score ?? 0) === (f.away_score ?? 0);
                  return (
                    <li
                      key={`${f.date}-${f.home_team_id}-${f.away_team_id}`}
                      className="flex items-center justify-between rounded-lg px-3 py-2.5 transition hover:bg-white/[0.03]"
                    >
                      <span className="flex items-center gap-3">
                        <span
                          className={`flex size-6 items-center justify-center rounded text-[10px] font-bold ${
                            won
                              ? "bg-good-soft text-good"
                              : drawn
                                ? "bg-warn-soft text-warn"
                                : "bg-bad-soft text-bad"
                          }`}
                        >
                          {won ? "W" : drawn ? "D" : "L"}
                        </span>
                        <span className="flex items-center gap-2 text-sm text-text">
                          <TeamCrest teamid={f.home_team_id} size="sm" fallback="" />
                          {f.home_team}{" "}
                          <span className="font-num font-bold">
                            {f.home_score}–{f.away_score}
                          </span>{" "}
                          {f.away_team}
                          <TeamCrest teamid={f.away_team_id} size="sm" fallback="" />
                        </span>
                      </span>
                      <span className="font-num text-xs text-faint">{f.date}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {/* ── UPCOMING FIXTURES ──────────────────────────────── */}
          {upcoming.length > 1 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <SectionTitle>Próximos partidos</SectionTitle>
                <Link
                  to="/calendar"
                  className="flex items-center gap-1 text-xs font-bold text-accent hover:underline"
                >
                  <span>Calendario FC26</span>
                  <span>→</span>
                </Link>
              </div>
              <ul className="space-y-1">
                {upcoming.slice(1, 6).map((f) => (
                  <li
                    key={`${f.date}-${f.home_team_id}-${f.away_team_id}`}
                    className="flex items-center justify-between rounded-lg px-3 py-2.5 transition hover:bg-white/[0.03]"
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-num text-xs text-faint">{fmtDate(f.date)}</span>
                      <span className="flex items-center gap-2 text-sm text-text">
                        <TeamCrest teamid={f.home_team_id} size="sm" fallback="" />
                        {f.home_team} vs {f.away_team}
                        <TeamCrest teamid={f.away_team_id} size="sm" fallback="" />
                      </span>
                    </span>
                    <Badge tone="muted">{f.comp}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* ── RIGHT SIDEBAR: THE FEED (FC 26 LIVE SOCIAL STREAM) ── */}
        <div className="hidden xl:block w-96 shrink-0">
          <div className="sticky top-6">
            <LiveFeed
              gameDate={meta.save?.game_date ?? "2025-07-29"}
              clubName={club.club?.name || meta.save?.club_name || "Mi Club"}
              teamId={teamid || 1853}
              rivalName={next ? (next.home_team_id === teamid ? next.away_team : next.home_team) : "Rival"}
              rivalId={next ? (next.home_team_id === teamid ? next.away_team_id : next.home_team_id) : 1848}
              compName={next?.comp || meta.save?.league || "Serie BKT"}
              className="h-[calc(100vh-120px)] min-h-[650px]"
            />
          </div>
        </div>
      </div>

      {/* Post-match interview modal */}
      {showInterview && (
        <MatchInterviewModal
          onDismiss={() => {
            setShowInterview(false);
            // Reload data after interview
            api<MetaRes>("/meta").then(setMeta).catch(console.error);
            api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
          }}
        />
      )}

      {/* Match Preview Modal (Screenshot 2) */}
      {showMatchPreview && next && (
        <MatchPreviewModal
          fixture={next}
          userTeamId={teamid}
          prob={prob}
          onClose={() => setShowMatchPreview(false)}
          onPlayMatch={() => {
            setShowMatchPreview(false);
            setShowFcLaunch(true);
          }}
        />
      )}

      {/* FC Launch & Outbox Staging Modal (Screenshot 3) */}
      {showFcLaunch && (
        <FcLaunchModal
          fixtureDate={next?.date}
          homeTeam={next?.home_team}
          awayTeam={next?.away_team}
          onSyncResult={handleSyncResult}
          onClose={() => setShowFcLaunch(false)}
        />
      )}

      {/* Post-Match Synced Result Modal (Screenshot 4) */}
      {lastSyncedMatch && (
        <MatchResultModal
          match={lastSyncedMatch}
          onContinue={handleContinueAfterResult}
        />
      )}
    </div>
  );
}
