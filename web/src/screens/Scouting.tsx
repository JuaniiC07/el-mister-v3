import { useEffect, useState, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  listScouting,
  hireScout,
  startMission,
  cancelMission,
  listScoutedMarket,
  getYouthMissions,
  startYouthMissionApi,
  cancelYouthMissionApi,
  signYouthCandidateApi,
  dismissYouthCandidateApi,
  type NetworkScout,
  type ScoutCandidate,
  type ScoutZone,
  type ScoutedMarketPlayer,
  type YouthScoutMission,
  type YouthRegion,
} from "../api/client";
import { Card, CmdFeedback, formatMoney, NationFlag } from "../components/ui";
import { WorldMap, type RegionMarker } from "../components/WorldMap";

const ZONE_REGION_ID: Record<ScoutZone, number> = {
  Europe: 3,
  "South America": 2,
  "North/Central America": 1,
  Africa: 4,
  Asia: 5,
  Oceania: 6,
};

const ZONE_LABEL: Record<ScoutZone, string> = {
  Europe: "Western Europe",
  "South America": "South America",
  "North/Central America": "North America",
  Africa: "Africa",
  Asia: "Asia & East",
  Oceania: "Oceania",
};

const ZONES: ScoutZone[] = ["Europe", "South America", "North/Central America", "Africa", "Asia", "Oceania"];

type TopTab = "network" | "youth_missions" | "prospects" | "reports";

