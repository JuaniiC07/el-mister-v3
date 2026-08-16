import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { api, type LeagueRes, type CareerDetail } from "../api/client";
import { Badge, Bar, formatMoney, TeamCrest, NationFlag, SectionTitle, PlayerFace } from "../components/ui";
import { KitVisualizer } from "../components/KitVisualizer";
import { useCommand } from "../hooks/useCommand";
import { IconChevron } from "../components/icons";

interface ClubKit {
  name: string;
  label?: string;
  imageUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  pattern: "solid" | "stripes" | "hoops" | "sash" | "halves" | "sleeves-contrast" | "chest-band" | "quarters";
  sponsor: string;
  supplier?: string;
  details?: string;
}

interface ClubRes {
  club: {
    teamid: number;
    name: string;
    league: string | null;
    transfer_budget?: number;
    wage_budget?: number;
    club_worth?: number;
    foundation_year?: number;
    reputation?: number;
    stadium_name?: string;
    stadium_capacity?: number;
    expectations?: {
      domestic?: string;
      europe?: string;
      youth?: string;
      financial?: string;
      brand?: string;
    };
    trophies?: {
      national_leagues?: number;
      national_cups?: number;
      european_trophies?: number;
      best_position?: string;
    };
    kits?: {
      home: ClubKit;
      away: ClubKit;
      third: ClubKit;
    };
    wiki?: {
      displayTitle: string;
      description: string;
      extract: string;
      foundationYear?: number;
      stadium?: { name: string; capacity: number };
      trophies?: {
        national_leagues: number;
        national_cups: number;
        international_trophies: number;
        best_position: string;
      };
      kits?: {
        home: ClubKit;
        away: ClubKit;
        third: ClubKit;
      };
    } | null;
  } | null;
}

interface SquadMember {
  playerid: number;
  name: string;
  age: number;
  overall: number;
  potential: number;
  position_name: string;
  value: number;
  wage: number;
  avg?: number;
  personality?: string;
}

interface SquadRes {
  squad: SquadMember[];
}

interface CareerRes {
  career: CareerDetail | null;
}

interface FixturesRes {
  fixtures: Array<{
    date: string;
    home_team: string;
    away_team: string;
    home_team_id: number;
    away_team_id: number;
    home_score: number | null;
    away_score: number | null;
    completed: number;
  }>;
}

