import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  api,
  listScoutedMarket,
  listWorldMarket,
  listNegotiations,
  startNegotiationSessionApi,
  getContractsOverview,
  getShortlist,
  getShortlistIds,
  toggleShortlistApi,
  type ScoutedMarketPlayer,
  type TransfersRes,
  type SquadPlayer,
  type ClubFull,
  type EventItem,
  type Negotiation,
  type WorldMarketPlayer,
  type ContractsOverviewRes,
  type ShortlistPlayer,
} from "../api/client";
import {
  Card,
  OvrPill,
  Badge,
  PlayerFace,
  NationFlag,
  CmdFeedback,
  formatMoney,
} from "../components/ui";
import { IconInbox } from "../components/icons";
import { RemoteChatModal } from "../components/RemoteChatModal";

const FILTERS = ["ALL", "PO", "DEF", "MED", "DEL"] as const;

const REGIONS = [
  "Europe",
  "South America",
  "North/Central America",
  "Africa",
  "Asia",
  "Oceania",
] as const;

function groupOf(p: { position: number | null }): string {
  const pos = Number(p.position);
  if (pos === 0) return "PO";
  if (pos >= 1 && pos <= 7) return "DEF";
  if (pos >= 8 && pos <= 18) return "MED";
  if (pos >= 19 && pos <= 26) return "DEL";
  return "SUB";
}

type Tab = "market" | "shortlist" | "contracts" | "negotiations" | "offers";

