import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  api,
  type Fixture,
  type SaveMeta,
  type CareerDetail,
  simulateDays,
} from "../api/client";
import { useLiveSync } from "../api/live";
import { Card, TeamCrest } from "../components/ui";
import { MatchStatsModal } from "../components/MatchStatsModal";
import { IconCalendar, IconChevron, IconChevronLeft, IconFormation, IconTable } from "../components/icons";

interface MetaRes {
  save: (SaveMeta & { user_teamid?: number }) | null;
}
interface ClubRes {
  club: { teamid: number; name: string; transfer_budget?: number; wage_budget?: number } | null;
}
interface CareerRes {
  career: CareerDetail | null;
}
interface FixturesRes {
  fixtures: Fixture[];
  saveUid: string;
}

interface MonthInfo {
  year: number;
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  name: string;
}

const MONTH_NAMES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const WEEKDAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];

export default function CalendarScreen() {
  const live = useLiveSync();

  const [meta, setMeta] = useState<MetaRes>({ save: null });
  const [club, setClub] = useState<ClubRes>({ club: null });
  const [career, setCareer] = useState<CareerRes>({ career: null });
  const [fixtures, setFixtures] = useState<FixturesRes>({ fixtures: [], saveUid: "" });

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(0);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);

  // Match stats modal for past completed fixtures
  const [showStatsFixture, setShowStatsFixture] = useState<Fixture | null>(null);

  // Load data
  const loadData = () => {
    api<MetaRes>("/meta").then(setMeta).catch(console.error);
    api<ClubRes>("/club").then(setClub).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
    api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
  };

  useEffect(() => {
    loadData();
  }, [live.lastDump?.timestamp]);

  const gameDate = meta.save?.game_date ?? "2025-07-01";
  const userTeamId = meta.save?.user_teamid ?? -1;

  // Generate the season months (July 2025 to June 2026 based on season start)
  const seasonMonths: MonthInfo[] = useMemo(() => {
    const startYear = meta.save?.game_date ? parseInt(meta.save.game_date.slice(0, 4), 10) : 2025;
    const list: MonthInfo[] = [];
    // July to Dec of startYear
    for (let m = 6; m < 12; m++) {
      list.push({ year: startYear, month: m, name: `${MONTH_NAMES_ES[m]} ${startYear}` });
    }
    // Jan to June of startYear + 1
    for (let m = 0; m < 6; m++) {
      list.push({ year: startYear + 1, month: m, name: `${MONTH_NAMES_ES[m]} ${startYear + 1}` });
    }
    return list;
  }, [meta.save?.game_date]);

  // Set initial selected month and date to current game_date
  useEffect(() => {
    if (!gameDate) return;
    if (!selectedDate) {
      setSelectedDate(gameDate);
    }
    const [yStr, mStr] = gameDate.split("-");
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10) - 1;
    const idx = seasonMonths.findIndex((sm) => sm.year === y && sm.month === m);
    if (idx !== -1 && selectedMonthIdx === 0) {
      setSelectedMonthIdx(idx);
    }
  }, [gameDate, seasonMonths]);

  const activeMonth = seasonMonths[selectedMonthIdx] || seasonMonths[0];

  // Map of fixtures by ISO date string (YYYY-MM-DD)
  const fixturesByDate = useMemo(() => {
    const map = new Map<string, Fixture>();
    for (const f of fixtures.fixtures) {
      if (f.date && f.date.trim()) {
        map.set(f.date.trim(), f);
      }
    }
    return map;
  }, [fixtures.fixtures]);

  // Selected fixture based on selected date
  const selectedFixture = selectedDate ? fixturesByDate.get(selectedDate) : null;

  // Calendar Grid generation for activeMonth
  const calendarDays = useMemo(() => {
    if (!activeMonth) return [];
    const { year, month } = activeMonth;

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    // Monday-based index: 0 = Mon, ..., 6 = Sun
    let startDayOfWeek = firstDayOfMonth.getDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const days: Array<{
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      fixture?: Fixture;
      isDeadlineDay: boolean;
    }> = [];

    // Previous month padding
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const dNum = prevMonthLastDay - i;
      const prevM = month === 0 ? 11 : month - 1;
      const prevY = month === 0 ? year - 1 : year;
      const dateStr = `${prevY}-${String(prevM + 1).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: dNum,
        isCurrentMonth: false,
        isToday: dateStr === gameDate,
        isSelected: dateStr === selectedDate,
        fixture: fixturesByDate.get(dateStr),
        isDeadlineDay: (prevM === 7 && dNum === 31) || (prevM === 0 && dNum === 31),
      });
    }

    // Current month days
    for (let d = 1; d <= lastDayOfMonth.getDate(); d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: d,
        isCurrentMonth: true,
        isToday: dateStr === gameDate,
        isSelected: dateStr === selectedDate,
        fixture: fixturesByDate.get(dateStr),
        isDeadlineDay: (month === 7 && d === 31) || (month === 0 && d === 31), // Aug 31 or Jan 31
      });
    }

    // Next month padding to complete 35 or 42 grid cells (5 or 6 rows)
    const remaining = (7 - (days.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const nextM = month === 11 ? 0 : month + 1;
      const nextY = month === 11 ? year + 1 : year;
      const dateStr = `${nextY}-${String(nextM + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: d,
        isCurrentMonth: false,
        isToday: dateStr === gameDate,
        isSelected: dateStr === selectedDate,
        fixture: fixturesByDate.get(dateStr),
        isDeadlineDay: (nextM === 7 && d === 31) || (nextM === 0 && d === 31),
      });
    }

    return days;
  }, [activeMonth, gameDate, selectedDate, fixturesByDate]);

  // Transfer Window calculation (FC26 style)
  const transferWindowInfo = useMemo(() => {
    if (!gameDate) return { isOpen: false, title: "Ventana de fichajes cerrada", days: 0, subtext: "" };
    const current = new Date(gameDate);
    const year = current.getFullYear();

    // Summer window: July 1 to August 31
    const summerStart = new Date(year, 6, 1);
    const summerEnd = new Date(year, 7, 31);

    // Winter window: January 1 to January 31
    const winterStart = new Date(year, 0, 1);
    const winterEnd = new Date(year, 0, 31);

    if (current >= summerStart && current <= summerEnd) {
      const diff = Math.ceil((summerEnd.getTime() - current.getTime()) / (1000 * 60 * 60 * 24));
      return {
        isOpen: true,
        title: "Ventana de Verano Abierta",
        days: diff,
        subtext: `${diff} días restantes hasta el cierre (31 Ago)`,
      };
    }

    if (current >= winterStart && current <= winterEnd) {
      const diff = Math.ceil((winterEnd.getTime() - current.getTime()) / (1000 * 60 * 60 * 24));
      return {
        isOpen: true,
        title: "Ventana de Invierno Abierta",
        days: diff,
        subtext: `${diff} días restantes hasta el cierre (31 Ene)`,
      };
    }

    // Closed: calculate days until next window opens
    let nextOpen: Date;
    if (current < summerStart) {
      nextOpen = summerStart;
    } else if (current > summerEnd && current.getMonth() < 12) {
      nextOpen = new Date(year + 1, 0, 1); // Jan 1 next year
    } else {
      nextOpen = new Date(year, 6, 1);
    }

    const diff = Math.max(1, Math.ceil((nextOpen.getTime() - current.getTime()) / (1000 * 60 * 60 * 24)));
    return {
      isOpen: false,
      title: "Ventana de Fichajes Cerrada",
      days: diff,
      subtext: `${diff} días hasta la apertura del mercado (${nextOpen.toLocaleDateString("es-ES", { day: "numeric", month: "short" })})`,
    };
  }, [gameDate]);

  // Actions
  const handleSimulateToDate = async (targetDateStr: string) => {
    if (!targetDateStr || isSimulating) return;
    setIsSimulating(true);
    setSimFeedback(`Simulando día a día hasta el ${formatFullDateEs(targetDateStr)}...`);
    try {
      const res = await simulateDays({ to_date: targetDateStr, stop_at_events: true });
      if (res) {
        loadData();
        setSelectedDate(res.to || targetDateStr);
        if (res.interrupted) {
          setSimFeedback(`⚠️ ${res.interruptTitle || "Simulación detenida"}: ${res.interruptDescription || ""}`);
        } else {
          setSimFeedback(`¡Simulación completada! Se avanzaron ${res.days} días.`);
        }
        setTimeout(() => setSimFeedback(null), 4000);
      }
    } catch (err) {
      console.error(err);
      setSimFeedback("Error al simular días.");
      setTimeout(() => setSimFeedback(null), 3000);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleSimulateToNextMatch = async () => {
    if (isSimulating) return;
    setIsSimulating(true);
    setSimFeedback("Avanzando día a día hacia el próximo partido...");
    try {
      const res = await simulateDays({ to_next_match: true, stop_at_events: true });
      if (res) {
        loadData();
        if (res.to) setSelectedDate(res.to);
        if (res.interrupted && !res.reachedMatch) {
          setSimFeedback(`⚠️ ${res.interruptTitle || "Simulación detenida"}: ${res.interruptDescription || ""}`);
        } else {
          setSimFeedback(`Listo para el partido. Llegamos al ${formatFullDateEs(res.to || "")}`);
        }
        setTimeout(() => setSimFeedback(null), 4000);
      }
    } catch (err) {
      console.error(err);
      setSimFeedback("Error al avanzar.");
      setTimeout(() => setSimFeedback(null), 3000);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleJumpToToday = () => {
    if (!gameDate) return;
    setSelectedDate(gameDate);
    const [yStr, mStr] = gameDate.split("-");
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10) - 1;
    const idx = seasonMonths.findIndex((sm) => sm.year === y && sm.month === m);
    if (idx !== -1) setSelectedMonthIdx(idx);
  };

  return (
    <div className="flex min-h-[calc(100vh-60px)] flex-col gap-5 p-4 lg:p-6 select-none bg-gradient-to-b from-[#080d19] via-[#0b1220] to-[#060a14] text-text">
      {/* ── TOP BAR: TITLE & MONTH SELECTOR ────────────────────── */}
      <div className="flex flex-col gap-4 border-b border-white/5 pb-4 md:flex-row md:items-center md:justify-between">
        {/* Left Branding */}
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-500/30 text-xs font-black tracking-tighter text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)]">
            MC
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black uppercase tracking-wider text-white">Calendario</h1>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-cyan-300">
                FC26 Style
              </span>
            </div>
            <p className="text-xs text-muted">
              Planificación oficial de partidos, entrenamientos y mercado de fichajes
            </p>
          </div>
        </div>

        {/* Center Month Tabs Carousel */}
        <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#0e1626]/80 p-1.5 backdrop-blur-md">
          <button
            onClick={() => setSelectedMonthIdx((prev) => Math.max(0, prev - 1))}
            disabled={selectedMonthIdx === 0}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-white/10 hover:text-white disabled:opacity-30"
            title="Mes anterior"
          >
            <IconChevronLeft className="size-4" />
          </button>

          <div className="flex items-center gap-1">
            {seasonMonths.map((m, idx) => {
              const isSelected = idx === selectedMonthIdx;
              const hasMatches = fixtures.fixtures.some((f: Fixture) => {
                if (!f.date) return false;
                const [fy, fm] = f.date.split("-");
                return parseInt(fy, 10) === m.year && parseInt(fm, 10) - 1 === m.month;
              });

              return (
                <button
                  key={`${m.year}-${m.month}`}
                  onClick={() => setSelectedMonthIdx(idx)}
                  className={`relative flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-all duration-200 ${
                    isSelected
                      ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-black font-extrabold shadow-[0_0_20px_rgba(6,182,212,0.5)] scale-105"
                      : "text-muted hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span>{MONTH_NAMES_ES[m.month]}</span>
                  {hasMatches && (
                    <span
                      className={`size-1.5 rounded-full ${isSelected ? "bg-black" : "bg-cyan-400"}`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setSelectedMonthIdx((prev) => Math.min(seasonMonths.length - 1, prev + 1))}
            disabled={selectedMonthIdx === seasonMonths.length - 1}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-white/10 hover:text-white disabled:opacity-30"
            title="Mes siguiente"
          >
            <IconChevron className="size-4" />
          </button>
        </div>

        {/* Right Info: User Club & Current Date */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleJumpToToday}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300 transition hover:bg-cyan-500/20 shadow-[0_0_10px_rgba(6,182,212,0.2)]"
          >
            <IconCalendar className="size-3.5" />
            Hoy ({formatShortDateEs(gameDate)})
          </button>

          <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0e1626]/80 px-3 py-1.5">
            <TeamCrest teamid={userTeamId} size="sm" fallback="" />
            <div className="text-right leading-tight">
              <div className="text-xs font-bold text-white">{club.club?.name || meta.save?.club_name || "Mi Club"}</div>
              <div className="flex items-center justify-end gap-1.5 mt-0.5">
                <div className="h-1.5 w-12 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{ width: `${career.career?.board_confidence ?? 75}%` }}
                  />
                </div>
                <span className="text-[9px] font-bold text-emerald-400 font-num">
                  {career.career?.board_confidence ?? 75}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── SIMULATION FEEDBACK BANNER ──────────────────────────── */}
      {simFeedback && (
        <div className="flex items-center justify-between rounded-xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/80 to-blue-950/80 px-4 py-2.5 text-xs text-cyan-200 animate-fadeIn shadow-[0_0_20px_rgba(6,182,212,0.2)]">
          <div className="flex items-center gap-2">
            <span className="size-2 animate-ping rounded-full bg-cyan-400" />
            <span className="font-semibold">{simFeedback}</span>
          </div>
        </div>
      )}

      {/* ── MAIN CONTENT: LEFT SPOTLIGHT + RIGHT CALENDAR GRID ──── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ── LEFT SPOTLIGHT PANEL (FC 26 MATCH / DAY DETAIL) ──── */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card className="relative overflow-hidden border border-white/10 bg-gradient-to-b from-[#11192e] to-[#0a101f] p-6 shadow-2xl">
            {/* Ambient Backlight Glow */}
            <div className="pointer-events-none absolute -right-20 -top-20 size-60 rounded-full bg-cyan-500/10 blur-3xl" />
            <div className="pointer-events-none absolute -left-20 -bottom-20 size-60 rounded-full bg-blue-600/10 blur-3xl" />

            {/* Date Header */}
            <div className="border-b border-white/10 pb-4">
              <div className="text-[11px] font-black uppercase tracking-widest text-cyan-400">
                {selectedDate === gameDate
                  ? "⚡ FECHA ACTUAL EN JUEGO"
                  : selectedDate < gameDate
                  ? "📜 DÍA HISTÓRICO (FINALIZADO)"
                  : "DETALLE DEL DÍA"}
              </div>
              <div className="mt-1 text-xl font-extrabold tracking-tight text-white capitalize">
                {formatFullDateEs(selectedDate || gameDate)}
              </div>
            </div>

            {/* Match or Free Day Showcase */}
            {selectedFixture ? (
              <div className="mt-5 flex flex-col items-center text-center">
                {/* Competition Tag */}
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-muted">
                  <span className={`size-2 rounded-full ${selectedFixture.completed ? "bg-emerald-400" : "bg-cyan-400 animate-pulse"}`} />
                  <span>{selectedFixture.comp || "Partido Oficial"}</span>
                </div>

                {/* Rival Crest Showcase */}
                <div className="relative my-6 flex size-28 items-center justify-center rounded-3xl bg-gradient-to-br from-white/10 to-transparent p-4 shadow-[0_0_30px_rgba(0,0,0,0.5)] border border-white/10 backdrop-blur-md">
                  <TeamCrest
                    teamid={
                      selectedFixture.home_team_id === userTeamId
                        ? selectedFixture.away_team_id
                        : selectedFixture.home_team_id
                    }
                    size="xl"
                    fallback=""
                  />
                </div>

                {/* Match Title & Location */}
                <div className="text-2xl font-black uppercase tracking-wide text-white">
                  {selectedFixture.home_team_id === userTeamId
                    ? selectedFixture.away_team
                    : selectedFixture.home_team}
                </div>

                <div className="mt-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                  <span
                    className={`rounded-md px-2 py-0.5 ${
                      selectedFixture.home_team_id === userTeamId
                        ? "bg-good/20 text-good border border-good/30"
                        : "bg-warn/20 text-warn border border-warn/30"
                    }`}
                  >
                    {selectedFixture.home_team_id === userTeamId ? "LOCAL (Casa)" : "VISITANTE (Fuera)"}
                  </span>
                  <span className="text-faint">·</span>
                  <span className="text-muted">
                    {selectedFixture.completed || selectedDate < gameDate ? "Disputado" : "Por Jugar"}
                  </span>
                </div>

                {/* Match Status / Score */}
                {selectedFixture.completed || selectedDate < gameDate ? (
                  <div className="my-5 rounded-2xl border border-white/10 bg-black/40 px-6 py-3 w-full">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-faint">Resultado Final</div>
                    <div className="mt-1 font-num text-3xl font-black text-white">
                      {selectedFixture.home_score ?? 0} – {selectedFixture.away_score ?? 0}
                    </div>
                  </div>
                ) : (
                  <div className="my-4 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-4 py-2 text-xs font-medium text-cyan-300">
                    {selectedDate === gameDate
                      ? "¡Día de partido hoy! Tu plantilla está lista para saltar al campo."
                      : "Partido programado en el calendario oficial."}
                  </div>
                )}

                {/* Action Buttons for Match */}
                <div className="mt-2 flex w-full flex-col gap-2.5">
                  {/* Case 1: Past / Completed Match -> Ver Estadísticas */}
                  {selectedFixture.completed || selectedDate < gameDate ? (
                    <>
                      <button
                        onClick={() => setShowStatsFixture(selectedFixture)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-3 text-xs font-black uppercase tracking-wider text-black transition hover:brightness-110 shadow-[0_0_20px_rgba(6,182,212,0.4)]"
                      >
                        <span>📊</span>
                        <span>Ver Estadísticas del Partido</span>
                      </button>

                      <Link
                        to="/standings"
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted transition hover:text-white"
                      >
                        <IconTable className="size-4" />
                        <span>Ver Clasificación de Liga</span>
                      </Link>
                    </>
                  ) : selectedDate === gameDate ? (
                    /* Case 2: Match is Today -> Redirect to Home for full preview & match launch */
                    <>
                      <Link
                        to="/home"
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-3 text-xs font-black uppercase tracking-wider text-black transition hover:brightness-110 shadow-[0_0_20px_rgba(6,182,212,0.4)]"
                      >
                        <span>🏠</span>
                        <span>Ir a la Previa del Partido (Home)</span>
                      </Link>

                      <Link
                        to="/formacion"
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-muted transition hover:text-white"
                      >
                        <IconFormation className="size-4" />
                        <span>Ajustar Once Titular</span>
                      </Link>
                    </>
                  ) : (
                    /* Case 3: Future Match -> Simular hasta aquí */
                    <>
                      <button
                        onClick={() => handleSimulateToDate(selectedDate)}
                        disabled={isSimulating}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-xs font-black uppercase tracking-wider text-black transition hover:brightness-110 shadow-[0_0_20px_rgba(6,182,212,0.3)] disabled:opacity-50"
                      >
                        <IconCalendar className="size-4" />
                        <span>Simular hasta este partido</span>
                      </button>

                      <Link
                        to="/formacion"
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-muted transition hover:text-white"
                      >
                        <IconFormation className="size-4" />
                        <span>Ajustar Once Titular</span>
                      </Link>
                    </>
                  )}
                </div>
              </div>
            ) : (
              /* Non-match day detail */
              <div className="mt-6 flex flex-col gap-4">
                <div className="rounded-2xl border border-white/5 bg-black/30 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
                    <span>🏋️</span>
                    <span>{selectedDate < gameDate ? "Actividad Realizada" : "Actividad del Plantel"}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    {selectedDate < gameDate
                      ? "Jornada de entrenamiento y recuperación física finalizada con éxito."
                      : "Sesión de entrenamiento planificada. Recuperación física para los titulares y trabajo táctico de desarrollo."}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/5 bg-black/30 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                    <span>🔎</span>
                    <span>Red de Ojeo y Juveniles</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Los ojeadores continúan sus misiones en búsqueda de promesas y perlas para el mercado.
                  </p>
                </div>

                {/* Only show advance buttons if date is strictly in the FUTURE */}
                {selectedDate > gameDate && (
                  <button
                    onClick={() => handleSimulateToDate(selectedDate)}
                    disabled={isSimulating}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-xs font-black uppercase tracking-wider text-black transition hover:brightness-110 shadow-[0_0_20px_rgba(6,182,212,0.3)] disabled:opacity-50"
                  >
                    <IconCalendar className="size-4" />
                    <span>Avanzar hasta el {formatShortDateEs(selectedDate)}</span>
                  </button>
                )}

                {selectedDate === gameDate && (
                  <button
                    onClick={handleSimulateToNextMatch}
                    disabled={isSimulating}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-xs font-black uppercase tracking-wider text-black transition hover:brightness-110 shadow-[0_0_20px_rgba(6,182,212,0.3)] disabled:opacity-50"
                  >
                    <span>⏩</span>
                    <span>Simular hasta el próximo partido</span>
                  </button>
                )}
              </div>
            )}

            {/* ── TRANSFER WINDOW WIDGET (FC26 EXACT REPLICA) ── */}
            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-faint">
                    {transferWindowInfo.title}
                  </div>
                  <div className="mt-0.5 font-num text-2xl font-black text-white">
                    {transferWindowInfo.days} Días
                  </div>
                </div>
                <div
                  className={`flex size-10 items-center justify-center rounded-xl border text-base font-bold ${
                    transferWindowInfo.isOpen
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                      : "border-white/10 bg-white/5 text-muted"
                  }`}
                >
                  {transferWindowInfo.isOpen ? "⚡" : "🔒"}
                </div>
              </div>
              <div className="mt-1 text-[11px] text-faint">
                {transferWindowInfo.subtext}
              </div>
            </div>
          </Card>
        </div>

        {/* ── RIGHT MAIN CALENDAR GRID ───────────────────────────── */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <Card className="overflow-hidden border border-white/10 bg-[#0b1220]/90 p-5 shadow-2xl backdrop-blur-xl">
            {/* Month Header in Grid */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-black uppercase tracking-wider text-white">
                  {activeMonth.name}
                </h2>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-muted">
                  {fixtures.fixtures.filter((f: Fixture) => {
                    if (!f.date) return false;
                    const [fy, fm] = f.date.split("-");
                    return parseInt(fy, 10) === activeMonth.year && parseInt(fm, 10) - 1 === activeMonth.month;
                  }).length} partidos programados
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSimulateToNextMatch}
                  disabled={isSimulating}
                  className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300 transition hover:bg-cyan-500/20"
                >
                  <span>⏩</span>
                  <span>Ir al próximo partido</span>
                </button>
              </div>
            </div>

            {/* Weekdays Header */}
            <div className="mt-4 grid grid-cols-7 gap-2 text-center text-[10px] font-black uppercase tracking-widest text-faint">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* 7-Columns Calendar Grid */}
            <div className="mt-2 grid grid-cols-7 gap-2">
              {calendarDays.map((day) => {
                const isCurrent = day.isToday;
                const isSelected = day.isSelected;
                const hasFixture = !!day.fixture;
                const f = day.fixture;

                // Competition color theme
                const isUcl = f?.comp?.toLowerCase().includes("champions") || f?.comp?.toLowerCase().includes("europea");
                const isCup = f?.comp?.toLowerCase().includes("coppa") || f?.comp?.toLowerCase().includes("cup") || f?.comp?.toLowerCase().includes("copa");
                const isHome = f?.home_team_id === userTeamId;

                const rivalTeamId = f ? (isHome ? f.away_team_id : f.home_team_id) : -1;
                const rivalName = f ? (isHome ? f.away_team : f.home_team) : "";

                return (
                  <div
                    key={day.dateStr}
                    onClick={() => setSelectedDate(day.dateStr)}
                    className={`group relative flex min-h-[96px] cursor-pointer flex-col justify-between rounded-xl border p-2 transition-all duration-200 ${
                      isSelected
                        ? "border-cyan-400 bg-cyan-950/40 ring-2 ring-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.35)] scale-[1.02] z-10"
                        : isCurrent
                          ? "border-emerald-400/80 bg-emerald-950/20 ring-1 ring-emerald-400/50 shadow-[0_0_15px_rgba(16,185,129,0.2)]"
                          : hasFixture
                            ? isUcl
                              ? "border-blue-500/40 bg-gradient-to-br from-blue-950/70 via-[#0d1b38] to-indigo-950/70 hover:border-blue-400"
                              : isCup
                                ? "border-emerald-500/40 bg-gradient-to-br from-emerald-950/70 via-[#0a241e] to-teal-950/70 hover:border-emerald-400"
                                : "border-purple-500/40 bg-gradient-to-br from-purple-950/60 via-[#1b122e] to-[#120d24] hover:border-purple-400"
                            : day.isCurrentMonth
                              ? "border-white/5 bg-[#0f172a]/40 hover:border-white/20 hover:bg-white/[0.04]"
                              : "border-transparent bg-black/20 opacity-30 hover:opacity-60"
                    }`}
                  >
                    {/* Top Row in Day Card: Day number & Markers */}
                    <div className="flex items-start justify-between">
                      <span
                        className={`font-num text-xs font-black ${
                          isCurrent
                            ? "text-emerald-400 font-extrabold scale-110"
                            : isSelected
                              ? "text-cyan-300 font-extrabold"
                              : day.isCurrentMonth
                                ? "text-white/80"
                                : "text-faint"
                        }`}
                      >
                        {day.dayNumber}
                      </span>

                      {isCurrent && (
                        <span className="rounded bg-emerald-400 px-1 py-0.2 text-[8px] font-black uppercase tracking-tight text-black">
                          HOY
                        </span>
                      )}

                      {day.isDeadlineDay && (
                        <span className="rounded bg-amber-400 px-1 py-0.2 text-[8px] font-black uppercase tracking-tight text-black animate-bounce" title="Cierre de Mercado">
                          DEADLINE
                        </span>
                      )}
                    </div>

                    {/* Middle / Bottom Content in Day Card */}
                    {hasFixture && f ? (
                      <div className="mt-1 flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-1">
                          <TeamCrest teamid={rivalTeamId} size="sm" fallback="" />
                          <div className="min-w-0 flex-1 truncate text-[10px] font-bold text-white group-hover:text-cyan-300">
                            {rivalName}
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[8px] font-extrabold uppercase tracking-tight">
                          <span
                            className={`rounded px-1 py-0.5 ${
                              isHome
                                ? "bg-white/10 text-cyan-300"
                                : "bg-white/10 text-muted"
                            }`}
                          >
                            {isHome ? "Home" : "Away"}
                          </span>

                          {f.completed ? (
                            <span
                              className={`rounded px-1.5 py-0.5 font-num font-bold ${
                                (isHome && (f.home_score ?? 0) > (f.away_score ?? 0)) ||
                                (!isHome && (f.away_score ?? 0) > (f.home_score ?? 0))
                                  ? "bg-good-soft text-good"
                                  : (f.home_score ?? 0) === (f.away_score ?? 0)
                                    ? "bg-warn-soft text-warn"
                                    : "bg-bad-soft text-bad"
                              }`}
                            >
                              {f.home_score}–{f.away_score}
                            </span>
                          ) : (
                            <span className="text-cyan-400 font-bold">
                              {isUcl ? "UCL" : isCup ? "COPA" : "LIGA"}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-auto text-[9px] text-faint opacity-0 group-hover:opacity-100 transition">
                        Entreno
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* ── BOTTOM GAMEPAD & SHORTCUTS BAR (FC 26 REPLICA) ──── */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#090f1c]/80 px-4 py-3 text-xs text-muted">
            <div className="flex items-center gap-4 text-[11px] font-medium">
              <span className="flex items-center gap-1.5">
                <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">Click</kbd>
                <span>Seleccionar Día</span>
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">⏩</kbd>
                <span>Simular hasta fecha</span>
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">▶</kbd>
                <span>Previa / Jugar</span>
              </span>
            </div>

            <div className="flex items-center gap-2 text-[10px] text-faint">
              <span>Temporada {meta.save?.season ?? 1}</span>
              <span>·</span>
              <span>FC Hub Connected</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── MODALS (STATS ONLY FOR PAST MATCHES) ──────────────── */}
      {showStatsFixture && (
        <MatchStatsModal
          fixture={showStatsFixture}
          userTeamId={userTeamId}
          onClose={() => setShowStatsFixture(null)}
        />
      )}
    </div>
  );
}

function formatFullDateEs(dStr: string): string {
  if (!dStr) return "";
  try {
    const [y, m, d] = dStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString("es-ES", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dStr;
  }
}

function formatShortDateEs(dStr: string): string {
  if (!dStr) return "";
  try {
    const [y, m, d] = dStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return dStr;
  }
}