export default function Scouting() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get("tab") as TopTab) || "network";

  const [scouts, setScouts] = useState<NetworkScout[]>([]);
  const [candidates, setCandidates] = useState<ScoutCandidate[]>([]);
  const [market, setMarket] = useState<ScoutedMarketPlayer[]>([]);
  const [activeTab, setActiveTab] = useState<TopTab>(initialTab);
  const [fb, setFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });
  const [missionFor, setMissionFor] = useState<NetworkScout | null>(null);
  const [selectedZone, setSelectedZone] = useState<ScoutZone>("Europe");
  const [showHireModal, setShowHireModal] = useState<boolean>(false);

  // Youth Scouting state
  const [youthMissions, setYouthMissions] = useState<YouthScoutMission[]>([]);
  const [youthRegions, setYouthRegions] = useState<YouthRegion[]>([]);
  const [youthSubTab, setYouthSubTab] = useState<"active" | "new" | "reports">("active");
  const [newScoutName, setNewScoutName] = useState("Ojeador Principal");
  const [newRegion, setNewRegion] = useState("south_america");
  const [newProfile, setNewProfile] = useState("any");
  const [newDuration, setNewDuration] = useState(30);

  const loadScouting = () =>
    listScouting()
      .then((r) => {
        setScouts(r.scouts || []);
        setCandidates(r.candidates || []);
      })
      .catch(console.error);

  const loadYouthMissions = () =>
    getYouthMissions()
      .then((r) => {
        setYouthMissions(r.missions || []);
        setYouthRegions(r.regions || []);
        const hasDone = r.missions?.some((m) => m.status === "done" && m.report_data?.length > 0);
        if (hasDone && youthSubTab === "active") setYouthSubTab("reports");
      })
      .catch(console.error);

  useEffect(() => {
    loadScouting();
    loadYouthMissions();
    listScoutedMarket().then((r) => setMarket(r.players || [])).catch(console.error);
  }, []);

  const setTab = (tab: TopTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const doHire = async (c: ScoutCandidate) => {
    setFb({ kind: "busy", text: `Contratando a ${c.fullname}…` });
    try {
      await hireScout(c.fullname);
      await loadScouting();
      setShowHireModal(false);
      setFb({ kind: "ok", text: `${c.fullname} contratado exitosamente.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const doMission = async (zone: ScoutZone, days: number) => {
    if (!missionFor) return;
    setFb({ kind: "busy", text: `Asignando misión a ${missionFor.fullname}…` });
    try {
      await startMission(missionFor.id, zone, days);
      setMissionFor(null);
      await loadScouting();
      setFb({ kind: "ok", text: `${missionFor.fullname} desplegado en ${ZONE_LABEL[zone]} (${days} días).` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const doCancel = async (s: NetworkScout) => {
    setFb({ kind: "busy", text: `Cancelando misión de ${s.fullname}…` });
    try {
      await cancelMission(s.id);
      await loadScouting();
      setFb({ kind: "ok", text: `Misión de ${s.fullname} cancelada.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  // Youth Scouting Actions
  const handleStartYouthMission = async () => {
    setFb({ kind: "busy", text: "Enviando ojeador a la campaña de cantera…" });
    try {
      await startYouthMissionApi({
        scoutName: newScoutName,
        region: newRegion,
        profileType: newProfile,
        durationDays: newDuration,
      });
      await loadYouthMissions();
      setYouthSubTab("active");
      setFb({ kind: "ok", text: "¡Expedición de cantera iniciada con éxito!" });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleCancelYouthMission = async (missionId: string) => {
    try {
      await cancelYouthMissionApi(missionId);
      await loadYouthMissions();
      setFb({ kind: "ok", text: "Misión de cantera cancelada." });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleSignCandidate = async (missionId: string, candidateId: string) => {
    setFb({ kind: "busy", text: "Fichando joven promesa para la academia…" });
    try {
      const r = await signYouthCandidateApi(missionId, candidateId);
      await loadYouthMissions();
      setFb({ kind: "ok", text: `¡${r.player.name} fichado exitosamente en la cantera!` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleDismissCandidate = async (missionId: string, candidateId: string) => {
    try {
      await dismissYouthCandidateApi(missionId, candidateId);
      await loadYouthMissions();
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const scoutsOnZone = (zone: ScoutZone): number =>
    scouts.filter((s) => s.active_mission?.zone === zone).length;

  const deployedCount = scouts.filter((s) => s.active_mission).length;
  const intelCount = market.filter((p) => p.knowledge >= 1).length;
  const youthReportsCount = youthMissions.filter((m) => m.status === "done" && m.report_data?.length > 0).length;

  const markers: RegionMarker[] = ZONES.map((z) => ({
    key: z,
    regionId: ZONE_REGION_ID[z],
    label: ZONE_LABEL[z],
    active: scoutsOnZone(z) > 0,
    onMission: scoutsOnZone(z) > 0,
    count: scoutsOnZone(z),
  }));

  const scoutRoles = [
    "CHIEF SCOUT · GLOBAL",
    "TALENT SCOUT · YOUTH",
    "TACTICAL ANALYST · SENIOR",
    "REGIONAL SCOUT · PROSPECT",
    "FIRST TEAM SCOUT",
    "SENIOR DISCOVERY",
  ];

  return (
    <div className="flex flex-col gap-6 text-text">
      {/* ── TOP HEADER (FC 26 SCOUTING & NETWORK) ──────────────── */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-white/10 pb-4">
        <div>
          <div className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
            SCOUTING & RECLUTAMIENTO GLOBAL
          </div>
          <div className="mt-0.5 flex items-baseline gap-3">
            <h1 className="text-3xl font-black uppercase tracking-tight text-white">
              SCOUTING
            </h1>
            <span className="text-xs font-bold text-muted uppercase">
              {scouts.length} OJEADORES · RED MUNDIAL
            </span>
          </div>
        </div>

        {/* Top Right Navigation Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/youth"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-muted transition hover:bg-white/10 hover:text-white"
          >
            <span>CANTERA</span>
            <span>↗</span>
          </Link>

          <button
            onClick={() => setTab("network")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "network"
                ? "bg-cyan-400 text-black font-extrabold shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                : "border border-white/10 bg-white/5 text-muted hover:bg-white/10 hover:text-white"
            }`}
          >
            <span>🌎 RED GLOBAL & MERCADO</span>
          </button>

          <button
            onClick={() => setTab("youth_missions")}
            className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "youth_missions"
                ? "bg-gradient-to-r from-teal-400 to-cyan-400 text-black font-extrabold shadow-[0_0_15px_rgba(20,184,166,0.4)]"
                : "border border-white/10 bg-white/5 text-muted hover:bg-white/10 hover:text-white"
            }`}
          >
            <span>🎓 EXPEDICIONES DE CANTERA</span>
            {youthReportsCount > 0 && (
              <span className="flex size-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-black text-white">
                {youthReportsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setTab("prospects")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "prospects"
                ? "bg-cyan-400 text-black font-extrabold shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                : "border border-white/10 bg-white/5 text-muted hover:bg-white/10 hover:text-white"
            }`}
          >
            <span>WONDERKIDS ({market.filter((p) => p.kind === "wonderkid").length})</span>
          </button>

          <button
            onClick={() => setTab("reports")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
              activeTab === "reports"
                ? "bg-cyan-400 text-black font-extrabold shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                : "border border-white/10 bg-white/5 text-muted hover:bg-white/10 hover:text-white"
            }`}
          >
            <span>INFORMES SÉNIOR ({intelCount})</span>
          </button>
        </div>
      </div>

      <CmdFeedback kind={fb.kind} text={fb.text} />

      {/* ── TAB 1: RED GLOBAL & SATELLITE MAP ──────────────────── */}
      {activeTab === "network" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* ── LEFT COLUMN: SATELLITE MAP (7 COLS) ─────────────── */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <WorldMap
              markers={markers}
              deployedCount={deployedCount}
              reportsCount={intelCount}
              selected={selectedZone}
              onSelect={(z) => setSelectedZone(z as ScoutZone)}
            />

            {/* Quick Regional Stats */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {ZONES.map((z) => {
                const n = scoutsOnZone(z);
                const isSelected = selectedZone === z;
                return (
                  <button
                    key={z}
                    onClick={() => setSelectedZone(z)}
                    className={`flex flex-col items-center rounded-xl p-2.5 text-center transition-all ${
                      isSelected
                        ? "border border-cyan-400 bg-cyan-500/10 shadow-[0_0_12px_rgba(6,182,212,0.3)]"
                        : "border border-white/5 bg-white/[0.02] hover:bg-white/5"
                    }`}
                  >
                    <span className="text-[9px] font-black uppercase text-faint truncate max-w-full">
                      {ZONE_LABEL[z]}
                    </span>
                    <span className={`font-num mt-1 text-sm font-black ${n > 0 ? "text-cyan-300" : "text-muted"}`}>
                      {n > 0 ? `${n} ON MISSION` : "0"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── RIGHT COLUMN: YOUR SCOUTS (5 COLS) ──────────────── */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <Card className="p-5 border border-white/10 bg-[#0b1220]/90 backdrop-blur-xl shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3.5 mb-4">
                <div className="text-xs font-black uppercase tracking-wider text-white">
                  OJEADORES SÉNIOR ({scouts.length})
                </div>
                <button
                  onClick={() => setShowHireModal(true)}
                  className="flex items-center gap-1.5 rounded-lg bg-cyan-400/10 border border-cyan-400/30 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-300 transition hover:bg-cyan-400/20"
                >
                  <span>✦</span>
                  <span>STAFF / RECLUTAR</span>
                </button>
              </div>

              {/* Scouts List */}
              <div className="space-y-3">
                {scouts.map((s, idx) => {
                  const m = s.active_mission;
                  const isAssigning = missionFor?.id === s.id;
                  const abilityVal = 70 + (s.experience * 6) + (idx % 7);
                  const potentialVal = 68 + (s.knowledge * 7) + (idx % 8);
                  const initials = s.fullname
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <div
                      key={s.id}
                      className={`rounded-2xl border p-4 transition-all duration-200 ${
                        m
                          ? "border-cyan-500/40 bg-cyan-950/20 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
                          : isAssigning
                          ? "border-cyan-400 bg-white/[0.04]"
                          : "border-white/5 bg-white/[0.02] hover:border-white/15"
                      }`}
                    >
                      {/* Scout Header */}
                      <div className="flex items-start gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 font-num text-xs font-black text-black shadow-md">
                          {initials}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-black uppercase text-white truncate">
                              {s.fullname}
                            </span>
                            <span className="rounded-md bg-white/5 px-2 py-0.5 text-[9px] font-bold uppercase text-faint border border-white/5">
                              {ZONE_LABEL[m?.zone as ScoutZone] || "GLOBAL"}
                            </span>
                          </div>

                          <div className="text-[10px] font-bold text-faint uppercase">
                            {scoutRoles[idx % scoutRoles.length]}
                          </div>
                        </div>
                      </div>

                      {/* Progress Bars */}
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-bold text-faint uppercase">CRITERIO</span>
                            <span className="font-num font-black text-cyan-300">{abilityVal}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-cyan-400"
                              style={{ width: `${Math.min(100, abilityVal)}%` }}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-bold text-faint uppercase">POTENCIAL</span>
                            <span className="font-num font-black text-lime-400">{potentialVal}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-lime-400"
                              style={{ width: `${Math.min(100, potentialVal)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Status & CTA Action */}
                      <div className="mt-3.5 pt-3 border-t border-white/5 flex items-center justify-between">
                        {m ? (
                          <div className="flex items-center gap-2">
                            <span className="size-2 rounded-full bg-cyan-400 animate-pulse" />
                            <span className="text-xs font-bold text-cyan-300">
                              {m.days_left} días restantes en {ZONE_LABEL[m.zone as ScoutZone]}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="size-2 rounded-full bg-emerald-400" />
                            <span className="text-xs font-bold text-emerald-400">
                              DISPONIBLE
                            </span>
                          </div>
                        )}

                        {m ? (
                          <button
                            onClick={() => void doCancel(s)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-[10px] font-bold uppercase text-rose-300 hover:bg-rose-500/20"
                          >
                            Cancelar
                          </button>
                        ) : isAssigning ? (
                          <button
                            onClick={() => setMissionFor(null)}
                            className="rounded-lg border border-white/20 px-3 py-1 text-[10px] font-bold uppercase text-muted hover:text-white"
                          >
                            Cerrar
                          </button>
                        ) : (
                          <button
                            onClick={() => setMissionFor(s)}
                            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-black shadow-[0_0_15px_rgba(6,182,212,0.3)] transition hover:brightness-110"
                          >
                            <span>✦</span>
                            <span>ASIGNAR</span>
                          </button>
                        )}
                      </div>

                      {/* Inline Mission Assign Selector */}
                      {isAssigning && !m && (
                        <div className="mt-3.5 rounded-xl border border-cyan-500/30 bg-black/40 p-3 animate-fadeIn">
                          <div className="text-[10px] font-black uppercase tracking-wider text-cyan-400 mb-2">
                            Seleccionar Región de Despliegue:
                          </div>

                          <select
                            value={selectedZone}
                            onChange={(e) => setSelectedZone(e.target.value as ScoutZone)}
                            className="w-full rounded-lg border border-white/10 bg-[#0e1628] px-3 py-2 text-xs font-bold text-white focus:border-cyan-400 focus:outline-none"
                          >
                            {ZONES.map((z) => (
                              <option key={z} value={z}>
                                {ZONE_LABEL[z]}
                              </option>
                            ))}
                          </select>

                          <div className="mt-2.5 flex gap-2">
                            {[7, 14, 21, 30].map((days) => (
                              <button
                                key={days}
                                onClick={() => void doMission(selectedZone, days)}
                                className="flex-1 rounded-lg bg-cyan-400 py-1.5 text-xs font-black text-black hover:bg-cyan-300 transition"
                              >
                                {days} Días
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ── TAB 2: EXPEDICIONES DE CANTERA / YOUTH SCOUTING ──────── */}
      {activeTab === "youth_missions" && (
        <div className="space-y-6">
          {/* Sub Navigation Bar */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setYouthSubTab("active")}
                className={`rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wider transition ${
                  youthSubTab === "active"
                    ? "bg-accent text-black shadow-md"
                    : "bg-white/5 text-muted hover:text-white"
                }`}
              >
                Misiones Activas ({youthMissions.filter((m) => m.status === "active").length})
              </button>
              <button
                onClick={() => setYouthSubTab("new")}
                className={`rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wider transition ${
                  youthSubTab === "new"
                    ? "bg-accent text-black shadow-md"
                    : "bg-white/5 text-muted hover:text-white"
                }`}
              >
                + Enviar Ojeador (Nueva Campaña)
              </button>
              <button
                onClick={() => setYouthSubTab("reports")}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wider transition ${
                  youthSubTab === "reports"
                    ? "bg-accent text-black shadow-md"
                    : "bg-white/5 text-muted hover:text-white"
                }`}
              >
                <span>Informes de Cantera Listos</span>
                {youthReportsCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[9px] text-white">
                    {youthReportsCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* SubTab 1: Misiones Activas */}
          {youthSubTab === "active" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {youthMissions.filter((m) => m.status === "active").map((m) => (
                <Card key={m.id} className="p-5 border border-cyan-500/30 bg-[#0b1220]/90 space-y-4 shadow-xl">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">🌍</span>
                      <div>
                        <h4 className="text-sm font-black text-white uppercase tracking-wider">{m.region_name}</h4>
                        <span className="text-xs text-faint">
                          Ojeador: <strong className="text-slate-200">{m.scout_name}</strong> · Perfil: {m.profile_type}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-3 py-0.5 text-[10px] font-black text-cyan-300 animate-pulse">
                        ● {m.days_left} días restantes
                      </span>
                      <button
                        onClick={() => handleCancelYouthMission(m.id)}
                        className="rounded-lg border border-white/10 px-2 py-0.5 text-[10px] text-rose-400 hover:bg-rose-500/15 transition"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-faint font-bold">
                      <span>Progreso de la Expedición</span>
                      <span className="font-num text-white">{m.duration_days - m.days_left} / {m.duration_days} días</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-teal-400 to-cyan-400 rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(5, ((m.duration_days - m.days_left) / m.duration_days) * 100)}%` }}
                      />
                    </div>
                  </div>
                </Card>
              ))}

              {youthMissions.filter((m) => m.status === "active").length === 0 && (
                <div className="col-span-full rounded-2xl border border-white/10 bg-surface/40 p-12 text-center text-faint">
                  <p className="text-base font-bold text-white">No hay misiones de cantera activas en este momento.</p>
                  <p className="text-xs mt-1 text-muted">
                    Haz clic en «Enviar Ojeador (Nueva Campaña)» para mandar una expedición a Sudamérica, Europa, etc.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* SubTab 2: Configurar Nueva Campaña */}
          {youthSubTab === "new" && (
            <Card className="max-w-2xl mx-auto p-6 border border-white/10 bg-[#0b1220]/90 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black uppercase tracking-wider text-accent">
                Configurar Expedición de Ojeo de Cantera
              </h3>

              <div>
                <label className="text-[10px] font-bold text-faint uppercase block mb-1">Nombre del Ojeador</label>
                <input
                  type="text"
                  value={newScoutName}
                  onChange={(e) => setNewScoutName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-surface2 px-3 py-2 text-xs font-bold text-text focus:border-accent"
                  placeholder="Ej: Matteo Bianchi"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-faint uppercase block mb-1">Zona del Mundo</label>
                <div className="grid grid-cols-2 gap-2">
                  {youthRegions.map((reg) => (
                    <button
                      key={reg.id}
                      onClick={() => setNewRegion(reg.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        newRegion === reg.id
                          ? "border-accent bg-accent/15 text-white shadow-md"
                          : "border-white/10 bg-surface2/60 text-muted hover:border-white/20 hover:text-slate-200"
                      }`}
                    >
                      <span className="text-sm font-black block">{reg.flag} {reg.name}</span>
                      <span className="text-[9px] text-faint block mt-0.5 line-clamp-2">{reg.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-faint uppercase block mb-1">Perfil Prioritario Buscado</label>
                <select
                  value={newProfile}
                  onChange={(e) => setNewProfile(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-surface2 px-3 py-2 text-xs font-bold text-text focus:border-accent"
                >
                  <option value="any">Cualquier tipo de promesa (Equilibrado)</option>
                  <option value="technical">Técnico / Creadores de Juego (Enganches, Extremos)</option>
                  <option value="physical">Portento Físico y Potencia (Centrales, Pivotes)</option>
                  <option value="scorer">Goleador Nato / Finalizador (Delanteros Centro)</option>
                  <option value="defensive">Muralla Defensiva / Carácter</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-faint uppercase block mb-1">Duración y Coste</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { days: 30, label: "1 Mes (30 días)", cost: 35000 },
                    { days: 60, label: "2 Meses (60 días)", cost: 60000 },
                    { days: 90, label: "3 Meses (90 días)", cost: 85000 },
                  ].map((d) => (
                    <button
                      key={d.days}
                      onClick={() => setNewDuration(d.days)}
                      className={`rounded-xl border p-2.5 text-center transition ${
                        newDuration === d.days
                          ? "border-cyan-400 bg-cyan-500/15 text-cyan-300 shadow"
                          : "border-white/10 bg-surface2 text-muted hover:text-white"
                      }`}
                    >
                      <span className="text-xs font-black block">{d.label}</span>
                      <span className="text-[10px] font-num text-amber-300 font-bold block mt-0.5">{formatMoney(d.cost)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleStartYouthMission}
                className="w-full rounded-xl bg-gradient-to-r from-accent to-cyan-400 p-3 text-xs font-black uppercase tracking-wider text-black shadow-lg hover:brightness-110 transition active:scale-95 mt-3"
              >
                🚀 Iniciar Campaña de Cantera
              </button>
            </Card>
          )}

          {/* SubTab 3: Informes de Cantera Completados */}
          {youthSubTab === "reports" && (
            <div className="space-y-6">
              {youthMissions.filter((m) => m.status === "done" && m.report_data?.length > 0).map((m) => (
                <Card key={m.id} className="p-6 border border-emerald-500/30 bg-[#0b1220]/90 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div>
                      <h4 className="text-sm font-black text-emerald-300 uppercase tracking-wider">
                        📋 Informe Finalizado · {m.region_name}
                      </h4>
                      <span className="text-xs text-faint">
                        Ojeador: <strong className="text-white">{m.scout_name}</strong> · {m.report_data.length} jóvenes promesas evaluadas
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {m.report_data.map((cand) => (
                      <div
                        key={cand.id}
                        className="rounded-xl border border-white/10 bg-surface2/70 p-4 flex flex-col justify-between space-y-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="font-black text-white text-sm">{cand.name}</h5>
                              <div className="flex items-center gap-1.5 text-[11px] text-faint mt-0.5">
                                {cand.nationality_code && <NationFlag code={cand.nationality_code} className="h-3" />}
                                <span className="font-bold text-slate-200">{cand.position_name}</span>
                                <span>·</span>
                                <span>{cand.age} años</span>
                              </div>
                            </div>
                            <span className="rounded bg-accent/15 px-2 py-0.5 text-[9px] font-black text-accent uppercase">
                              {cand.archetype}
                            </span>
                          </div>

                          {/* Stats and Physical Profile */}
                          <div className="grid grid-cols-2 gap-2 bg-surface3/60 p-2.5 rounded-lg my-2 text-[10px]">
                            <div>
                              <span className="text-faint block">OVR Estimado:</span>
                              <span className="font-black text-white text-sm">{cand.overall}</span>
                            </div>
                            <div>
                              <span className="text-faint block">Potencial:</span>
                              <span className="font-black text-purple-300 text-sm">{cand.potential}</span>
                            </div>
                            <div>
                              <span className="text-faint block">Físico:</span>
                              <span className="font-bold text-slate-200">{cand.height}cm · {cand.weight}kg</span>
                            </div>
                            <div>
                              <span className="text-faint block">Pie Hábil:</span>
                              <span className="font-bold text-slate-200">{cand.preferred_foot === 2 ? "Zurdo" : "Derecho"}</span>
                            </div>
                          </div>

                          {/* Attribute Bars */}
                          <div className="grid grid-cols-3 gap-1 text-[9px] font-num text-center">
                            <span className="bg-white/5 rounded py-0.5">PAC {cand.attributes.pac}</span>
                            <span className="bg-white/5 rounded py-0.5">DRI {cand.attributes.dri}</span>
                            <span className="bg-white/5 rounded py-0.5">PAS {cand.attributes.pas}</span>
                            <span className="bg-white/5 rounded py-0.5">SHO {cand.attributes.sho}</span>
                            <span className="bg-white/5 rounded py-0.5">DEF {cand.attributes.def}</span>
                            <span className="bg-white/5 rounded py-0.5">PHY {cand.attributes.phy}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                          <button
                            onClick={() => handleSignCandidate(m.id, cand.id)}
                            className="flex-1 rounded-xl bg-emerald-500 py-2 text-xs font-black uppercase tracking-wider text-black hover:brightness-110 transition shadow"
                          >
                            ✓ Fichar para Cantera
                          </button>
                          <button
                            onClick={() => handleDismissCandidate(m.id, cand.id)}
                            className="rounded-xl border border-white/10 px-3 py-2 text-xs text-faint hover:text-white"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}

              {youthMissions.filter((m) => m.status === "done" && m.report_data?.length > 0).length === 0 && (
                <div className="rounded-2xl border border-white/10 bg-surface/40 p-12 text-center text-faint">
                  <p className="text-base font-bold text-white">No hay informes de ojeo de cantera pendientes de revisión.</p>
                  <p className="text-xs mt-1 text-muted">
                    Los informes aparecerán aquí automáticamente al finalizar los días de expedición.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── PROSPECTS & REPORTS TABLES ──────────────────────────── */}
      {(activeTab === "prospects" || activeTab === "reports") && (
        <ProspectsTable players={market} filterKind={activeTab === "prospects" ? "wonderkid" : "all"} />
      )}

      {/* ── MODAL CONTRATAR STAFF ──────────────────────────────── */}
      {showHireModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#0e1628] p-6 text-text shadow-2xl">
            <button
              onClick={() => setShowHireModal(false)}
              className="absolute right-4 top-4 text-muted hover:text-white"
            >
              ✕
            </button>

            <div className="text-sm font-black uppercase tracking-wider text-cyan-400">
              CONTRATACIÓN DE OJEADORES (STAFF)
            </div>
            <p className="text-xs text-muted mt-1">
              Selecciona un ojeador con alto criterio para descubrir informes más detallados.
            </p>

            <div className="mt-4 space-y-3 max-h-[60vh] overflow-y-auto">
              {candidates.length > 0 ? (
                candidates.map((c) => (
                  <div
                    key={c.fullname}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] p-3.5 hover:border-cyan-500/30"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{c.fullname}</div>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-faint">
                        <NationFlag code={c.nationality_code} size="xs" />
                        <span>{c.nationality_name}</span>
                        <span>· Exp {c.experience}</span>
                        <span>· Criterio {c.knowledge}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs font-bold text-cyan-300 font-num">
                        {formatMoney(c.network_cost)}
                      </div>
                      <button
                        onClick={() => void doHire(c)}
                        className="mt-1.5 rounded-lg bg-cyan-400 px-3 py-1 text-[10px] font-black uppercase text-black hover:bg-cyan-300"
                      >
                        Contratar
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-muted">
                  No hay candidatos disponibles en el mercado actualmente.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProspectsTable({
  players,
  filterKind = "all",
}: {
  players: ScoutedMarketPlayer[];
  filterKind: "wonderkid" | "all";
}) {
  const [sortField, setSortField] = useState<string>("potential");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filtered = useMemo(() => {
    let list = players.filter((p) => p.knowledge >= 1);
    if (filterKind === "wonderkid") {
      list = list.filter((p) => p.kind === "wonderkid");
    }
    return list.sort((a, b) => {
      let cmp = 0;
      if (sortField === "potential") cmp = (b.potential ?? 0) - (a.potential ?? 0);
      else if (sortField === "overall") cmp = (b.overall ?? 0) - (a.overall ?? 0);
      else if (sortField === "name") cmp = a.name.localeCompare(b.name);
      else if (sortField === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [players, filterKind, sortField, sortDir]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(["potential", "overall", "age"].includes(field) ? "desc" : "asc");
    }
  };

  if (filtered.length === 0) {
    return (
      <Card className="p-12 text-center border border-white/10 bg-black/30">
        <p className="text-base font-bold text-white uppercase">Sin informes de scouting aún</p>
        <p className="mt-1.5 text-xs text-muted">
          Despliega a tus ojeadores en las zonas del mapa para descubrir jóvenes promesas e informes detallados.
        </p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden border border-white/10 bg-[#0b1220]/90 backdrop-blur-xl">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-[10px] uppercase font-black tracking-wider text-faint select-none bg-white/[0.02]">
              <th onClick={() => handleSort("name")} className="px-4 py-3 cursor-pointer hover:text-white">
                Jugador {sortField === "name" && (sortDir === "asc" ? "▲" : "▼")}
              </th>
              <th className="px-3 py-3 text-center">Posición</th>
              <th onClick={() => handleSort("age")} className="px-3 py-3 text-center cursor-pointer hover:text-white">
                Edad {sortField === "age" && (sortDir === "asc" ? "▲" : "▼")}
              </th>
              <th onClick={() => handleSort("overall")} className="px-3 py-3 text-center cursor-pointer hover:text-white">
                OVR {sortField === "overall" && (sortDir === "asc" ? "▲" : "▼")}
              </th>
              <th onClick={() => handleSort("potential")} className="px-3 py-3 text-center text-cyan-400 font-bold cursor-pointer hover:text-cyan-300">
                Potencial {sortField === "potential" && (sortDir === "asc" ? "▲" : "▼")}
              </th>
              <th className="px-4 py-3 text-right">Valor Estimado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map((p) => (
              <tr key={`${p.kind}-${p.playerid}`} className="transition hover:bg-white/[0.03]">
                <td className="px-4 py-3 font-bold text-white">{p.name}</td>
                <td className="px-3 py-3 text-center text-xs font-bold text-cyan-400">{posName(p.position)}</td>
                <td className="font-num px-3 py-3 text-center text-muted">{p.age}</td>
                <td className="px-3 py-3 text-center font-num font-bold text-white">{p.overall ?? "—"}</td>
                <td className="px-3 py-3 text-center font-num font-black text-lime-400">{p.potential ?? "—"}</td>
                <td className="px-4 py-3 text-right font-num text-xs text-cyan-300">
                  {p.value_exact != null ? formatMoney(p.value_exact) : p.value_est != null ? `~${formatMoney(p.value_est)}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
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