export default function Market() {
  const [players, setPlayers] = useState<ScoutedMarketPlayer[]>([]);
  const [transfers, setTransfers] = useState<TransfersRes>({ transfers: [], saveUid: null });
  const [squad, setSquad] = useState<SquadPlayer[]>([]);
  const [contractsData, setContractsData] = useState<ContractsOverviewRes | null>(null);
  const [club, setClub] = useState<ClubFull | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [activeNegs, setActiveNegs] = useState<Negotiation[]>([]);
  const [shortlist, setShortlist] = useState<ShortlistPlayer[]>([]);
  const [shortlistIds, setShortlistIds] = useState<Set<number>>(new Set());
  const [tab, setTab] = useState<Tab>("market");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [region, setRegion] = useState<string>("ALL");
  const [maxAge, setMaxAge] = useState(35);
  const [subTab, setSubTab] = useState<"wk" | "fa" | "all">("wk");

  // Remote Chat Modal state
  const [selectedNegotiation, setSelectedNegotiation] = useState<Negotiation | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionFb, setActionFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });

  // Sorting states
  const [worldSort, setWorldSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "overall", dir: "desc" });
  const [scoutedSort, setScoutedSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "overall", dir: "desc" });
  const [shortlistSort, setShortlistSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "overall", dir: "desc" });
  const [contractsSort, setContractsSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "contract_end", dir: "asc" });
  const [contractsFilter, setContractsFilter] = useState<"all" | "6m" | "1y">("all");

  // World market state
  const [worldPlayers, setWorldPlayers] = useState<WorldMarketPlayer[]>([]);
  const [worldLoading, setWorldLoading] = useState(false);
  const [worldSearch, setWorldSearch] = useState("");
  const [worldTeam, setWorldTeam] = useState("");
  const [worldPos, setWorldPos] = useState("");
  const [worldMinOvr, setWorldMinOvr] = useState(0);

  const handleWorldSort = (field: string) => {
    setWorldSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "potential", "age", "value"].includes(field) ? "desc" : "asc",
    }));
  };

  const handleScoutedSort = (field: string) => {
    setScoutedSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "potential", "age", "value"].includes(field) ? "desc" : "asc",
    }));
  };

  const handleShortlistSort = (field: string) => {
    setShortlistSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "potential", "age", "value", "transfer_fee"].includes(field) ? "desc" : "asc",
    }));
  };

  const handleContractsSort = (field: string) => {
    setContractsSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "wage", "value", "age"].includes(field) ? "desc" : "asc",
    }));
  };

  const handleToggleShortlist = async (playerid: number, kind = "team") => {
    setShortlistIds((prev) => {
      const next = new Set(prev);
      if (next.has(playerid)) next.delete(playerid);
      else next.add(playerid);
      return next;
    });
    try {
      const res = await toggleShortlistApi(playerid, kind);
      setActionFb({
        kind: res.in_shortlist ? "ok" : "idle",
        text: res.in_shortlist ? "⭐ Jugador añadido a tu Preselección" : "Jugador quitado de la Preselección",
      });
      setTimeout(() => setActionFb({ kind: "idle", text: "" }), 3000);
      getShortlist().then((r) => setShortlist(r.players)).catch(console.error);
      getShortlistIds().then((r) => setShortlistIds(new Set(r.ids))).catch(console.error);
    } catch (e) {
      console.error("Error al alternar preselección:", e);
    }
  };

  const load = () => {
    listScoutedMarket().then((r) => setPlayers(r.players)).catch(console.error);
    api<TransfersRes>("/transfers").then(setTransfers).catch(console.error);
    api<{ club: ClubFull | null }>("/club")
      .then((r) => setClub(r.club))
      .catch(console.error);
    api<{ squad: SquadPlayer[] }>("/squad")
      .then((r) => setSquad(r.squad))
      .catch(console.error);
    api<{ events: EventItem[] }>("/events")
      .then((r) => setEvents(r.events))
      .catch(console.error);
    listNegotiations()
      .then((r) => setActiveNegs(r.negotiations))
      .catch(console.error);
    getContractsOverview()
      .then(setContractsData)
      .catch(console.error);
    getShortlist()
      .then((r) => setShortlist(r.players))
      .catch(console.error);
    getShortlistIds()
      .then((r) => setShortlistIds(new Set(r.ids)))
      .catch(console.error);
  };

  useEffect(load, []);

  // Load world market when "all" sub-tab is active
  useEffect(() => {
    if (subTab !== "all") return;
    let alive = true;
    setWorldLoading(true);
    const q: { q?: string; team?: string; pos?: string; minOvr?: number; limit?: number } = { limit: 200 };
    if (worldSearch) q.q = worldSearch;
    if (worldTeam) q.team = worldTeam;
    if (worldPos) q.pos = worldPos;
    if (worldMinOvr > 0) q.minOvr = worldMinOvr;
    listWorldMarket(q)
      .then((r) => {
        if (alive) {
          setWorldPlayers(r.players);
        }
      })
      .catch(console.error)
      .finally(() => { if (alive) setWorldLoading(false); });
    return () => { alive = false; };
  }, [subTab, worldSearch, worldTeam, worldPos, worldMinOvr]);

  const pool: ScoutedMarketPlayer[] = subTab === "wk"
    ? players.filter((p) => p.kind === "wonderkid")
    : players.filter((p) => p.kind === "free_agent");

  const filtered = useMemo(() => {
    return pool
      .filter((p) => {
        const group = groupOf(p);
        if (filter !== "ALL" && group !== filter) return false;
        if (region !== "ALL" && p.nationality != null && regionOf(p) !== region) return false;
        if (p.age > maxAge) return false;
        return true;
      });
  }, [pool, filter, region, maxAge]);

  const sortedWorldPlayers = useMemo(() => {
    return [...worldPlayers].sort((a, b) => {
      let cmp = 0;
      if (worldSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
      else if (worldSort.field === "potential") cmp = (a.potential ?? 0) - (b.potential ?? 0);
      else if (worldSort.field === "name") cmp = a.name.localeCompare(b.name);
      else if (worldSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
      else if (worldSort.field === "position") cmp = (a.position ?? 0) - (b.position ?? 0);
      else if (worldSort.field === "team_name") cmp = (a.team_name ?? "").localeCompare(b.team_name ?? "");
      else if (worldSort.field === "value") cmp = (a.value_exact ?? a.value_est ?? 0) - (b.value_exact ?? b.value_est ?? 0);
      return worldSort.dir === "asc" ? cmp : -cmp;
    });
  }, [worldPlayers, worldSort]);

  const sortedScoutedPlayers = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (scoutedSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
      else if (scoutedSort.field === "potential") cmp = (a.potential ?? 0) - (b.potential ?? 0);
      else if (scoutedSort.field === "name") cmp = a.name.localeCompare(b.name);
      else if (scoutedSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
      else if (scoutedSort.field === "position") cmp = (a.position ?? 0) - (b.position ?? 0);
      else if (scoutedSort.field === "knowledge") cmp = (a.knowledge ?? 0) - (b.knowledge ?? 0);
      else if (scoutedSort.field === "value") cmp = (a.value_exact ?? a.value_est ?? 0) - (b.value_exact ?? b.value_est ?? 0);
      return scoutedSort.dir === "asc" ? cmp : -cmp;
    });
  }, [filtered, scoutedSort]);

  const sortedShortlist = useMemo(() => {
    return [...shortlist].sort((a, b) => {
      let cmp = 0;
      if (shortlistSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
      else if (shortlistSort.field === "potential") cmp = (a.potential ?? 0) - (b.potential ?? 0);
      else if (shortlistSort.field === "name") cmp = a.name.localeCompare(b.name);
      else if (shortlistSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
      else if (shortlistSort.field === "position") cmp = (a.position ?? 0) - (b.position ?? 0);
      else if (shortlistSort.field === "value") cmp = (a.value ?? 0) - (b.value ?? 0);
      else if (shortlistSort.field === "transfer_fee") cmp = (a.transfer_fee ?? 0) - (b.transfer_fee ?? 0);
      return shortlistSort.dir === "asc" ? cmp : -cmp;
    });
  }, [shortlist, shortlistSort]);

  const sortedContractsSquad = useMemo(() => {
    let list = squad;
    if (contractsFilter === "6m") {
      list = list.filter((p) => {
        if (!p.contract_end) return false;
        const d = new Date(String(p.contract_end));
        const now = new Date();
        const diff = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
        return diff <= 6;
      });
    } else if (contractsFilter === "1y") {
      list = list.filter((p) => {
        if (!p.contract_end) return false;
        const d = new Date(String(p.contract_end));
        const now = new Date();
        const diff = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
        return diff > 6 && diff <= 12;
      });
    }

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (contractsSort.field === "contract_end") cmp = (a.contract_end ?? "").localeCompare(b.contract_end ?? "");
      else if (contractsSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
      else if (contractsSort.field === "name") cmp = a.name.localeCompare(b.name);
      else if (contractsSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
      else if (contractsSort.field === "position") cmp = (a.position ?? 0) - (b.position ?? 0);
      else if (contractsSort.field === "wage") cmp = (a.wage ?? 0) - (b.wage ?? 0);
      else if (contractsSort.field === "value") cmp = (a.value ?? 0) - (b.value ?? 0);
      return contractsSort.dir === "asc" ? cmp : -cmp;
    });
  }, [squad, contractsSort, contractsFilter]);

  const offers = events.filter((e) => e.kind === "offer" && e.status === "open");
  const squadValue = squad.reduce((acc, p) => acc + (p.value ?? 0), 0);
  const openNegotiations = activeNegs.filter((n) => n.status === "open");

  const startNegotiationModal = async (
    kind: "signing" | "renewal" | "incoming",
    playerId: number,
    playerKind?: string,
  ) => {
    setActionFb({ kind: "busy", text: "Conectando con el representante…" });
    try {
      const res = await startNegotiationSessionApi(kind, playerId, playerKind);
      setSelectedNegotiation(res.negotiation);
      setIsModalOpen(true);
      setActionFb({ kind: "ok", text: "Chat abierto con el representante." });
      // Refresh active negotiations list
      listNegotiations().then((r) => setActiveNegs(r.negotiations)).catch(console.error);
    } catch (e) {
      setActionFb({ kind: "error", text: `No se pudo abrir el chat: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  const resumeNegotiation = (neg: Negotiation) => {
    setSelectedNegotiation(neg);
    setIsModalOpen(true);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* ── Header: Presupuestos y finanzas ───────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-white/5 bg-surface px-6 py-4 shadow-sm">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold uppercase tracking-tight text-text">Transferencias y Contratos</h1>
          <span className="text-sm text-muted">Gestión de mercado y negociaciones</span>
        </div>
        <div className="flex items-center gap-6 sm:gap-8">
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Presupuesto Traspasos</div>
            <div className="font-num mt-0.5 text-xl font-bold text-accent">
              {formatMoney(club?.transfer_budget)}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Masa Salarial</div>
            <div className="font-num mt-0.5 text-xl font-bold text-text-strong">
              {formatMoney(club?.wage_budget)}<span className="text-xs text-faint">/sem</span>
            </div>
          </div>
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Valor del Plantel</div>
            <div className="font-num mt-0.5 text-xl font-bold text-text-strong">
              {squadValue > 0 ? formatMoney(squadValue) : "—"}
            </div>
          </div>
        </div>
      </div>

      {actionFb.text && (
        <CmdFeedback kind={actionFb.kind} text={actionFb.text} />
      )}

      {/* ── Tabs Principales ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 pb-2">
        <TabBtn active={tab === "market"} onClick={() => setTab("market")} count={players.length}>
          🌐 Mercado Mundial
        </TabBtn>
        <TabBtn
          active={tab === "shortlist"}
          onClick={() => setTab("shortlist")}
          count={shortlist.length}
          highlight={shortlist.length > 0}
        >
          ⭐ Preselección
        </TabBtn>
        <TabBtn active={tab === "contracts"} onClick={() => setTab("contracts")} count={squad.length}>
          📋 Contratos del Plantel
        </TabBtn>
        <TabBtn
          active={tab === "negotiations"}
          onClick={() => setTab("negotiations")}
          count={openNegotiations.length}
          highlight={openNegotiations.length > 0}
        >
          💬 Negociaciones Activas
        </TabBtn>
        <TabBtn
          active={tab === "offers"}
          onClick={() => setTab("offers")}
          count={offers.length}
          highlight={offers.length > 0}
        >
          📜 Ofertas e Historial
        </TabBtn>
      </div>

      {/* ══ 1. PESTAÑA MERCADO MUNDIAL ══ */}
      {tab === "market" && (
        <>
          {/* Sub-tabs + filtros */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-2">
              <button
                onClick={() => setSubTab("wk")}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                  subTab === "wk"
                    ? "bg-accent text-on-accent shadow-sm"
                    : "border border-white/10 bg-surface text-muted hover:border-accent/40 hover:text-text"
                }`}
              >
                Wonderkids · {players.filter((p) => p.kind === "wonderkid").length}
              </button>
              <button
                onClick={() => setSubTab("fa")}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                  subTab === "fa"
                    ? "bg-accent text-on-accent shadow-sm"
                    : "border border-white/10 bg-surface text-muted hover:border-accent/40 hover:text-text"
                }`}
              >
                Free Agents · {players.filter((p) => p.kind === "free_agent").length}
              </button>
              <button
                onClick={() => setSubTab("all")}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                  subTab === "all"
                    ? "bg-accent text-on-accent shadow-sm"
                    : "border border-white/10 bg-surface text-muted hover:border-accent/40 hover:text-text"
                }`}
              >
                Todos los jugadores
              </button>
            </div>
            <span className="h-4 w-px bg-white/10" />
            {subTab !== "all" ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {FILTERS.map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                        filter === f
                          ? "bg-accent text-on-accent"
                          : "border border-white/10 bg-surface text-muted hover:border-accent/40 hover:text-text"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <span className="h-4 w-px bg-white/10" />
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="rounded-lg border border-white/10 bg-surface px-2.5 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
                >
                  <option value="ALL">Región: todas</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-xs text-muted">
                  <span>Edad máx: {maxAge}</span>
                  <input
                    type="range"
                    min={16}
                    max={35}
                    value={maxAge}
                    onChange={(e) => setMaxAge(Number(e.target.value))}
                    className="accent-accent"
                  />
                </div>
              </>
            ) : (
              /* Filtros del pool mundial */
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Buscar jugador…"
                  value={worldSearch}
                  onChange={(e) => setWorldSearch(e.target.value)}
                  className="rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-text placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Club…"
                  value={worldTeam}
                  onChange={(e) => setWorldTeam(e.target.value)}
                  className="rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-text placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Posición (ej. DFC)…"
                  value={worldPos}
                  onChange={(e) => setWorldPos(e.target.value)}
                  className="w-28 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-text placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <div className="flex items-center gap-2 text-xs text-muted">
                  <span>Min OVR: {worldMinOvr > 0 ? worldMinOvr : "Todos"}</span>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    step={5}
                    value={worldMinOvr}
                    onChange={(e) => setWorldMinOvr(Number(e.target.value))}
                    className="accent-accent"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Tabla de Jugadores */}
          {subTab === "all" ? (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Base de Datos Mundial {worldLoading && "· Cargando..."}
                </h2>
                <span className="text-[10px] text-faint">{sortedWorldPlayers.length} jugadores listados</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint select-none">
                      <th
                        onClick={() => handleWorldSort("name")}
                        className="px-4 py-2.5 cursor-pointer hover:text-text"
                      >
                        Jugador {worldSort.field === "name" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("position")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Pos {worldSort.field === "position" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("age")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Edad {worldSort.field === "age" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("overall")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text text-accent font-bold"
                      >
                        OVR {worldSort.field === "overall" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("potential")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        POT {worldSort.field === "potential" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("team_name")}
                        className="hidden px-3 py-2.5 text-left sm:table-cell cursor-pointer hover:text-text"
                      >
                        Club {worldSort.field === "team_name" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleWorldSort("value")}
                        className="hidden px-3 py-2.5 text-right md:table-cell cursor-pointer hover:text-text"
                      >
                        Valor Est. {worldSort.field === "value" && (worldSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th className="px-4 py-2.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sortedWorldPlayers.map((p) => (
                      <tr key={p.playerid} className="transition-colors hover:bg-white/[0.03]">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void handleToggleShortlist(p.playerid, "team");
                              }}
                              title={shortlistIds.has(p.playerid) ? "En preselección (clic para quitar)" : "Añadir a preselección"}
                              className={`p-1 rounded transition hover:scale-110 text-xs ${
                                shortlistIds.has(p.playerid)
                                  ? "text-amber-400 font-black drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                                  : "text-white/20 hover:text-white/70"
                              }`}
                            >
                              {shortlistIds.has(p.playerid) ? "★" : "☆"}
                            </button>
                            <Link to={`/player/${p.playerid}`} className="flex items-center gap-2.5 min-w-0">
                              <PlayerFace playerid={p.playerid} size="sm" fallback={posName(Number(p.position ?? 0)).charAt(0)} />
                              <span className="font-medium text-text hover:text-accent truncate">{p.name}</span>
                            </Link>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs font-semibold text-accent">{posName(Number(p.position ?? 0))}</td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">{p.age}</td>
                        <td className="px-3 py-2.5 text-center">
                          <OvrPill value={p.overall} size="sm" />
                        </td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">{p.potential}</td>
                        <td className="hidden px-3 py-2.5 text-left text-xs text-muted sm:table-cell">
                          <span className="truncate">{p.team_name || "Agente libre"}</span>
                        </td>
                        <td className="hidden px-3 py-2.5 text-right md:table-cell">
                          <div className="flex flex-col items-end">
                            <span className="font-num text-xs font-bold text-accent">
                              {p.value_exact != null ? formatMoney(p.value_exact) : p.value_est != null ? formatMoney(p.value_est) : "—"}
                            </span>
                            {p.transfer_fee != null && p.transfer_fee > 0 && p.value_exact != null && p.transfer_fee !== p.value_exact && (
                              <span className="font-num text-[10px] text-emerald-400 font-semibold">
                                Fichaje: {formatMoney(p.transfer_fee)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={() => void startNegotiationModal("signing", p.playerid, "team")}
                            className="rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                          >
                            💬 Negociar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                  {subTab === "wk" ? "Wonderkids Ojeados" : "Agentes Libres"} · {sortedScoutedPlayers.length} disponibles
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint select-none">
                      <th
                        onClick={() => handleScoutedSort("name")}
                        className="px-4 py-2.5 cursor-pointer hover:text-text"
                      >
                        Jugador {scoutedSort.field === "name" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("position")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Pos {scoutedSort.field === "position" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("age")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Edad {scoutedSort.field === "age" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("overall")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        OVR {scoutedSort.field === "overall" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("potential")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        POT {scoutedSort.field === "potential" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("knowledge")}
                        className="hidden px-3 py-2.5 text-center sm:table-cell cursor-pointer hover:text-text"
                      >
                        Ojeo {scoutedSort.field === "knowledge" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleScoutedSort("value")}
                        className="hidden px-3 py-2.5 text-right md:table-cell cursor-pointer hover:text-text"
                      >
                        Valor {scoutedSort.field === "value" && (scoutedSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th className="px-4 py-2.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sortedScoutedPlayers.map((p) => (
                      <tr key={p.playerid} className="transition-colors hover:bg-white/[0.03]">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void handleToggleShortlist(p.playerid, p.kind);
                              }}
                              title={shortlistIds.has(p.playerid) ? "En preselección (clic para quitar)" : "Añadir a preselección"}
                              className={`p-1 rounded transition hover:scale-110 text-xs ${
                                shortlistIds.has(p.playerid)
                                  ? "text-amber-400 font-black drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                                  : "text-white/20 hover:text-white/70"
                              }`}
                            >
                              {shortlistIds.has(p.playerid) ? "★" : "☆"}
                            </button>
                            <Link to={`/player/${p.playerid}`} className="flex items-center gap-2.5 min-w-0">
                              <PlayerFace playerid={p.playerid} size="sm" fallback={posName(Number(p.position ?? 0)).charAt(0)} />
                              <div className="min-w-0">
                                <span className="font-medium text-text hover:text-accent truncate block">{p.name}</span>
                                <div className="text-[10px] text-faint">
                                  <span>{regionOf(p)}</span>
                                </div>
                              </div>
                            </Link>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs font-semibold text-accent">{posName(Number(p.position ?? 0))}</td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">{p.age}</td>
                        <td className="px-3 py-2.5 text-center">
                          <OvrPill value={p.overall ?? 60} size="sm" />
                        </td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">
                          {p.potential ?? "???"}
                        </td>
                        <td className="hidden px-3 py-2.5 text-center sm:table-cell">
                          <Badge tone={p.knowledge === 0 ? "muted" : p.knowledge === 1 ? "warn" : "good"}>
                            {p.knowledge === 0 ? "Sin ojeo" : p.knowledge === 1 ? "Parcial" : "Completo"}
                          </Badge>
                        </td>
                        <td className="hidden px-3 py-2.5 text-right md:table-cell">
                          <div className="flex flex-col items-end">
                            <span className="font-num text-xs font-bold text-accent">
                              {p.value_exact != null ? formatMoney(p.value_exact) : p.value_est != null ? `~${formatMoney(p.value_est)}` : "???"}
                            </span>
                            {p.transfer_fee != null && p.transfer_fee > 0 && p.value_exact != null && p.transfer_fee !== p.value_exact && (
                              <span className="font-num text-[10px] text-emerald-400 font-semibold">
                                Fichaje: {formatMoney(p.transfer_fee)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={() => void startNegotiationModal("signing", p.playerid, p.kind)}
                            className="rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                          >
                            💬 Negociar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ══ PESTAÑA PRESELECCIÓN (SHORTLIST) ══ */}
      {tab === "shortlist" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-lg">⭐</span>
              <h2 className="text-sm font-bold uppercase tracking-wider text-text">
                Preselección de Fichajes · {shortlist.length} futbolistas en seguimiento
              </h2>
            </div>
            {shortlist.length > 0 && (
              <span className="text-xs text-faint">
                Haz clic en la estrella de cualquier jugador para añadirlo o quitarlo
              </span>
            )}
          </div>

          {shortlist.length === 0 ? (
            <Card className="p-12 text-center">
              <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-amber-500/10 text-amber-300 text-2xl">
                ⭐
              </div>
              <h3 className="text-base font-bold text-text mb-1">Tu lista de preselección está vacía</h3>
              <p className="text-sm text-faint max-w-md mx-auto mb-5">
                Guarda aquí futbolistas de interés desde el Mercado Mundial, Wonderkids, Agentes Libres o desde el perfil de cualquier jugador para monitorear su valor, fin de contrato y preparar ofertas.
              </p>
              <button
                onClick={() => setTab("market")}
                className="rounded-xl bg-accent px-5 py-2 text-xs font-bold uppercase tracking-wider text-on-accent hover:opacity-90 transition shadow-md"
              >
                Explorar Mercado Mundial
              </button>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint select-none">
                      <th
                        onClick={() => handleShortlistSort("name")}
                        className="px-4 py-2.5 cursor-pointer hover:text-text"
                      >
                        Jugador {shortlistSort.field === "name" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleShortlistSort("position")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Pos {shortlistSort.field === "position" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleShortlistSort("age")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        Edad {shortlistSort.field === "age" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleShortlistSort("overall")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text text-accent font-bold"
                      >
                        OVR {shortlistSort.field === "overall" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th
                        onClick={() => handleShortlistSort("potential")}
                        className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                      >
                        POT {shortlistSort.field === "potential" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th className="hidden px-3 py-2.5 text-left sm:table-cell">Club</th>
                      <th className="hidden px-3 py-2.5 text-center md:table-cell">Contrato</th>
                      <th
                        onClick={() => handleShortlistSort("value")}
                        className="px-3 py-2.5 text-right cursor-pointer hover:text-text"
                      >
                        Valor / Fichaje {shortlistSort.field === "value" && (shortlistSort.dir === "asc" ? "▲" : "▼")}
                      </th>
                      <th className="px-4 py-2.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sortedShortlist.map((p) => (
                      <tr key={p.playerid} className="transition-colors hover:bg-white/[0.03]">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleShortlist(p.playerid, p.player_kind)}
                              title="Quitar de preselección"
                              className="p-1 rounded text-amber-400 hover:text-red-400 transition hover:scale-110 text-xs font-black"
                            >
                              ★
                            </button>
                            <Link to={`/player/${p.playerid}`} className="flex items-center gap-2.5 min-w-0">
                              <PlayerFace playerid={p.playerid} size="sm" fallback={p.position_name.charAt(0)} />
                              <div className="min-w-0">
                                <span className="font-medium text-text hover:text-accent truncate block">{p.name}</span>
                                <span className="text-[10px] text-faint flex items-center gap-1">
                                  <NationFlag code={p.nationality_code} size="xs" />
                                  <span>{p.nationality_name}</span>
                                </span>
                              </div>
                            </Link>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs font-semibold text-accent">{p.position_name}</td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">{p.age}</td>
                        <td className="px-3 py-2.5 text-center">
                          <OvrPill value={p.overall} size="sm" />
                        </td>
                        <td className="font-num px-3 py-2.5 text-center text-muted">{p.potential}</td>
                        <td className="hidden px-3 py-2.5 text-left text-xs text-muted sm:table-cell">
                          <span className="truncate">{p.team_name}</span>
                        </td>
                        <td className="hidden px-3 py-2.5 text-center md:table-cell">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            p.is_expiring_soon ? "bg-amber-500/20 text-amber-300 border border-amber-500/30" : "text-faint"
                          }`}>
                            {p.contract_end ?? "—"}
                            {p.is_expiring_soon && <span>⚠️</span>}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="flex flex-col items-end">
                            <span className="font-num text-xs font-bold text-accent">
                              {formatMoney(p.value)}
                            </span>
                            {p.transfer_fee > 0 && p.transfer_fee !== p.value && (
                              <span className="font-num text-[10px] text-emerald-400 font-semibold">
                                Fichaje: {formatMoney(p.transfer_fee)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              to={`/player/${p.playerid}`}
                              className="rounded-full border border-white/10 bg-surface px-2.5 py-1 text-[10px] font-semibold text-muted hover:text-text hover:border-white/30 transition"
                            >
                              Ver Perfil
                            </Link>
                            <button
                              onClick={() => void startNegotiationModal("signing", p.playerid, p.player_kind)}
                              className="rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                            >
                              💬 Negociar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ══ 2. PESTAÑA CONTRATOS DEL PLANTEL ══ */}
      {tab === "contracts" && (
        <div className="space-y-4">
          {contractsData?.stats && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                onClick={() => setContractsFilter("all")}
                className={`rounded-xl border p-4 text-center transition ${contractsFilter === "all" ? "border-accent bg-accent/10" : "border-white/10 bg-surface hover:border-white/20"}`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Masa Salarial Semanal</span>
                <div className="font-num text-xl font-bold text-text mt-1">{formatMoney(contractsData.stats.totalWeeklyWage)}/sem</div>
                <span className="text-[10px] text-muted">Anual: {formatMoney(contractsData.stats.totalYearlyWage)}</span>
              </button>
              <button
                onClick={() => setContractsFilter(contractsFilter === "6m" ? "all" : "6m")}
                className={`rounded-xl border p-4 text-center transition ${contractsFilter === "6m" ? "border-warn bg-warn/20" : "border-warn/30 bg-warn/5 hover:border-warn/60"}`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-warn">Vencen en &lt; 6 meses</span>
                <div className="font-num text-xl font-bold text-warn mt-1">{contractsData.stats.expiring6Months} jugadores</div>
                <span className="text-[10px] text-faint">Filtro: Prioridad máxima</span>
              </button>
              <button
                onClick={() => setContractsFilter(contractsFilter === "1y" ? "all" : "1y")}
                className={`rounded-xl border p-4 text-center transition ${contractsFilter === "1y" ? "border-cyan-400 bg-cyan-950/40" : "border-white/10 bg-surface hover:border-white/20"}`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Vencen en 1 año</span>
                <div className="font-num text-xl font-bold text-cyan-300 mt-1">{contractsData.stats.expiring1Year} jugadores</div>
                <span className="text-[10px] text-muted">Filtro: En radar de extensión</span>
              </button>
            </div>
          )}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Contratos de la Plantel ({sortedContractsSquad.length} jugadores)
                </h2>
                <p className="text-[10px] text-faint mt-0.5">
                  Haz clic en «Renovar» para iniciar una conversación remota en tiempo real con el representante del jugador.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint select-none">
                    <th
                      onClick={() => handleContractsSort("name")}
                      className="px-4 py-2.5 cursor-pointer hover:text-text"
                    >
                      Jugador {contractsSort.field === "name" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("position")}
                      className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                    >
                      Pos {contractsSort.field === "position" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("age")}
                      className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                    >
                      Edad {contractsSort.field === "age" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("overall")}
                      className="px-3 py-2.5 text-center cursor-pointer hover:text-text"
                    >
                      OVR {contractsSort.field === "overall" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("wage")}
                      className="px-3 py-2.5 text-right cursor-pointer hover:text-text"
                    >
                      Salario Actual {contractsSort.field === "wage" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("contract_end")}
                      className="px-3 py-2.5 text-center cursor-pointer hover:text-text text-accent font-bold"
                    >
                      Fin de Contrato {contractsSort.field === "contract_end" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th
                      onClick={() => handleContractsSort("value")}
                      className="hidden px-3 py-2.5 text-right sm:table-cell cursor-pointer hover:text-text"
                    >
                      Valor {contractsSort.field === "value" && (contractsSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-4 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {sortedContractsSquad.map((p) => (
                    <tr key={p.playerid} className="transition-colors hover:bg-white/[0.03]">
                      <td className="px-4 py-2.5">
                        <Link to={`/player/${p.playerid}`} className="flex items-center gap-2.5">
                          <PlayerFace playerid={p.playerid} size="sm" fallback={p.position_name.charAt(0)} />
                          <span className="font-medium text-text hover:text-accent">{p.name}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-center text-xs font-semibold text-accent">{p.position_name}</td>
                      <td className="font-num px-3 py-2.5 text-center text-muted">{p.age}</td>
                      <td className="px-3 py-2.5 text-center">
                        <OvrPill value={p.overall} size="sm" />
                      </td>
                      <td className="px-3 py-2.5 text-right font-num font-bold text-text">
                        {formatMoney(p.wage)}/sem
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge tone={p.contract_end && p.contract_end.includes("2026") ? "warn" : "muted"}>
                          {p.contract_end ?? "—"}
                        </Badge>
                      </td>
                      <td className="hidden px-3 py-2.5 text-right font-num text-muted sm:table-cell">
                        {formatMoney(p.value)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => void startNegotiationModal("renewal", p.playerid)}
                            className="rounded-full border border-cyan-500/40 bg-cyan-950/40 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300 transition hover:bg-cyan-900/50"
                          >
                            💬 Renovar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ══ 3. PESTAÑA NEGOCIACIONES ACTIVAS ══ */}
      {tab === "negotiations" && (
        <div className="space-y-4">
          {activeNegs.length === 0 ? (
            <Card className="p-10 text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-surface2 text-faint">
                💬
              </div>
              <p className="text-sm font-semibold text-text">Sin negociaciones activas</p>
              <p className="mt-1 text-sm text-faint">
                Inicia una conversación de fichaje desde el mercado o renueva contratos de tu plantilla para ver los chats aquí.
              </p>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeNegs.map((neg) => {
                const isOpen = neg.status === "open";
                const isAccepted = neg.status === "accepted";

                return (
                  <Card key={neg.id} className="p-4 flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <Badge tone={neg.kind === "renewal" ? "accent" : "muted"}>
                          {neg.kind === "renewal" ? "Renovación" : "Fichaje"}
                        </Badge>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                            isAccepted
                              ? "bg-good/20 text-good"
                              : isOpen
                                ? "bg-cyan-500/20 text-cyan-300"
                                : "bg-bad/20 text-bad"
                          }`}
                        >
                          {isAccepted ? "Acuerdo" : isOpen ? "En curso" : "Finalizada"}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <PlayerFace playerid={neg.player_id} size="md" fallback={neg.player_name.charAt(0)} />
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-sm font-bold text-text">{neg.player_name}</h4>
                          <span className="text-[11px] text-faint block truncate">
                            Agente: {neg.agent_name} ({neg.agent_personality})
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 rounded-lg bg-surface2/60 p-2 text-[11px] space-y-1 text-muted">
                        <div className="flex justify-between">
                          <span className="text-faint">Sueldo pretendido:</span>
                          <span className="font-bold text-text">{formatMoney(neg.demands?.wage_max)}/sem</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-faint">Rondas:</span>
                          <span className="text-text">{neg.rounds} rondas</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => resumeNegotiation(neg)}
                      className={`w-full rounded-xl py-2 text-xs font-bold uppercase tracking-wider transition ${
                        isOpen
                          ? "bg-accent text-on-accent hover:bg-accent/90 shadow-md"
                          : "border border-white/10 bg-surface2 text-muted hover:text-text"
                      }`}
                    >
                      {isOpen ? "💬 Continuar Conversación" : "Ver Resumen"}
                    </button>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══ 4. PESTAÑA OFERTAS E HISTORIAL ══ */}
      {tab === "offers" && (
        <div className="space-y-4">
          {/* Fichajes recientes */}
          {transfers.transfers.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Historial de Traspasos Recientes
                </h2>
                <span className="text-[10px] uppercase tracking-wider text-faint">Live</span>
              </div>
              <ul className="divide-y divide-white/5">
                {transfers.transfers.slice(0, 10).map((t) => (
                  <li key={t.playerid} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.03]">
                    <PlayerFace playerid={t.playerid} size="sm" fallback={t.position_name?.charAt(0) ?? "?"} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-text">{t.name}</span>
                        <span className="hidden text-[10px] uppercase tracking-wide text-faint sm:inline">
                          {t.overall != null ? `OVR ${t.overall}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted">
                        <NationFlag code={t.nationality_code} size="xs" />
                        <span className="truncate">
                          {t.seller_team || "?"} → {t.buyer_team || "?"}
                        </span>
                      </div>
                    </div>
                    <span className={`shrink-0 text-xs font-semibold ${t.is_free ? "text-warn" : "text-text"}`}>
                      {t.is_free ? "Free" : formatMoney(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Ofertas entrantes */}
          {offers.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-semibold text-text">Sin ofertas entrantes pendientes</p>
              <p className="mt-1 text-xs text-faint">
                Cuando otros clubes hagan propuestas formales por jugadores de tu plantilla, las podrás gestionar aquí.
              </p>
            </Card>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {offers.map((e) => {
                const ctx = e.context as {
                  player?: string;
                  buyer?: string;
                  amount?: number;
                  playerid?: number;
                };
                return (
                  <Card key={e.id} className="p-5 gaffer-row-selected">
                    <div className="mb-2 flex items-center justify-between">
                      <Badge tone="accent">{ctx.buyer ?? "Oferta"}</Badge>
                      <span className="font-num text-lg font-bold text-accent">
                        {ctx.amount != null ? formatMoney(ctx.amount) : ""}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-text">{e.title}</h3>
                    <p className="mt-1 text-xs text-muted">{e.body}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {e.options.map((o) => (
                        <Link
                          key={o.id}
                          to="/inbox"
                          className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                        >
                          {o.label}
                        </Link>
                      ))}
                      <Link
                        to="/inbox"
                        className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted transition hover:border-accent/40 hover:text-accent"
                      >
                        <IconInbox className="size-3" />
                        Responder en Inbox
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══ POPUP MODAL INTERACTIVO REMOTE CHAT (ESTILO FOOTBALL MANAGER 2024) ══ */}
      <RemoteChatModal
        negotiation={selectedNegotiation}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          load();
        }}
        onNegotiationUpdate={(updated) => {
          setSelectedNegotiation(updated);
          setActiveNegs((prev) =>
            prev.map((n) => (n.id === updated.id ? updated : n)),
          );
        }}
        transferBudget={club?.transfer_budget}
        wageBudget={club?.wage_budget}
      />
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  children,
  count,
  highlight,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
  highlight?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
        active
          ? "bg-accent text-on-accent shadow-sm"
          : "border border-white/5 bg-surface text-muted hover:border-accent/30 hover:text-text"
      }`}
    >
      <span>{children}</span>
      {count != null && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
            active
              ? "bg-black/20 text-on-accent"
              : highlight
                ? "bg-warn text-on-warn"
                : "bg-surface2 text-faint"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function regionOf(p: { nationality?: number | null; nationality_region?: string | null }): string {
  if (p.nationality_region) return p.nationality_region;
  const n = p.nationality ?? 0;
  if (n >= 1 && n <= 51) return "Europe";
  if (n >= 52 && n <= 61) return "South America";
  if (n >= 62 && n <= 96) return "North/Central America";
  if (n >= 97 && n <= 148) return "Africa";
  if (n >= 149 && n <= 193) return "Asia";
  if (n >= 194 && n <= 204) return "Oceania";
  return "Europe";
}

function posName(code: number): string {
  const names: Record<number, string> = {
    0: "PO", 1: "CAD", 2: "LD", 3: "DFC", 4: "DFC", 5: "DFC", 6: "LI", 7: "CAI",
    8: "MCD", 9: "MCD", 10: "MCD", 11: "MD", 12: "MC", 13: "MC", 14: "MC",
    15: "MI", 16: "MCO", 17: "MCO", 18: "MCO", 19: "ED", 20: "DC", 21: "DC",
    22: "DC", 23: "EI", 24: "SD", 25: "SD", 26: "SD",
  };
  return names[code] ?? `P${code}`;
}