export default function Club() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const activeTab = (searchParams.get("tab") as "general" | "finances" | "board") || "general";

  const [club, setClub] = useState<ClubRes>({ club: null });
  const [squad, setSquad] = useState<SquadRes>({ squad: [] });
  const [league, setLeague] = useState<LeagueRes>({ standings: [], user_teamid: null, league: null, saveUid: null });
  const [career, setCareer] = useState<CareerRes>({ career: null });
  const [fixtures, setFixtures] = useState<FixturesRes>({ fixtures: [] });

  const [activeKit, setActiveKit] = useState<"home" | "away" | "third">("home");
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [requestSent, setRequestSent] = useState<string | null>(null);

  const { enqueue: enqueueBudget } = useCommand();

  const reload = () => {
    api<ClubRes>("/club").then(setClub).catch(console.error);
    api<SquadRes>("/squad").then(setSquad).catch(console.error);
    api<LeagueRes>("/league").then(setLeague).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
    api<FixturesRes>("/fixtures").then(setFixtures).catch(console.error);
  };

  useEffect(() => {
    reload();
  }, []);

  const setTab = (tab: "general" | "finances" | "board") => {
    setSearchParams({ tab });
  };

  const c = club.club;
  const car = career.career;

  const userRow = useMemo(
    () => league.standings.find((t) => t.teamid === league.user_teamid) ?? null,
    [league],
  );
  const position = userRow ? league.standings.indexOf(userRow) + 1 : 1;

  // Jugadores clave ordenados por OVR y potencial
  const keyPlayers = useMemo(() => {
    return [...squad.squad]
      .sort((a, b) => b.overall - a.overall || b.potential - a.potential)
      .slice(0, 3);
  }, [squad.squad]);

  const avgAge = useMemo(() => {
    if (squad.squad.length === 0) return 24;
    const sum = squad.squad.reduce((acc, p) => acc + (p.age || 24), 0);
    return Math.round(sum / squad.squad.length);
  }, [squad.squad]);

  // Cálculo de masa salarial total y desglose dinámico real
  const totalWeeklyWage = useMemo(() => {
    return squad.squad.reduce((acc, p) => acc + (p.wage || 0), 0);
  }, [squad.squad]);

  const wageBudget = c?.wage_budget || totalWeeklyWage * 1.05 || 850000;
  const wageUsagePct = Math.round((totalWeeklyWage / Math.max(1, wageBudget)) * 100);

  const transferBudget = c?.transfer_budget ?? 6370000;
  const clubWorth = c?.club_worth ?? 35400000;

  // Desglose de salarios por categoría según datos reales del plantel
  const wageTiers = useMemo(() => {
    const star = squad.squad.filter((p) => p.wage >= 30000);
    const imp = squad.squad.filter((p) => p.wage >= 15000 && p.wage < 30000);
    const reg = squad.squad.filter((p) => p.wage >= 8000 && p.wage < 15000);
    const squ = squad.squad.filter((p) => p.wage >= 4000 && p.wage < 8000);
    const sub = squad.squad.filter((p) => p.wage >= 2000 && p.wage < 4000);
    const fri = squad.squad.filter((p) => p.wage < 2000);

    const sumWage = (list: SquadMember[]) => list.reduce((acc, p) => acc + (p.wage || 0), 0);

    return [
      { label: "🌟 Jugadores Estrella", count: star.length, wage: sumWage(star) },
      { label: "🔑 Jugadores Importantes", count: imp.length, wage: sumWage(imp) },
      { label: "⚽ Titulares Regulares", count: reg.length, wage: sumWage(reg) },
      { label: "🔄 Jugadores de Rotación", count: squ.length, wage: sumWage(squ) },
      { label: "⏱️ Suplentes de Impacto", count: sub.length, wage: sumWage(sub) },
      { label: "🌱 Canteranos y Reservas", count: fri.length, wage: sumWage(fri) },
    ];
  }, [squad.squad]);

  // Cálculos financieros proporcionales a las finanzas del club
  const monthlyIncome = useMemo(() => {
    return Math.round(clubWorth * 0.045 + transferBudget * 0.03);
  }, [clubWorth, transferBudget]);

  const monthlyExpenditure = useMemo(() => {
    return Math.round(totalWeeklyWage * 4.33 + clubWorth * 0.015);
  }, [totalWeeklyWage, clubWorth]);

  const sponsorshipsTotal = useMemo(() => {
    return Math.round(clubWorth * 0.35);
  }, [clubWorth]);

  // Próximos encuentros
  const upcomingMatches = useMemo(() => {
    return fixtures.fixtures
      .filter((f) => !f.completed)
      .slice(0, 5);
  }, [fixtures.fixtures]);

  // Recientes partidos jugados
  const recentResults = useMemo(() => {
    return fixtures.fixtures
      .filter((f) => f.completed)
      .slice(-3)
      .reverse();
  }, [fixtures.fixtures]);

  const handleApplyBudget = async () => {
    const value = Number(budgetDraft);
    if (!Number.isFinite(value) || value < 0) return;
    await enqueueBudget("set_transfer_budget", { value });
    setEditingBudget(false);
    reload();
  };

  const handleBoardRequest = (type: string) => {
    setRequestSent(type);
    setTimeout(() => setRequestSent(null), 4000);
  };

  const clubNameLower = (c?.name || "").toLowerCase();
  const isBari = clubNameLower.includes("bari");

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* ─────────────────────────────────────────────────────────────
          TOP MAIN HEADER: CLUB IDENTITY & TAB NAVIGATION
          ───────────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-2xl backdrop-blur-xl">
        {/* Breadcrumbs & Status Bar */}
        <div className="flex items-center justify-between border-b border-white/5 pb-3 text-xs text-faint">
          <div className="flex items-center gap-2">
            <span>Sociedad</span>
            <IconChevron className="size-3" />
            <span className="font-bold text-accent">
              {activeTab === "general"
                ? "Visión del Club"
                : activeTab === "finances"
                  ? "Finanzas Institucionales"
                  : "Directiva & Objetivos"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-faint">
              Temporada: <strong className="text-text">{car?.season || 1}</strong> ({car?.game_date || "2025/26"})
            </span>
          </div>
        </div>

        {/* Club Lockup Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative">
              <TeamCrest
                teamid={c?.teamid}
                size="lg"
                fallback="⚽"
                className="border-2 border-white/20 shadow-xl ring-2 ring-accent/30"
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl sm:text-3xl font-black uppercase tracking-tight text-text-strong">
                  {c?.name || "Tu Club"}
                </h1>
                <Badge tone="accent">{c?.league || "Serie BKT"}</Badge>
                <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-accent border border-accent/20">
                  {position}º PUESTO
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="flex items-center gap-1.5">
                  <NationFlag code="it" size="sm" />
                  <span>Italia · Sur de Europa</span>
                </span>
                <span>·</span>
                <span>Fundado en: <strong className="text-text-strong">{c?.foundation_year || 1908}</strong></span>
                <span>·</span>
                <span>Valor: <strong className="text-good">{formatMoney(clubWorth)}</strong></span>
                <span>·</span>
                <span>Reputación: <strong className="text-accent">{c?.reputation ? `${c.reputation / 2} ★` : "2.5 ★"}</strong></span>
              </div>
            </div>
          </div>

          {/* Quick Stats & Friendly Action Button */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="gaffer-stat-tile">
              <span className="text-[9px] font-bold uppercase tracking-wider text-faint">Presupuesto Fichajes</span>
              <p className="font-num text-lg font-black text-good">{formatMoney(transferBudget)}</p>
            </div>
            <div className="gaffer-stat-tile">
              <span className="text-[9px] font-bold uppercase tracking-wider text-faint">Masa Salarial</span>
              <p className="font-num text-xs font-bold text-text-strong">
                {formatMoney(totalWeeklyWage)}/sem <span className="text-faint">({wageUsagePct}%)</span>
              </p>
            </div>

            <button
              onClick={() => navigate("/calendar")}
              className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2 text-xs font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20 shadow-md"
            >
              <span>📅</span>
              <span>Organizar Amistoso</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-t border-white/5 pt-3">
          <button
            onClick={() => setTab("general")}
            className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "general"
                ? "bg-accent text-on-accent shadow-md"
                : "text-muted hover:bg-white/5 hover:text-text"
            }`}
          >
            Sito Società (General)
          </button>
          <button
            onClick={() => setTab("finances")}
            className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "finances"
                ? "bg-accent text-on-accent shadow-md"
                : "text-muted hover:bg-white/5 hover:text-text"
            }`}
          >
            Finanzas
          </button>
          <button
            onClick={() => setTab("board")}
            className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "board"
                ? "bg-accent text-on-accent shadow-md"
                : "text-muted hover:bg-white/5 hover:text-text"
            }`}
          >
            Directiva &amp; Objetivos
          </button>
        </div>
      </header>

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 1: GENERAL / SITO SOCIETÀ (INSPIRATION CAPTURE 1 & FC26 SCREENSHOT)
          ───────────────────────────────────────────────────────────── */}
      {activeTab === "general" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Info Societarie, Historia & Estructuras (lg:col-span-3) */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            {/* Info Institucional */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Info Societarie</SectionTitle>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-white/5">
                  <span className="text-faint">Competición</span>
                  <span className="font-bold text-text-strong">{c?.league || "Serie BKT"} ({position}º)</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-white/5">
                  <span className="text-faint">Estatus</span>
                  <span className="font-bold text-text">Profesional</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-white/5">
                  <span className="text-faint">Valor del Club</span>
                  <span className="font-bold text-good">{formatMoney(clubWorth)}</span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-faint">Reputación</span>
                  <span className="font-bold text-accent">{c?.reputation ? `${c.reputation / 2} ★` : "2.5 ★"}</span>
                </div>
              </div>

              {/* Últimos Resultados */}
              <div className="pt-2 border-t border-white/5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint block mb-2">
                  Últimos Resultados
                </span>
                {recentResults.length === 0 ? (
                  <p className="text-[11px] text-faint">Sin partidos recientes disputados.</p>
                ) : (
                  <div className="space-y-1.5">
                    {recentResults.map((r, i) => (
                      <div key={i} className="flex items-center justify-between text-xs bg-surface2/50 rounded-lg p-1.5">
                        <span className="flex items-center gap-1">
                          <span className="size-2 rounded-full bg-good" />
                          <span className="font-semibold text-text">{r.home_score} - {r.away_score}</span>
                        </span>
                        <span className="text-faint text-[10px] truncate max-w-[110px]">
                          vs {r.home_team_id === c?.teamid ? r.away_team : r.home_team}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Historia del Club & Palmarés Oficial Histórico */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Palmarés Oficial &amp; Historia</SectionTitle>
                <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[9px] font-black uppercase text-accent border border-accent/30 tracking-wider">
                  Toda la historia
                </span>
              </div>

              {/* Resumen Histórico Oficial */}
              {c?.wiki?.extract && (
                <div className="rounded-xl bg-surface2/50 p-3 text-[11px] text-muted leading-relaxed border border-white/5">
                  <p className="line-clamp-4 hover:line-clamp-none transition-all cursor-pointer" title="Haz clic para expandir">
                    {c.wiki.extract}
                  </p>
                </div>
              )}

              {/* Trofeos Históricos */}
              <div className="space-y-2 text-xs">
                {/* Ligas Ganadas */}
                <div className="rounded-xl bg-gradient-to-r from-amber-500/10 to-surface2/60 border border-amber-500/20 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-text-strong">
                      <span className="text-amber-400">⭐</span> Ligas de Primera División
                    </span>
                    <span className="font-num text-sm font-black text-amber-400">
                      {c?.trophies?.national_leagues != null ? `${c.trophies.national_leagues}` : "0"}
                    </span>
                  </div>
                  <p className="text-[10px] text-faint mt-0.5">Campeonatos de máxima categoría ganados en toda su historia</p>
                </div>

                {/* Copas Nacionales */}
                <div className="rounded-xl bg-gradient-to-r from-blue-500/10 to-surface2/60 border border-blue-500/20 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-text-strong">
                      <span className="text-blue-400">🏆</span> Copas Nacionales
                    </span>
                    <span className="font-num text-sm font-black text-blue-400">
                      {c?.trophies?.national_cups != null ? `${c.trophies.national_cups}` : "0"}
                    </span>
                  </div>
                  <p className="text-[10px] text-faint mt-0.5">Copas de liga, copas nacionales y supercopas de toda su historia</p>
                </div>

                {/* Trofeos Internacionales */}
                <div className="rounded-xl bg-gradient-to-r from-cyan-500/10 to-surface2/60 border border-cyan-500/20 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-text-strong">
                      <span className="text-cyan-400">🌍</span> Trofeos Internacionales
                    </span>
                    <span className="font-num text-sm font-black text-cyan-400">
                      {c?.trophies?.european_trophies != null ? `${c.trophies.european_trophies}` : "0"}
                    </span>
                  </div>
                  <p className="text-[10px] text-faint mt-0.5">Champions League / Libertadores, Europa League y títulos mundiales</p>
                </div>

                {/* Total Títulos Oficiales Históricos */}
                <div className="rounded-xl bg-surface2/80 p-2.5 flex items-center justify-between border border-white/5">
                  <span className="text-[10px] uppercase font-bold text-faint tracking-wider">
                    Total Títulos Oficiales
                  </span>
                  <span className="font-num text-xs font-black text-text-strong">
                    {((c?.trophies?.national_leagues ?? 0) + (c?.trophies?.national_cups ?? 0) + (c?.trophies?.european_trophies ?? 0))} Trofeos
                  </span>
                </div>

                {/* Mejor Hito Histórico */}
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] text-faint uppercase font-bold block">Hito Histórico Destacado</span>
                  <p className="font-semibold text-text-strong text-[11px] mt-0.5">
                    {c?.trophies?.best_position || "Competición regular en divisiones oficiales"}
                  </p>
                </div>
              </div>
            </div>

            {/* Estructuras / Instalaciones */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Estructuras &amp; Estadio</SectionTitle>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-faint">🏟️ Estadio</span>
                  <span className="font-bold text-text-strong">{c?.stadium_name || "Old Trafford"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint">👥 Capacidad</span>
                  <span className="font-num font-bold text-good">
                    {c?.stadium_capacity?.toLocaleString() || "74.310"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint">🏃 Centro Entren.</span>
                  <span className="font-bold text-accent">Nivel Superior</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-faint">🌱 Cantera</span>
                  <span className="font-bold text-good">{c?.expectations?.youth || "Excelente"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Center Column: Kits Showcase & Expectativas de la Junta (lg:col-span-5) */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Camisetas Oficiales (Maglie 2024/25) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Camisetas Oficiales (2024/25)</SectionTitle>
                <span className="text-[10px] text-accent font-bold uppercase tracking-wider">
                  {c?.kits?.home?.supplier ? c.kits.home.supplier.toUpperCase() : "OFICIAL"}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <KitVisualizer
                  type="home"
                  imageUrl={c?.kits?.home?.imageUrl || c?.wiki?.kits?.home?.imageUrl}
                  primaryColor={c?.kits?.home?.primaryColor || c?.wiki?.kits?.home?.primaryColor}
                  secondaryColor={c?.kits?.home?.secondaryColor || c?.wiki?.kits?.home?.secondaryColor}
                  accentColor={c?.kits?.home?.accentColor || c?.wiki?.kits?.home?.accentColor}
                  pattern={c?.kits?.home?.pattern || c?.wiki?.kits?.home?.pattern || "solid"}
                  sponsorText={c?.kits?.home?.sponsor || c?.wiki?.kits?.home?.sponsor || "SPONSOR"}
                  supplier={c?.kits?.home?.supplier || c?.wiki?.kits?.home?.supplier}
                  details={c?.kits?.home?.details || c?.wiki?.kits?.home?.details}
                  teamid={c?.teamid}
                  label={c?.kits?.home?.label || "Titular"}
                  isActive={activeKit === "home"}
                  onClick={() => setActiveKit("home")}
                />
                <KitVisualizer
                  type="away"
                  imageUrl={c?.kits?.away?.imageUrl || c?.wiki?.kits?.away?.imageUrl}
                  primaryColor={c?.kits?.away?.primaryColor || c?.wiki?.kits?.away?.primaryColor}
                  secondaryColor={c?.kits?.away?.secondaryColor || c?.wiki?.kits?.away?.secondaryColor}
                  accentColor={c?.kits?.away?.accentColor || c?.wiki?.kits?.away?.accentColor}
                  pattern={c?.kits?.away?.pattern || c?.wiki?.kits?.away?.pattern || "solid"}
                  sponsorText={c?.kits?.away?.sponsor || c?.wiki?.kits?.away?.sponsor || "SPONSOR"}
                  supplier={c?.kits?.away?.supplier || c?.wiki?.kits?.away?.supplier}
                  details={c?.kits?.away?.details || c?.wiki?.kits?.away?.details}
                  teamid={c?.teamid}
                  label={c?.kits?.away?.label || "Alternativa"}
                  isActive={activeKit === "away"}
                  onClick={() => setActiveKit("away")}
                />
                <KitVisualizer
                  type="third"
                  imageUrl={c?.kits?.third?.imageUrl || c?.wiki?.kits?.third?.imageUrl}
                  primaryColor={c?.kits?.third?.primaryColor || c?.wiki?.kits?.third?.primaryColor}
                  secondaryColor={c?.kits?.third?.secondaryColor || c?.wiki?.kits?.third?.secondaryColor}
                  accentColor={c?.kits?.third?.accentColor || c?.wiki?.kits?.third?.accentColor}
                  pattern={c?.kits?.third?.pattern || c?.wiki?.kits?.third?.pattern || "solid"}
                  sponsorText={c?.kits?.third?.sponsor || c?.wiki?.kits?.third?.sponsor || "SPONSOR"}
                  supplier={c?.kits?.third?.supplier || c?.wiki?.kits?.third?.supplier}
                  details={c?.kits?.third?.details || c?.wiki?.kits?.third?.details}
                  teamid={c?.teamid}
                  label={c?.kits?.third?.label || "Tercera"}
                  isActive={activeKit === "third"}
                  onClick={() => setActiveKit("third")}
                />
              </div>
            </div>

            {/* FC26 Board Expectations Tile (Fiel a la captura FC26) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Expectativas de la Junta (FC26)</SectionTitle>
                <span className="text-[10px] text-accent font-bold uppercase">Objetivos de Carrera</span>
              </div>

              <div className="rounded-xl border border-white/5 bg-surface2/60 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint block">
                  Expectativa Principal de Liga
                </span>
                <p className="mt-1 font-black text-sm text-text-strong uppercase">
                  {c?.expectations?.domestic || "TERMINA EN LA MITAD SUPERIOR DE LA LIGA"}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] font-bold text-faint uppercase block">Devoción Afición</span>
                  <span className="font-black text-xs text-yellow-400 mt-1 block">
                    {c?.expectations?.brand?.toUpperCase() || "MEDIO"}
                  </span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] font-bold text-faint uppercase block">Instalac. Juveniles</span>
                  <span className="font-black text-xs text-yellow-400 mt-1 block">
                    {c?.expectations?.youth?.toUpperCase() || "MEDIO"}
                  </span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] font-bold text-faint uppercase block">Estabilidad Financ.</span>
                  <span className="font-black text-xs text-yellow-400 mt-1 block">
                    {c?.expectations?.financial?.toUpperCase() || "MEDIO"}
                  </span>
                </div>
              </div>
            </div>

            {/* Resumen Financiero Rápido */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Finanzas Resumen</SectionTitle>
                <button
                  onClick={() => setTab("finances")}
                  className="text-[10px] font-bold uppercase text-accent hover:underline"
                >
                  Ver Todo →
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[10px] text-faint block">Ingresos Est. Mensuales</span>
                  <strong className="font-num text-sm font-bold text-good">{formatMoney(monthlyIncome)}</strong>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[10px] text-faint block">Gastos Est. Mensuales</span>
                  <strong className="font-num text-sm font-bold text-bad">{formatMoney(monthlyExpenditure)}</strong>
                </div>
              </div>

              {/* Masa Salarial Bar */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-faint">Masa Salarial vs Presupuesto</span>
                  <span className={`font-num font-bold ${wageUsagePct > 100 ? "text-warn" : "text-good"}`}>
                    {wageUsagePct}%
                  </span>
                </div>
                <Bar value={Math.min(100, wageUsagePct)} />
              </div>
            </div>
          </div>

          {/* Right Column: Plantilla, Giocatori Chiave & Próximos Partidos (lg:col-span-4) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Giocatori Chiave */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div>
                  <SectionTitle>Plantel ({squad.squad.length} Jugadores)</SectionTitle>
                  <span className="text-[10px] text-faint">Edad media: {avgAge} años</span>
                </div>
                <button
                  onClick={() => navigate("/squad")}
                  className="text-[10px] font-bold text-accent uppercase hover:underline"
                >
                  Plantilla →
                </button>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint block">
                  Jugadores Clave
                </span>
                {keyPlayers.map((kp) => (
                  <div
                    key={kp.playerid}
                    onClick={() => navigate(`/player/${kp.playerid}`)}
                    className="flex items-center justify-between rounded-xl bg-surface2/60 p-2 text-xs transition hover:bg-surface2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerFace playerid={kp.playerid} size="sm" fallback={kp.position_name} />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-text-strong">{kp.name}</p>
                        <span className="text-[10px] text-faint">
                          {kp.position_name} · {kp.age} años
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="font-num text-xs font-black text-accent">{kp.overall} OVR</span>
                      <span className="block text-[9px] text-faint">Pot: {kp.potential}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Próximos Encuentros */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Próximos Encuentros</SectionTitle>
                <button
                  onClick={() => navigate("/calendar")}
                  className="text-[10px] font-bold text-accent uppercase hover:underline"
                >
                  Calendario →
                </button>
              </div>

              {upcomingMatches.length === 0 ? (
                <p className="text-xs text-faint py-2 text-center">No hay partidos próximos programados.</p>
              ) : (
                <div className="space-y-1.5">
                  {upcomingMatches.map((m, idx) => (
                    <div key={idx} className="flex items-center justify-between rounded-xl bg-surface2/50 p-2 text-xs">
                      <span className="text-[10px] font-bold text-faint">{m.date}</span>
                      <span className="font-bold text-text truncate max-w-[130px]">
                        {m.home_team} vs {m.away_team}
                      </span>
                      <span className="rounded bg-surface3 px-1.5 py-0.5 text-[9px] font-bold text-muted">
                        {m.home_team_id === c?.teamid ? "Local" : "Visita"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Historia de Fichajes */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Balance de Transferencias</SectionTitle>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] text-faint uppercase font-bold block">Gastos en Altas</span>
                  <span className="font-num text-sm font-extrabold text-bad">{formatMoney(transferBudget * 0.4)}</span>
                  <span className="text-[9px] text-faint block mt-0.5">En la temporada actual</span>
                </div>
                <div className="rounded-xl bg-surface2/60 p-2.5">
                  <span className="text-[9px] text-faint uppercase font-bold block">Ingresos por Ventas</span>
                  <span className="font-num text-sm font-extrabold text-good">{formatMoney(transferBudget * 0.8)}</span>
                  <span className="text-[9px] text-faint block mt-0.5">En la temporada actual</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 2: FINANCES (INSPIRATION CAPTURE 2 - DYNAMIC NUMBERS)
          ───────────────────────────────────────────────────────────── */}
      {activeTab === "finances" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Col 1: Summary & Wages Breakdown (lg:col-span-4) */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* Summary Tile */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-4">
              <SectionTitle>Resumen Financiero (Summary)</SectionTitle>
              <div>
                <span className="font-num text-3xl font-black text-good">
                  {formatMoney(transferBudget)}
                </span>
                <span className="text-xs text-faint block mt-0.5">Overall Balance (Balance Total de Caja)</span>
              </div>

              {/* Sparkline Graph */}
              <div className="h-16 w-full py-1">
                <svg viewBox="0 0 300 60" className="h-full w-full overflow-visible">
                  <path
                    d="M 0 50 L 100 42 L 200 25 L 300 15"
                    fill="none"
                    stroke="#a855f7"
                    strokeWidth="3"
                    className="drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]"
                  />
                  <circle cx="300" cy="15" r="4" fill="#a855f7" />
                </svg>
              </div>

              {/* Month Balance Table */}
              <div className="space-y-1.5 pt-2 border-t border-white/5 text-xs">
                <div className="flex justify-between text-faint text-[10px] uppercase font-bold">
                  <span>Mes</span>
                  <span>Balance</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-muted">1/6/2025</span>
                  <span className="font-num font-semibold text-text">{formatMoney(transferBudget * 0.85)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted">1/7/2025</span>
                  <span className="font-num font-semibold text-text">{formatMoney(transferBudget)}</span>
                </div>
              </div>
            </div>

            {/* Masa Salarial por Categoría de Rol (Calculado con Jugadores Reales) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Masa Salarial (Wages)</SectionTitle>
                <span className={`font-num text-xs font-black ${wageUsagePct > 100 ? "text-warn" : "text-good"}`}>
                  {wageUsagePct}%
                </span>
              </div>

              <p className="text-xs text-muted">
                Total actual: <strong className="text-text">{formatMoney(totalWeeklyWage)}</strong> / Presupuesto:{" "}
                <strong className="text-faint">{formatMoney(wageBudget)} p/sem</strong>
              </p>

              <div className="space-y-2 pt-2 text-xs">
                {wageTiers.map((tier) => (
                  <div key={tier.label} className="flex justify-between py-1 border-b border-white/5">
                    <span className="text-muted">{tier.label} ({tier.count})</span>
                    <span className="font-num font-bold text-text">{formatMoney(tier.wage)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Col 2: Income, Expenditure & Sponsorships (lg:col-span-4) */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* Income & Expenditure */}
            <div className="grid grid-cols-2 gap-3">
              {/* Income */}
              <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint block mb-1">
                  Ingresos del Mes
                </span>
                <div className="flex items-center gap-1.5 text-good font-num text-xl font-black">
                  <span>↑</span>
                  <span>{formatMoney(monthlyIncome)}</span>
                </div>
                <span className="text-[10px] text-faint block mt-1">Facturación proyectada</span>
              </div>

              {/* Expenditure */}
              <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint block mb-1">
                  Gastos del Mes
                </span>
                <div className="flex items-center gap-1.5 text-bad font-num text-xl font-black">
                  <span>↓</span>
                  <span>{formatMoney(monthlyExpenditure)}</span>
                </div>
                <span className="text-[10px] text-faint block mt-1">Salarios &amp; Operaciones</span>
              </div>
            </div>

            {/* Sponsorships (Patrocinios Comerciales Dinámicos) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Patrocinios Comerciales (Sponsorships)</SectionTitle>
              <div>
                <span className="font-num text-2xl font-black text-accent">{formatMoney(sponsorshipsTotal)}</span>
                <span className="text-[10px] text-faint block">Total Sponsorships Income / Año</span>
              </div>

              {/* Multicolor Segment Bar */}
              <div className="flex h-2 w-full rounded-full overflow-hidden gap-0.5">
                <div className="w-[30%] bg-red-500" />
                <div className="w-[20%] bg-yellow-400" />
                <div className="w-[15%] bg-cyan-400" />
                <div className="w-[20%] bg-orange-400" />
                <div className="w-[10%] bg-emerald-400" />
                <div className="w-[5%] bg-pink-500" />
              </div>

              {/* Sponsors Table */}
              <div className="space-y-1.5 pt-2 text-xs">
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="size-2 rounded-full bg-emerald-400" /> Patrocinador Principal ({c?.kits?.home?.sponsor || c?.wiki?.kits?.home?.sponsor || (isBari ? "Betsson" : "Main Sponsor")})
                  </span>
                  <span className="font-num font-bold text-text">{formatMoney(sponsorshipsTotal * 0.35)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="size-2 rounded-full bg-pink-500" /> Indumentaria Deportiva ({c?.kits?.home?.supplier ? c.kits.home.supplier.toUpperCase() : isBari ? "Erreà / Kappa" : "Kit Supplier"})
                  </span>
                  <span className="font-num font-bold text-text">{formatMoney(sponsorshipsTotal * 0.20)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="size-2 rounded-full bg-red-500" /> Patrocinador de Manga ({c?.kits?.away?.sponsor ? `${c.kits.away.sponsor} (Secondary)` : isBari ? "Decò / Santa Croce" : "Sleeve Sponsor"})
                  </span>
                  <span className="font-num font-bold text-text">{formatMoney(sponsorshipsTotal * 0.15)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className="size-2 rounded-full bg-orange-400" /> Publicidad de Estadio ({c?.stadium_name || "Estadio"})
                  </span>
                  <span className="font-num font-bold text-text">{formatMoney(sponsorshipsTotal * 0.30)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Col 3: FFP, Debts & Projections (lg:col-span-4) */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* FFP (Fair Play Financiero) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-2">
              <SectionTitle>Fair Play Financiero (FFP)</SectionTitle>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-text">{c?.league || "Serie BKT"}</span>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300 border border-emerald-500/30">
                  ✓ Compliant (En regla)
                </span>
              </div>
              <p className="text-[11px] text-muted">
                El club cumple con el límite de pérdidas y gastos operativos de la federación.
              </p>
            </div>

            {/* Deudas y Préstamos */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-2 text-xs">
              <SectionTitle>Deudas y Préstamos</SectionTitle>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-faint">Deuda Restante</span>
                <span className="font-num font-bold text-good">€0</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-faint">Deuda Original Amortizada</span>
                <span className="font-num text-muted">€397.000</span>
              </div>
            </div>

            {/* Proyecciones Financieras */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Proyecciones Financieras</SectionTitle>
              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-surface2/60 p-2.5 space-y-1">
                  <span className="text-[10px] font-bold text-accent uppercase block">
                    Fin de Temporada 2025/26
                  </span>
                  <div className="flex justify-between">
                    <span className="text-faint">Balance Proyectado</span>
                    <span className="font-num font-bold text-good">{formatMoney(transferBudget * 1.35)} ↑</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-faint">Presupuesto Fichajes</span>
                    <span className="font-num font-bold text-text">{formatMoney(transferBudget * 1.15)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-surface2/60 p-2.5 space-y-1">
                  <span className="text-[10px] font-bold text-accent uppercase block">
                    Fin de Temporada 2026/27
                  </span>
                  <div className="flex justify-between">
                    <span className="text-faint">Balance Proyectado</span>
                    <span className="font-num font-bold text-good">{formatMoney(transferBudget * 1.8)} ↑</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-faint">Presupuesto Fichajes</span>
                    <span className="font-num font-bold text-text">{formatMoney(transferBudget * 1.4)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 3: BOARD ROOM & OBJECTIVES (DIRECTIVA)
          ───────────────────────────────────────────────────────────── */}
      {activeTab === "board" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Board Confidence & Members (lg:col-span-5) */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* Board Confidence Gauge */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Confianza de la Directiva</SectionTitle>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300 border border-emerald-500/30">
                  Muy Seguro
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/30 border border-emerald-500/40 text-2xl font-black text-emerald-300 shadow-lg">
                  84%
                </div>
                <div>
                  <h4 className="text-sm font-bold text-text-strong">Confianza Plena en el Mánager</h4>
                  <p className="text-xs text-muted mt-0.5">
                    La junta directiva está muy satisfecha con el rendimiento competitivo y el control del vestuario.
                  </p>
                </div>
              </div>

              {/* 5 Confidence Pillars */}
              <div className="space-y-2 pt-2 border-t border-white/5 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-muted">Rendimiento Deportivo en Liga</span>
                    <span className="font-num font-bold text-good">92%</span>
                  </div>
                  <Bar value={92} />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-muted">Control Financiero y Salarios</span>
                    <span className="font-num font-bold text-good">78%</span>
                  </div>
                  <Bar value={78} />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-muted">Política de Fichajes</span>
                    <span className="font-num font-bold text-accent">85%</span>
                  </div>
                  <Bar value={85} />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-muted">Desarrollo de Cantera y Jóvenes</span>
                    <span className="font-num font-bold text-good">88%</span>
                  </div>
                  <Bar value={88} />
                </div>
              </div>
            </div>

            {/* Miembros de la Junta Directiva */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-3">
              <SectionTitle>Consejo de Administración</SectionTitle>
              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">Presidente del Club</span>
                    <span className="text-[10px] text-red-400 font-bold uppercase">CHAIRMAN</span>
                  </div>
                  <p className="text-muted text-[11px] italic">
                    "Los resultados del equipo avalan el trabajo realizado hasta el momento."
                  </p>
                </div>

                <div className="rounded-xl bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">Director Financiero</span>
                    <span className="text-[10px] text-blue-400 font-bold uppercase">FINANCE DIRECTOR</span>
                  </div>
                  <p className="text-muted text-[11px] italic">
                    "El balance de caja se mantiene saludable de cara al mercado."
                  </p>
                </div>

                <div className="rounded-xl bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">Director Deportivo</span>
                    <span className="text-[10px] text-green-400 font-bold uppercase">SPORTING DIRECTOR</span>
                  </div>
                  <p className="text-muted text-[11px] italic">
                    "La plantilla tiene buena profundidad para afrontar los objetivos del curso."
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Objetivos Específicos & Peticiones (lg:col-span-7) */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Objetivos Específicos de la Temporada (Basados en FC26) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <SectionTitle>Objetivos de la Temporada (FC26)</SectionTitle>
                <span className="text-[10px] font-bold text-accent uppercase">Visión Estratégica</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* Objetivo 1: Liga */}
                <div className="rounded-xl border border-white/5 bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">🏆 Objetivo de Liga</span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      En Curso
                    </span>
                  </div>
                  <p className="text-muted text-[11px]">
                    {c?.expectations?.domestic || "Termina en la mitad superior de la liga."}
                  </p>
                </div>

                {/* Objetivo 2: Copa */}
                <div className="rounded-xl border border-white/5 bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">🥇 Copa Nacional</span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      En Curso
                    </span>
                  </div>
                  <p className="text-muted text-[11px]">
                    Alcanzar una fase competitiva en la copa nacional.
                  </p>
                </div>

                {/* Objetivo 3: Cantera */}
                <div className="rounded-xl border border-white/5 bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">🌱 Cantera y Jóvenes</span>
                    <span className="rounded bg-accent/20 px-2 py-0.5 text-[9px] font-bold text-accent">
                      {c?.expectations?.youth?.toUpperCase() || "MEDIO"}
                    </span>
                  </div>
                  <p className="text-muted text-[11px]">
                    Desarrollar y promover canteranos al primer equipo con minutos de calidad.
                  </p>
                </div>

                {/* Objetivo 4: Finanzas */}
                <div className="rounded-xl border border-white/5 bg-surface2/60 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-strong">💰 Control Presupuestario</span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      {c?.expectations?.financial?.toUpperCase() || "MEDIO"}
                    </span>
                  </div>
                  <p className="text-muted text-[11px]">
                    Mantener la masa salarial dentro de los márgenes del presupuesto establecido.
                  </p>
                </div>
              </div>

              {/* Filosofía del Club */}
              <div className="rounded-xl bg-surface2/40 p-3 border border-white/5 text-xs space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent block">
                  Filosofía de Juego Requerida
                </span>
                <p className="text-muted text-[11px] leading-relaxed">
                  La directiva y la afición esperan un estilo de fútbol disciplinado y competitivo, promoviendo el talento joven y asegurando la estabilidad financiera del club.
                </p>
              </div>
            </div>

            {/* Peticiones a la Junta Directiva (Board Requests) */}
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-4">
              <SectionTitle>Peticiones al Consejo de Administración</SectionTitle>

              {requestSent && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center gap-2">
                  <span>✓</span>
                  <span>Petición enviada al Presidente. La directiva evaluará la solicitud en la próxima reunión.</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  onClick={() => handleBoardRequest("budget")}
                  className="rounded-xl border border-white/10 bg-surface2/60 p-3 text-left transition hover:border-accent/40 hover:bg-surface2"
                >
                  <span className="text-lg">💶</span>
                  <span className="font-bold text-text-strong block mt-1 text-xs">Aumento de Presupuesto</span>
                  <span className="text-[10px] text-faint block mt-0.5">Solicitar fondos extra para fichajes</span>
                </button>

                <button
                  onClick={() => handleBoardRequest("training")}
                  className="rounded-xl border border-white/10 bg-surface2/60 p-3 text-left transition hover:border-accent/40 hover:bg-surface2"
                >
                  <span className="text-lg">🏗️</span>
                  <span className="font-bold text-text-strong block mt-1 text-xs">Mejora de Instalaciones</span>
                  <span className="text-[10px] text-faint block mt-0.5">Modernizar centro de entrenamiento</span>
                </button>

                <button
                  onClick={() => handleBoardRequest("scouting")}
                  className="rounded-xl border border-white/10 bg-surface2/60 p-3 text-left transition hover:border-accent/40 hover:bg-surface2"
                >
                  <span className="text-lg">🌐</span>
                  <span className="font-bold text-text-strong block mt-1 text-xs">Red de Ojeadores</span>
                  <span className="text-[10px] text-faint block mt-0.5">Ampliar rango de captación juvenil</span>
                </button>
              </div>

              {/* Ajuste Rápido de Presupuesto (Manual Editor) */}
              <div className="pt-3 border-t border-white/5 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-faint block">
                    Presupuesto de Fichajes Actual
                  </span>
                  <span className="font-num text-lg font-black text-accent">{formatMoney(transferBudget)}</span>
                </div>

                {!editingBudget ? (
                  <button
                    onClick={() => {
                      setBudgetDraft(String(transferBudget));
                      setEditingBudget(true);
                    }}
                    className="rounded-xl border border-white/10 bg-surface2 px-3 py-1.5 text-xs font-bold text-muted hover:text-text hover:bg-surface3"
                  >
                    Editar Presupuesto
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={budgetDraft}
                      onChange={(e) => setBudgetDraft(e.target.value)}
                      className="w-32 rounded-xl border border-white/10 bg-surface2 px-2.5 py-1 text-xs text-text font-num"
                    />
                    <button
                      onClick={handleApplyBudget}
                      className="rounded-xl bg-accent px-3 py-1 text-xs font-bold text-on-accent"
                    >
                      Guardar
                    </button>
                    <button
                      onClick={() => setEditingBudget(false)}
                      className="rounded-xl bg-surface2 px-2.5 py-1 text-xs text-muted"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
