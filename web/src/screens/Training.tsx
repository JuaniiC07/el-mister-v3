import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getTrainingOverview,
  getTrainingDevelopment,
  saveTrainingSchedule,
  setPlayerDevelopmentPlan,
  executeTraining,
  getTrainingReports,
  type TrainingOverviewRes,
  type TrainingDevelopmentRes,
  type TrainingSessionKey,
  type WeekSchedule,
  type DaySchedule,
  type PlayerDevelopmentItem,
  type SessionImpactDef,
} from "../api/client";
import { Card, OvrPill, Badge, PlayerFace, CmdFeedback } from "../components/ui";

type Tab = "schedule" | "development" | "units" | "reports";

const DAYS_KEYS: Array<{ key: keyof WeekSchedule; label: string; short: string }> = [
  { key: "mon", label: "Lunes", short: "LUN" },
  { key: "tue", label: "Martes", short: "MAR" },
  { key: "wed", label: "Miércoles", short: "MIÉ" },
  { key: "thu", label: "Jueves", short: "JUE" },
  { key: "fri", label: "Viernes", short: "VIE" },
  { key: "sat", label: "Sábado", short: "SÁB" },
  { key: "sun", label: "Domingo", short: "DOM" },
];

export default function Training() {
  const [tab, setTab] = useState<Tab>("schedule");
  const [overview, setOverview] = useState<TrainingOverviewRes | null>(null);
  const [devData, setDevData] = useState<TrainingDevelopmentRes | null>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionFb, setActionFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });

  // Schedule editor state
  const [activeWeek, setActiveWeek] = useState<WeekSchedule | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>("mikes_best");
  const [editingSlot, setEditingSlot] = useState<{ day: keyof WeekSchedule; slot: keyof DaySchedule } | null>(null);

  // Development filters & sort
  const [devFilter, setDevFilter] = useState<string>("ALL");
  const [devSort, setDevSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "overall", dir: "desc" });

  const handleDevSort = (field: string) => {
    setDevSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "potential", "age", "progress", "eta"].includes(field) ? "desc" : "asc",
    }));
  };

  const loadData = async () => {
    try {
      const [ov, dev, rep] = await Promise.all([
        getTrainingOverview(),
        getTrainingDevelopment(),
        getTrainingReports(),
      ]);
      setOverview(ov);
      setDevData(dev);
      setReports(rep.reports || []);
      if (ov.schedule?.week) {
        setActiveWeek(ov.schedule.week);
        setSelectedPreset(ov.schedule.preset_key || "mikes_best");
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleApplyPreset = async (presetKey: string) => {
    if (!overview) return;
    const preset = overview.presets.find((p) => p.key === presetKey);
    if (!preset) return;
    setSelectedPreset(presetKey);
    setActiveWeek(preset.week);
    setActionFb({ kind: "busy", text: `Aplicando plantilla ${preset.name}…` });
    try {
      const res = await saveTrainingSchedule({ presetKey, week: preset.week, name: preset.name });
      setOverview((prev) => (prev ? { ...prev, schedule: res.schedule, metrics: res.metrics } : null));
      setActionFb({ kind: "ok", text: `Horario actualizado a «${preset.name}».` });
    } catch (e) {
      setActionFb({ kind: "error", text: `Error al guardar horario: ${String(e)}` });
    }
  };

  const handleSlotChange = async (newSession: TrainingSessionKey) => {
    if (!editingSlot || !activeWeek) return;
    const updatedWeek: WeekSchedule = {
      ...activeWeek,
      [editingSlot.day]: {
        ...activeWeek[editingSlot.day],
        [editingSlot.slot]: newSession,
      },
    };
    setActiveWeek(updatedWeek);
    setEditingSlot(null);
    try {
      const res = await saveTrainingSchedule({ week: updatedWeek, presetKey: "custom", name: "Horario Personalizado" });
      setOverview((prev) => (prev ? { ...prev, schedule: res.schedule, metrics: res.metrics } : null));
      setSelectedPreset("custom");
    } catch (e) {
      console.error(e);
    }
  };

  const handleExecuteTraining = async (mode: "week" | "day") => {
    if (loading) return;
    setLoading(true);
    setActionFb({ kind: "busy", text: `Simulando ${mode === "week" ? "semana" : "sesión"} de entrenamiento…` });
    try {
      const res = await executeTraining(mode);
      setActionFb({
        kind: "ok",
        text: `¡${mode === "week" ? "Semana" : "Sesión"} completada! ${res.improvements.length > 0 ? `🎉 ${res.improvements.length} jugador(es) subieron de valoración.` : "Plantel acondicionado."}`,
      });
      await loadData();
    } catch (e) {
      setActionFb({ kind: "error", text: `Error en la simulación: ${String(e)}` });
    } finally {
      setLoading(false);
    }
  };

  const handlePlanChange = async (playerId: number, planKey: string) => {
    try {
      await setPlayerDevelopmentPlan(playerId, { planKey });
      const updated = await getTrainingDevelopment();
      setDevData(updated);
    } catch (e) {
      alert(`No se pudo cambiar el plan: ${String(e)}`);
    }
  };

  const handleWorkloadChange = async (playerId: number, workload: string) => {
    try {
      await setPlayerDevelopmentPlan(playerId, { workload });
      const updated = await getTrainingDevelopment();
      setDevData(updated);
    } catch (e) {
      alert(`No se pudo cambiar la carga: ${String(e)}`);
    }
  };

  const metrics = overview?.metrics;
  const catalog = overview?.catalog;

  return (
    <div className="flex flex-col gap-4">
      {/* ── Header Principal ──────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-white/5 bg-surface px-6 py-4 shadow-sm">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold uppercase tracking-tight text-text">Entrenamientos</h1>
          <span className="text-sm text-muted">Cargas semanales, roles y planes de desarrollo</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => handleExecuteTraining("day")}
            disabled={loading}
            className="rounded-xl border border-white/10 bg-surface2 px-3.5 py-2 text-xs font-bold text-muted hover:border-accent/40 hover:text-text transition disabled:opacity-50"
          >
            🏃 Sesión Diaria
          </button>
          <button
            onClick={() => handleExecuteTraining("week")}
            disabled={loading}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-on-accent hover:brightness-110 transition shadow-md disabled:opacity-50"
          >
            ⚡ Ejecutar Semana de Entrenamiento
          </button>
        </div>
      </div>

      {actionFb.text && <CmdFeedback kind={actionFb.kind} text={actionFb.text} />}

      {/* ── Tabs de Navegación ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 pb-2">
        <TabBtn active={tab === "schedule"} onClick={() => setTab("schedule")}>
          📅 Planificación Semanal (Schedules)
        </TabBtn>
        <TabBtn active={tab === "development"} onClick={() => setTab("development")} count={devData?.players.length}>
          📈 Planes de Desarrollo (Development)
        </TabBtn>
        <TabBtn active={tab === "units"} onClick={() => setTab("units")}>
          🛡️ Unidades y Cargas (Units)
        </TabBtn>
        <TabBtn active={tab === "reports"} onClick={() => setTab("reports")} count={reports.length}>
          📋 Reportes del Cuerpo Técnico
        </TabBtn>
      </div>

      {/* ══ 1. PESTAÑA PLANIFICACIÓN SEMANAL (FM24 STYLE) ══ */}
      {tab === "schedule" && (
        <div className="space-y-4">
          {/* BARRA DE MÉTRICAS DE IMPACTO DINÁMICO (MATCHING FM24) */}
          {metrics && (
            <Card className="p-4 overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">
                    Balance de Cargas del Horario
                  </span>
                  <span className="rounded-full bg-surface2 px-2 py-0.5 text-[10px] text-faint">
                    {overview?.schedule?.name || "Mike's Schedule"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-faint">Plantilla:</span>
                  <select
                    value={selectedPreset}
                    onChange={(e) => handleApplyPreset(e.target.value)}
                    className="rounded-lg border border-white/10 bg-surface2 px-3 py-1 text-xs text-text focus:border-accent focus:outline-none"
                  >
                    {overview?.presets.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                    {selectedPreset === "custom" && <option value="custom">Personalizado</option>}
                  </select>
                </div>
              </div>

              {/* 7 GAUGES SUPERIORES */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-center">
                <MetricGauge
                  label="INJURY RISK"
                  value={metrics.injuryRisk}
                  color={metrics.injuryRisk > 60 ? "bg-bad" : metrics.injuryRisk > 40 ? "bg-warn" : "bg-good"}
                />
                <MetricGauge
                  label="CONDITION"
                  value={metrics.condition}
                  color="bg-amber-400"
                />
                <MetricGauge
                  label="FATIGUE"
                  value={metrics.fatigue}
                  color={metrics.fatigue > 60 ? "bg-bad" : "bg-cyan-400"}
                />
                <MetricGauge
                  label="SHARPNESS"
                  value={metrics.sharpness}
                  color="bg-good"
                />
                <MetricGauge
                  label="TEAM COHESION"
                  value={metrics.cohesion}
                  color="bg-emerald-400"
                />
                <MetricGauge
                  label="HAPPINESS"
                  value={metrics.happiness}
                  color="bg-good"
                />
                <MetricGauge
                  label="FAMILIARITY"
                  value={metrics.familiarity}
                  color="bg-cyan-300"
                />
              </div>
            </Card>
          )}

          {/* GRID DE HORARIOS SEMANALES (LUNES A DOMINGO) */}
          {activeWeek && catalog && (
            <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
              {DAYS_KEYS.map(({ key: dayKey, label, short }) => {
                const day = activeWeek[dayKey];
                const s1 = catalog[day.s1] || catalog.rest;
                const s2 = catalog[day.s2] || catalog.rest;
                const es = catalog[day.es] || catalog.rest;

                return (
                  <div key={dayKey} className="flex flex-col rounded-xl border border-white/10 bg-surface/80 p-2.5 shadow-sm space-y-2">
                    <div className="flex items-center justify-between border-b border-white/5 pb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-text">{short}</span>
                      <span className="text-[10px] text-faint">{label}</span>
                    </div>

                    {/* S1: SESIÓN 1 */}
                    <SessionBlock
                      slotName="S1"
                      session={s1}
                      onClick={() => setEditingSlot({ day: dayKey, slot: "s1" })}
                    />

                    {/* S2: SESIÓN 2 */}
                    <SessionBlock
                      slotName="S2"
                      session={s2}
                      onClick={() => setEditingSlot({ day: dayKey, slot: "s2" })}
                    />

                    {/* ES: SESIÓN EXTRA */}
                    <SessionBlock
                      slotName="ES"
                      session={es}
                      onClick={() => setEditingSlot({ day: dayKey, slot: "es" })}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* CARGAS POR UNIDAD */}
          {metrics && (
            <Card className="p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-3">
                Distribución de Carga por Unidad de Entrenamiento
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <UnitLoadTile name="Porteros (GK)" value={metrics.unitLoads.gk} color="bg-yellow-400" />
                <UnitLoadTile name="Defensas (DEF)" value={metrics.unitLoads.def} color="bg-green-400" />
                <UnitLoadTile name="Centrocampistas (MED)" value={metrics.unitLoads.mid} color="bg-cyan-400" />
                <UnitLoadTile name="Delanteros (DEL)" value={metrics.unitLoads.att} color="bg-red-400" />
              </div>
            </Card>
          )}

          {/* MODAL SELECTOR DE SESIONES */}
          {editingSlot && catalog && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
              <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#0e1620] p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-text uppercase">
                      Cambiar Sesión — {DAYS_KEYS.find((d) => d.key === editingSlot.day)?.label} ({editingSlot.slot.toUpperCase()})
                    </h3>
                    <p className="text-[11px] text-faint">Selecciona el tipo de ejercicio para este bloque</p>
                  </div>
                  <button
                    onClick={() => setEditingSlot(null)}
                    className="rounded-lg bg-surface2 px-2.5 py-1 text-xs text-muted hover:text-text"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[60vh] overflow-y-auto pr-1">
                  {Object.values(catalog).map((item) => (
                    <button
                      key={item.key}
                      onClick={() => handleSlotChange(item.key)}
                      className={`flex flex-col text-left p-3 rounded-xl border transition hover:scale-[1.02] ${
                        activeWeek?.[editingSlot.day]?.[editingSlot.slot] === item.key
                          ? "border-accent bg-accent/15"
                          : "border-white/10 bg-surface hover:bg-surface2"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-text">{item.name}</span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full border ${item.badgeColor}`}>
                          {item.category.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted line-clamp-2 leading-tight">{item.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ 2. PESTAÑA PLANES DE DESARROLLO (EA FC STYLE) ══ */}
      {tab === "development" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {["ALL", "GK", "DEF", "LAT", "MED", "EXT", "DEL"].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setDevFilter(cat)}
                  className={`rounded-full px-3.5 py-1 text-xs font-bold uppercase tracking-wider transition ${
                    devFilter === cat
                      ? "bg-accent text-on-accent shadow-sm"
                      : "border border-white/10 bg-surface text-muted hover:text-text"
                  }`}
                >
                  {cat === "ALL" ? "Todos" : cat}
                </button>
              ))}
            </div>
            <span className="text-xs text-faint">
              {devData?.players.filter((p) => devFilter === "ALL" || p.position_category === catPosMatch(devFilter)).length || 0} jugadores
            </span>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint select-none">
                    <th onClick={() => handleDevSort("name")} className="px-4 py-3 cursor-pointer hover:text-text">
                      Jugador {devSort.field === "name" && (devSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleDevSort("pos")} className="px-3 py-3 text-center cursor-pointer hover:text-text">
                      Pos {devSort.field === "pos" && (devSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleDevSort("age")} className="px-3 py-3 text-center cursor-pointer hover:text-text">
                      Edad {devSort.field === "age" && (devSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleDevSort("overall")} className="px-3 py-3 text-center cursor-pointer hover:text-text text-accent font-bold">
                      OVR / POT {devSort.field === "overall" && (devSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-4 py-3 text-left">Plan de Desarrollo / Rol</th>
                    <th className="px-4 py-3 text-left">Atributos Potenciados</th>
                    <th onClick={() => handleDevSort("progress")} className="px-4 py-3 text-left min-w-[160px] cursor-pointer hover:text-text">
                      Progreso (+1 OVR) {devSort.field === "progress" && (devSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-3 py-3 text-center">Carga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(devData?.players ?? [])
                    .filter((p) => devFilter === "ALL" || p.position_category === catPosMatch(devFilter))
                    .sort((a, b) => {
                      let cmp = 0;
                      if (devSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
                      else if (devSort.field === "potential") cmp = (a.potential ?? 0) - (b.potential ?? 0);
                      else if (devSort.field === "name") cmp = a.name.localeCompare(b.name);
                      else if (devSort.field === "pos") cmp = (a.position_name ?? "").localeCompare(b.position_name ?? "");
                      else if (devSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
                      else if (devSort.field === "progress") {
                        const pctA = (a.progress_xp / Math.max(1, a.target_xp));
                        const pctB = (b.progress_xp / Math.max(1, b.target_xp));
                        cmp = pctA - pctB;
                      }
                      return devSort.dir === "asc" ? cmp : -cmp;
                    })
                    .map((p) => {
                      const pct = Math.min(100, Math.round((p.progress_xp / Math.max(1, p.target_xp)) * 100));

                      return (
                        <tr key={p.playerid} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5">
                            <Link to={`/player/${p.playerid}`} className="flex items-center gap-2.5">
                              <PlayerFace playerid={p.playerid} size="sm" fallback={p.position_name?.charAt(0) ?? "J"} />
                              <div>
                                <span className="font-medium text-text hover:text-accent">{p.name}</span>
                                <div className="text-[10px] text-faint">
                                  Moral: {p.morale} · Forma: {p.form}
                                </div>
                              </div>
                            </Link>
                          </td>

                          <td className="px-3 py-2.5 text-center text-xs font-bold text-accent">
                            {p.position_name}
                          </td>

                          <td className="font-num px-3 py-2.5 text-center text-muted">{p.age}</td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <OvrPill value={p.overall} size="sm" />
                              <span className="text-[11px] text-faint">/ {p.potential}</span>
                            </div>
                          </td>

                          {/* PLAN SELECTOR */}
                          <td className="px-4 py-2.5">
                            <select
                              value={p.plan_key}
                              onChange={(e) => handlePlanChange(p.playerid, e.target.value)}
                              className="w-full max-w-[200px] rounded-lg border border-white/10 bg-surface2 px-2.5 py-1 text-xs font-semibold text-text focus:border-accent focus:outline-none"
                            >
                              {p.available_plans.map((pl) => (
                                <option key={pl.key} value={pl.key}>
                                  {pl.name}
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* TARGET ATTRS */}
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {p.target_attrs.slice(0, 3).map((at) => (
                                <span
                                  key={at}
                                  className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent border border-accent/20"
                                >
                                  {at.slice(0, 5)} +1
                                </span>
                              ))}
                            </div>
                          </td>

                          {/* XP PROGRESS BAR & ETA */}
                          <td className="px-4 py-2.5">
                            <div>
                              <div className="flex justify-between text-[10px] text-faint mb-1">
                                <span className="font-bold text-accent">⚡ {p.eta_weeks} sem para +1</span>
                                <span>{pct}%</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface3">
                                <div
                                  className="h-full bg-gradient-to-r from-accent to-cyan-300 rounded-full transition-all duration-300"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* WORKLOAD */}
                          <td className="px-3 py-2.5 text-center">
                            <select
                              value={p.workload}
                              onChange={(e) => handleWorkloadChange(p.playerid, e.target.value)}
                              className="rounded-lg border border-white/10 bg-surface2 px-2 py-1 text-[10px] text-muted focus:border-accent"
                            >
                              <option value="normal">Normal</option>
                              <option value="double">Doble (+XP)</option>
                              <option value="light">Ligera</option>
                              <option value="rest">Descanso</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ══ 3. PESTAÑA UNIDADES Y CARGAS (UNITS) ══ */}
      {tab === "units" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <UnitColumn title="Porteros (GK)" unitCat="GK" players={devData?.players || []} onWorkload={handleWorkloadChange} />
          <UnitColumn title="Defensas (DEF & LAT)" unitCat="DEF" players={devData?.players || []} onWorkload={handleWorkloadChange} />
          <UnitColumn title="Centrocampistas (MED)" unitCat="MED" players={devData?.players || []} onWorkload={handleWorkloadChange} />
          <UnitColumn title="Delanteros y Extremos (DEL & EXT)" unitCat="DEL" players={devData?.players || []} onWorkload={handleWorkloadChange} />
        </div>
      )}

      {/* ══ 4. PESTAÑA REPORTES DEL CUERPO TÉCNICO ══ */}
      {tab === "reports" && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <Card className="p-10 text-center">
              <p className="text-sm font-semibold text-text">Sin reportes registrados</p>
              <p className="mt-1 text-xs text-faint">
                Ejecuta una semana de entrenamiento para que los preparadores físicos emitan el primer informe.
              </p>
            </Card>
          ) : (
            reports.map((rep, idx) => (
              <Card key={rep.id || idx} className="p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-text">Reporte del Cuerpo Técnico</span>
                    <Badge tone="accent">Nota {rep.overall_rating || "7.5"}</Badge>
                  </div>
                  <span className="text-[11px] text-faint">{rep.game_date || "Reciente"}</span>
                </div>

                <p className="text-xs text-muted leading-relaxed">{rep.summary}</p>

                {rep.improvements && rep.improvements.length > 0 && (
                  <div className="rounded-xl border border-good/30 bg-good/10 p-3">
                    <span className="text-xs font-bold text-good block mb-1.5">🎉 Subidas de Media y Progresión:</span>
                    <div className="space-y-1 text-xs text-text">
                      {rep.improvements.map((im: any, i: number) => (
                        <div key={i} className="flex items-center gap-2">
                          <span className="font-bold text-accent">{im.name}</span>
                          <span>subió a OVR {im.newOvr}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rep.standouts && rep.standouts.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-faint">⭐ Destacados en la sesión:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted">
                      {rep.standouts.map((st: any, i: number) => (
                        <div key={i} className="rounded-lg bg-surface2/60 p-2">
                          <span className="font-bold text-text">{st.name}:</span> {st.note}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rep.concerns && rep.concerns.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-warn">⚠️ Alertas de fatiga:</span>
                    <div className="space-y-1 text-xs text-warn/80">
                      {rep.concerns.map((co: any, i: number) => (
                        <div key={i} className="rounded-lg bg-warn/10 p-2">
                          <span className="font-bold">{co.name}:</span> {co.note}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Componentes auxiliares ──────────────────────────────────────────────────

function SessionBlock({
  slotName,
  session,
  onClick,
}: {
  slotName: string;
  session: SessionImpactDef;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full rounded-xl border p-2 text-left transition hover:scale-[1.02] ${session.badgeColor} shadow-sm`}
    >
      <div className="flex items-center justify-between text-[9px] font-bold opacity-75 mb-0.5">
        <span>{slotName}</span>
        <span>{session.category.toUpperCase()}</span>
      </div>
      <div className="text-xs font-bold truncate">{session.name}</div>
    </button>
  );
}

function MetricGauge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-surface2/50 border border-white/5">
      <span className="text-[9px] font-bold uppercase tracking-wider text-faint mb-1">{label}</span>
      <div className="h-2 w-16 overflow-hidden rounded-full bg-surface3 mb-1">
        <div className={`h-full ${color} rounded-full`} style={{ width: `${value}%` }} />
      </div>
      <span className="font-num text-xs font-bold text-text">{value}%</span>
    </div>
  );
}

function UnitLoadTile({ name, value, color }: { name: string; value: number; color: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-surface2/40 p-3 space-y-1.5">
      <div className="flex justify-between text-xs">
        <span className="font-medium text-text">{name}</span>
        <span className="font-bold font-num text-accent">{value}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface3">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function UnitColumn({
  title,
  unitCat,
  players,
  onWorkload,
}: {
  title: string;
  unitCat: "GK" | "DEF" | "MED" | "DEL";
  players: PlayerDevelopmentItem[];
  onWorkload: (playerId: number, wl: string) => void;
}) {
  const filtered = players.filter((p) => {
    if (unitCat === "GK") return p.position_category === "GK";
    if (unitCat === "DEF") return p.position_category === "DEF" || p.position_category === "LAT";
    if (unitCat === "MED") return p.position_category === "MED";
    return p.position_category === "DEL" || p.position_category === "EXT";
  });

  return (
    <Card className="p-3.5 flex flex-col space-y-3">
      <div className="flex items-center justify-between border-b border-white/5 pb-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">{title}</span>
        <Badge tone="accent">{filtered.length}</Badge>
      </div>

      <div className="space-y-2 max-h-[550px] overflow-y-auto pr-1">
        {filtered.map((p) => (
          <div key={p.playerid} className="rounded-xl border border-white/5 bg-surface2/50 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PlayerFace playerid={p.playerid} size="sm" fallback={p.position_name?.charAt(0) ?? "J"} />
                <span className="text-xs font-bold text-text truncate max-w-[110px]">{p.name}</span>
              </div>
              <OvrPill value={p.overall} size="sm" />
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px] text-faint">
              <div>Condición: <span className="font-bold text-text">{p.fitness}%</span></div>
              <div>Ritmo: <span className="font-bold text-text">{p.sharpness}%</span></div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[9px] text-faint">Carga:</span>
              <select
                value={p.workload}
                onChange={(e) => onWorkload(p.playerid, e.target.value)}
                className="rounded bg-surface3 px-2 py-0.5 text-[10px] text-text border border-white/10"
              >
                <option value="normal">Normal</option>
                <option value="double">Doble</option>
                <option value="light">Ligera</option>
                <option value="rest">Descanso</option>
              </select>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function TabBtn({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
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
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? "bg-black/20 text-on-accent" : "bg-surface2 text-faint"}`}>
          {count}
        </span>
      )}
    </button>
  );
}

function catPosMatch(filter: string): string {
  return filter;
}
