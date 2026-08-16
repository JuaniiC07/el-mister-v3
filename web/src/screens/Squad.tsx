import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, startNegotiationSessionApi, type SquadPlayer, type Negotiation } from "../api/client";
import { OvrPill, Bar, formatMoney, PlayerFace, TeamCrest, NationFlag } from "../components/ui";
import { ConditionEditor } from "../components/ConditionEditor";
import { LoanBadge } from "../components/LoanBadge";
import { formatPosEs } from "./Formacion";
import { RemoteChatModal } from "../components/RemoteChatModal";

interface SquadRes {
  squad: SquadPlayer[];
  saveUid: string;
}

const FILTERS = ["TODOS", "POR", "DEF", "MED", "DEL", "CEDIDOS"] as const;

const GROUP_ORDER: Record<string, number> = { POR: 0, DEF: 1, MED: 2, DEL: 3, SUB: 4 };

function groupOf(p: SquadPlayer): string {
  const name = (p.position_name ?? "").toUpperCase().trim();
  if (["GK", "POR", "PO"].includes(name)) return "POR";
  if (["CB", "RCB", "LCB", "RB", "LB", "RWB", "LWB", "SW", "DEF", "DFC", "LD", "LI", "CAD", "CAI", "DFD", "DFI", "LIB"].includes(name)) return "DEF";
  if (["CDM", "RDM", "LDM", "CM", "RCM", "LCM", "CAM", "RAM", "LAM", "RM", "LM", "MID", "MCD", "MC", "MCO", "MD", "MI", "MED"].includes(name)) return "MED";
  if (["ST", "RS", "LS", "CF", "RF", "LF", "RW", "LW", "FWD", "DC", "SD", "ED", "EI", "DEL"].includes(name)) return "DEL";

  const pos = Number(p.position);
  if (pos === 0) return "POR";
  if (pos >= 1 && pos <= 7) return "DEF";
  if (pos >= 8 && pos <= 18) return "MED";
  if (pos >= 19 && pos <= 26) return "DEL";

  return "MED";
}

function posColor(p: SquadPlayer): string {
  const g = groupOf(p);
  if (g === "POR") return "pos-gk";
  if (g === "DEF") return "pos-def";
  if (g === "MED") return "pos-mid";
  return "pos-fwd";
}

function dotClass(p: SquadPlayer): string {
  const g = groupOf(p);
  if (g === "POR") return "bg-yellow-500";
  if (g === "DEF") return "bg-green-500";
  if (g === "MED") return "bg-cyan-400";
  return "bg-red-400";
}

type SquadSortKey = "pos" | "name" | "age" | "overall" | "potential" | "wage" | "value" | "goals" | "assists" | "nationality";

function SortTh({ label, field, currentField, currentDir, onSort, align = "left", className = "" }: { label: string, field: SquadSortKey, currentField: SquadSortKey, currentDir: "asc" | "desc", onSort: (f: SquadSortKey) => void, align?: "left" | "center" | "right", className?: string }) {
  return (
    <th className={`px-3 py-2.5 cursor-pointer hover:text-text transition-colors ${align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left"} ${className}`} onClick={() => onSort(field)}>
      <div className={`flex items-center gap-1 ${align === "center" ? "justify-center" : align === "right" ? "justify-end" : ""}`}>
        {label}
        {currentField === field && (<span>{currentDir === "asc" ? "▲" : "▼"}</span>)}
      </div>
    </th>
  );
}

export default function Squad() {
  const [data, setData] = useState<SquadRes>({ squad: [], saveUid: "" });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("TODOS");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SquadSortKey>("pos");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selected, setSelected] = useState<SquadPlayer | null>(null);
  const [neg, setNeg] = useState<Negotiation | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);

  const handleStartRenewal = async (playerid: number) => {
    setChatLoading(true);
    try {
      const res = await startNegotiationSessionApi("renewal", playerid);
      setNeg(res.negotiation);
      setIsChatOpen(true);
    } catch (e) {
      alert(`No se pudo iniciar la renovación: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setChatLoading(false);
    }
  };

  const handleSort = (key: SquadSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      if (["overall", "potential", "wage", "value", "goals", "assists", "age"].includes(key)) {
        setSortDir("desc");
      } else {
        setSortDir("asc");
      }
    }
  };

  useEffect(() => {
    api<SquadRes>("/squad").then(setData).catch(console.error);
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    const list = data.squad.filter((p) => {
      if (filter === "CEDIDOS") {
        if (!p.loaned_out && !p.is_loaned_in) return false;
      } else if (filter !== "TODOS") {
        const group = groupOf(p);
        if (group !== filter) return false;
      }
      if (q && !p.name.toLowerCase().includes(q) && !p.position_name.toLowerCase().includes(q)) return false;
      return true;
    });

    return list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "pos") {
        cmp = (GROUP_ORDER[groupOf(a)] ?? 4) - (GROUP_ORDER[groupOf(b)] ?? 4);
        if (cmp === 0) cmp = (b.overall ?? 0) - (a.overall ?? 0);
      } else if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "age") {
        cmp = (a.age ?? 0) - (b.age ?? 0);
      } else if (sortKey === "overall") {
        cmp = (a.overall ?? 0) - (b.overall ?? 0);
      } else if (sortKey === "potential") {
        cmp = (a.potential ?? 0) - (b.potential ?? 0);
      } else if (sortKey === "wage") {
        cmp = (a.wage ?? 0) - (b.wage ?? 0);
      } else if (sortKey === "value") {
        cmp = (a.value ?? 0) - (b.value ?? 0);
      } else if (sortKey === "goals") {
        cmp = (a.goals ?? 0) - (b.goals ?? 0);
      } else if (sortKey === "assists") {
        cmp = (a.assists ?? 0) - (b.assists ?? 0);
      } else if (sortKey === "nationality") {
        cmp = (a.nationality_name ?? "").localeCompare(b.nationality_name ?? "");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data.squad, filter, query, sortKey, sortDir]);

  useEffect(() => {
    if (filtered.length > 0 && !filtered.find((p) => p.playerid === selected?.playerid)) {
      setSelected(filtered[0]);
    }
  }, [filtered, selected]);

  const ovrs = data.squad.map((p) => p.overall).filter((v): v is number => v != null);
  const ages = data.squad.map((p) => Number(p.age)).filter((a) => a > 0);
  const totalValue = data.squad.reduce((s, p) => s + (p.value ?? 0), 0);
  const totalWage = data.squad.reduce((s, p) => s + (p.wage ?? 0), 0);
  const avgOvr = ovrs.length ? (ovrs.reduce((a, b) => a + b, 0) / ovrs.length).toFixed(1) : "—";
  const avgAge = ages.length ? (ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1) : "—";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold uppercase tracking-tight">Plantilla</h1>
          <span className="text-sm text-muted">{data.squad.length} jugadores</span>
        </div>
        <div className="flex items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                filter === f
                  ? "bg-accent text-on-accent"
                  : "border border-white/10 bg-surface text-muted hover:border-accent/40 hover:text-text"
              }`}
            >
              {f}
            </button>
          ))}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar..."
            className="ml-2 w-44 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-text placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Media del Plantel</div>
          <div className="font-num text-xl font-bold text-accent">{avgOvr}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Edad Promedio</div>
          <div className="font-num text-xl font-bold text-text">{avgAge}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Valor Total</div>
          <div className="font-num text-xl font-bold text-text">{formatMoney(totalValue)}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Gasto Salarial / sem</div>
          <div className="font-num text-xl font-bold text-text">{formatMoney(totalWage)}</div>
        </div>
      </div>

      <div className="flex gap-4">
        <div className="min-w-0 flex-1 overflow-hidden rounded-[var(--radius-card)] border border-white/5 bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint">
                  <th className="w-10 px-3 py-2.5 text-center">#</th>
                  <SortTh label="Jugador" field="name" currentField={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <SortTh label="Pos" field="pos" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="Edad" field="age" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="Nac" field="nationality" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="OVR" field="overall" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="Pot" field="potential" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" className="hidden sm:table-cell" />
                  <SortTh label="Salario" field="wage" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="right" className="hidden md:table-cell" />
                  <SortTh label="Valor" field="value" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="right" className="hidden lg:table-cell" />
                  <SortTh label="Goles" field="goals" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" className="hidden md:table-cell" />
                  <SortTh label="Asist" field="assists" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" className="hidden md:table-cell" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filtered.map((p, i) => {
                  const isActive = selected?.playerid === p.playerid;
                  return (
                    <tr
                      key={p.playerid}
                      onClick={() => setSelected(p)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? "gaffer-row-selected" : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <td className="font-num px-3 py-2 text-center text-faint">{i + 1}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <PlayerFace
                            playerid={p.playerid}
                            size="sm"
                            fallback={<span className={`size-1.5 rounded-full ${dotClass(p)}`} />}
                          />
                          <Link
                            to={`/player/${p.playerid}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-medium text-text hover:text-accent transition-colors"
                          >
                            {p.name}
                          </Link>
                          {p.loaned_out ? (
                            <LoanBadge direction="out" teamId={p.loan_team_id} teamName={p.loan_team_name} />
                          ) : p.is_loaned_in ? (
                            <LoanBadge direction="in" teamId={p.loan_team_id} teamName={p.loan_team_name} />
                          ) : null}
                        </div>
                      </td>
                      <td className={`px-3 py-2 text-center text-xs font-semibold ${posColor(p)}`}>
                        <div className="flex flex-col items-center leading-none">
                          <span>{formatPosEs(p.position_name)}</span>
                          {p.secondary_positions && p.secondary_positions.length > 0 && (
                            <span className="mt-0.5 text-[10px] text-faint font-normal">
                              {p.secondary_positions.map((sp) => formatPosEs(sp)).join(" · ")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-num px-3 py-2 text-center text-muted">{p.age}</td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className="inline-flex items-center justify-center"
                          title={p.nationality_name || "—"}
                        >
                          <NationFlag code={p.nationality_code} size="sm" />
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <OvrPill value={p.overall} size="sm" />
                      </td>
                      <td className="font-num hidden px-3 py-2 text-center text-muted sm:table-cell">{p.potential}</td>
                      <td className="font-num hidden px-3 py-2 text-right text-muted md:table-cell">{formatMoney(p.wage)}</td>
                      <td className="font-num hidden px-3 py-2 text-right text-muted lg:table-cell">{formatMoney(p.value)}</td>
                      <td className="font-num hidden px-3 py-2 text-center text-muted md:table-cell">{p.goals}</td>
                      <td className="font-num hidden px-3 py-2 text-center text-muted md:table-cell">{p.assists}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {selected && (
          <div className="hidden w-72 shrink-0 animate-slide-in-right lg:block">
            <div className="sticky top-20 rounded-[var(--radius-card)] border border-white/5 bg-surface p-5">
              <div className="mb-4 text-center">
                <PlayerFace
                  playerid={selected.playerid}
                  size="xl"
                  fallback={selected.position_name}
                  className="mx-auto mb-3"
                />
                <h3 className="text-base font-bold text-text">{selected.name}</h3>
                <p className="mt-0.5 flex items-center justify-center gap-1.5 text-xs text-muted">
                  <NationFlag code={selected.nationality_code} size="sm" />
                  {selected.nationality_name || "—"}
                </p>
                <p className="text-xs text-muted">{formatPosEs(selected.position_name)} · {selected.age} años</p>
                <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-faint">
                  <TeamCrest teamid={selected.team_id} size="sm" fallback="" />
                  {selected.team_name}
                </p>
              </div>

              <div className="mb-4 grid grid-cols-3 gap-2">
                <div className="gaffer-stat-tile">
                  <div className="font-num text-xl font-bold text-accent">{selected.overall}</div>
                  <div className="text-[9px] uppercase tracking-wider text-faint">OVR</div>
                </div>
                <div className="gaffer-stat-tile">
                  <div className="font-num text-xl font-bold text-text">{selected.potential}</div>
                  <div className="text-[9px] uppercase tracking-wider text-faint">POT</div>
                </div>
                <div className="gaffer-stat-tile">
                  <div className="font-num text-sm font-bold text-text">{formatMoney(selected.value)}</div>
                  <div className="text-[9px] uppercase tracking-wider text-faint">VAL</div>
                </div>
              </div>

              <div className="mb-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-faint">Salary</span>
                  <span className="font-num font-medium text-text">{formatMoney(selected.wage)}/wk</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-faint">Contract</span>
                  <span className="font-num text-text">{selected.contract_end ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-faint">Goals</span>
                  <span className="font-num font-semibold text-text">{selected.goals}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-faint">Assists</span>
                  <span className="font-num text-text">{selected.assists}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-faint">Avg Rating</span>
                  <span className="font-num font-semibold text-text">
                    {selected.avg != null ? selected.avg.toFixed(1) : "—"}
                  </span>
                </div>
              </div>

              <div className="mb-3">
                <div className="mb-1 flex items-center justify-between text-[10px] text-faint">
                  <span>Overall</span>
                  <span className="font-num">{selected.overall}</span>
                </div>
                <Bar value={selected.overall} />
              </div>

              <div className="mb-4">
                <div className="mb-1 flex items-center justify-between text-[10px] text-faint">
                  <span>Potential</span>
                  <span className="font-num">{selected.potential}</span>
                </div>
                <Bar value={selected.potential} />
              </div>

              <div className="flex flex-col gap-2">
                <Link
                  to={`/player/${selected.playerid}`}
                  className="w-full rounded-lg bg-accent px-3 py-2 text-center text-xs font-semibold text-on-accent transition hover:brightness-110"
                >
                  VER PERFIL COMPLETO
                </Link>
                <button
                  onClick={() => handleStartRenewal(selected.playerid)}
                  disabled={chatLoading}
                  className="w-full rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-center text-xs font-bold text-cyan-300 transition hover:bg-cyan-900/50 disabled:opacity-50"
                >
                  💬 RENOVAR CONTRATO
                </button>
              </div>

              {/* Condiciones del jugador (solo lectura + hablar) */}
              <div className="mt-4 border-t border-white/5 pt-4">
                <div className="mb-3 text-[10px] font-bold uppercase tracking-wider text-faint">
                  Condición
                </div>
                <ConditionEditor
                  player={{
                    playerid: selected.playerid,
                    name: selected.name,
                    morale: selected.morale ?? 65,
                    form: selected.form ?? 50,
                    fitness: selected.fitness ?? 75,
                    sharpness: selected.sharpness ?? 50,
                  }}
                  onTalked={(newMorale) => {
                    const squad = data.squad.map((p) =>
                      p.playerid === selected.playerid ? { ...p, morale: newMorale } : p,
                    );
                    setData((d) => ({ ...d, squad }));
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom stats bar */}
      <div className="grid grid-cols-5 gap-3">
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Squad Size</div>
          <div className="font-num mt-1 text-2xl font-bold text-text">{data.squad.length}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Avg Age</div>
          <div className="font-num mt-1 text-2xl font-bold text-text">{avgAge}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Squad Value</div>
          <div className="font-num mt-1 text-2xl font-bold text-text">{formatMoney(totalValue)}</div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Wage Budget</div>
          <div className="font-num mt-1 text-2xl font-bold text-text">{formatMoney(totalWage)}<span className="text-xs text-faint">/wk</span></div>
        </div>
        <div className="gaffer-stat-tile">
          <div className="text-[10px] uppercase tracking-wider text-faint">Avg OVR</div>
          <div className="font-num mt-1 text-2xl font-bold text-accent">{avgOvr}</div>
        </div>
      </div>

      <RemoteChatModal
        negotiation={neg}
        isOpen={isChatOpen}
        onClose={() => {
          setIsChatOpen(false);
          api<SquadRes>("/squad").then(setData).catch(console.error);
        }}
        onNegotiationUpdate={(updated) => setNeg(updated)}
      />
    </div>
  );
}
