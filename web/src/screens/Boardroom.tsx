import { useEffect, useMemo, useState } from "react";
import { api, type LeagueRes, type LeagueTeam, type CareerDetail } from "../api/client";
import { Card, Bar, CmdFeedback, formatMoney, TeamCrest } from "../components/ui";
import { useCommand } from "../hooks/useCommand";

interface ClubRes {
  club: {
    teamid: number;
    name: string;
    league: string | null;
    transfer_budget?: number;
    wage_budget?: number;
    reputation?: number;
  } | null;
}
interface SquadRes {
  squad: Array<{ age: number; overall: number }>;
}
interface CareerRes {
  career: CareerDetail | null;
}

const TARGET_BY_REP: Record<number, number> = { 5: 4, 4: 6, 3: 8, 2: 10, 1: 17 };

function normRep(rep: number | undefined): number | undefined {
  if (!rep || rep <= 0) return undefined;
  return rep > 5 ? rep / 2 : rep;
}

function targetFor(rep: number | undefined): number {
  const r = normRep(rep);
  if (!r) return 10;
  return TARGET_BY_REP[Math.max(1, Math.min(5, Math.round(r)))] ?? 10;
}

function confidence(position: number | null, target: number, rep: number | undefined): number {
  const r = normRep(rep) ?? 2;
  if (position == null) return Math.min(80, 45 + r * 6);
  const gap = target - position;
  let c = 62 + gap * 8;
  if (position <= 4) c += 5;
  if (gap >= 4) c += 5;
  return Math.max(15, Math.min(100, Math.round(c)));
}

const BOARD_MEMBERS = [
  { name: "Presidente", role: "CHAIRMAN", color: "text-red-400", quote: "Los resultados hablan por sí solos." },
  { name: "Director Financiero", role: "FINANCE DIRECTOR", color: "text-blue-400", quote: "Manteniendo un ojo en las cuentas." },
  { name: "Director Deportivo", role: "SPORTING DIRECTOR", color: "text-green-400", quote: "Sin quejas por ahora." },
];

export default function Boardroom() {
  const [club, setClub] = useState<ClubRes>({ club: null });
  const [squad, setSquad] = useState<SquadRes>({ squad: [] });
  const [league, setLeague] = useState<LeagueRes>({ standings: [], user_teamid: null, league: null, saveUid: null });
  const [career, setCareer] = useState<CareerRes>({ career: null });
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const { fb: budgetFb, enqueue: enqueueBudget } = useCommand();

  const reload = () => {
    api<ClubRes>("/club").then(setClub).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
  };

  const applyBudget = async () => {
    const value = Number(budgetDraft);
    if (!Number.isFinite(value) || value < 0) return;
    await enqueueBudget("set_transfer_budget", { value });
    setEditingBudget(false);
    reload();
  };

  useEffect(() => {
    api<ClubRes>("/club").then(setClub).catch(console.error);
    api<SquadRes>("/squad").then(setSquad).catch(console.error);
    api<LeagueRes>("/league").then(setLeague).catch(console.error);
    api<CareerRes>("/careers/active").then(setCareer).catch(console.error);
  }, []);

  const rep = club.club?.reputation;
  const target = targetFor(rep);

  const userRow = useMemo<LeagueTeam | null>(
    () => league.standings.find((t) => t.teamid === league.user_teamid) ?? null,
    [league],
  );
  const position = userRow ? league.standings.indexOf(userRow) + 1 : null;
  const computedConf = confidence(position, target, rep);

  // Confianza persistida desde la carrera (rueda de prensa) si existe; si no, calculada.
  const careerConf = career.career?.board_confidence ?? null;
  const conf = careerConf != null ? careerConf : computedConf;
  const morale = career.career?.team_morale ?? 65;

  const youngShare = useMemo(() => {
    if (squad.squad.length === 0) return 0;
    const young = squad.squad.filter((p) => Number(p.age) > 0 && Number(p.age) <= 23).length;
    return Math.round((young / squad.squad.length) * 100);
  }, [squad.squad]);

  const budget = club.club?.transfer_budget;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold uppercase tracking-tight">Board Room</h1>
          <p className="text-xs text-muted">{league.league ?? "—"}</p>
        </div>
        <div className="text-right">
          <div className="font-num text-2xl font-bold text-accent">{conf}%</div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-faint">
            {conf >= 60 ? "STABLE" : conf >= 40 ? "UNREST" : "CRISIS"}
          </div>
        </div>
      </div>

      <div className="flex gap-5">
        {/* Left: Board info */}
        <div className="w-80 shrink-0 space-y-4">
          <Card className="p-5">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-faint">The Board</span>
              <span className="rounded bg-warn-soft px-1.5 py-0.5 text-[9px] font-bold text-warn">UPSTAIRS</span>
            </div>
            <h2 className="text-xl font-bold text-text">Demanding</h2>
            <h2 className="text-xl font-bold text-accent">& ruthless</h2>
            <p className="mt-2 text-xs text-muted">
              Esperan ganar — ya. Sin excusas, sin segundas oportunidades.
            </p>
          </Card>

          <Card className="p-5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Board Confidence</div>
            <div className="font-num my-2 text-4xl font-bold text-text">{conf}%</div>
            <Bar value={conf} />
            <p className="mt-2 text-xs text-faint">
              {conf >= 60 ? "La junta apoya el proyecto." : "Situación delicada."}
              {position != null && (
                <> {club.club?.name} marcha {position}º, objetivo Top {target}.</>
              )}
              {careerConf != null && (
                <span className="ml-1 text-accent-soft">· afectada por la rueda de prensa</span>
              )}
            </p>
          </Card>

          <Card className="p-5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Dressing Room</div>
            <div className="font-num my-2 text-4xl font-bold text-text">{morale}%</div>
            <Bar value={morale} />
            <p className="mt-2 text-xs text-faint">
              {morale >= 70 ? "Vestuario unido y con hambre." : morale >= 50 ? "Ánimo templado." : "Hay descontento en el grupo."}
            </p>
          </Card>

          <Card className="p-5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-faint">Your Standing</div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1"><Bar value={conf} /></div>
              <span className="font-num text-sm font-bold text-text">
                {conf >= 70 ? "Solid" : conf >= 50 ? "Good" : "At risk"}
              </span>
            </div>
            <p className="mt-2 text-xs text-faint">
              Has ganado derecho a tener voz — elige tus batallas.
            </p>
          </Card>
        </div>

        {/* Right: Members + Objectives + Table */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* Board members */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <span className="h-4 w-0.5 rounded-full bg-accent" />
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-faint">Across The Table</h2>
            </div>
            <div className="space-y-3">
              {BOARD_MEMBERS.map((m) => (
                <Card key={m.name} className="flex items-center gap-4 p-4">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface2 text-sm font-bold text-muted">
                    {m.name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-text">{m.name}</span>
                      <span className={`text-[10px] font-bold uppercase tracking-wider ${m.color}`}>{m.role}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">"{m.quote}"</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="mb-1 h-1.5 w-20 overflow-hidden rounded-full bg-surface3">
                      <div className="h-full rounded-full bg-good" style={{ width: `${Math.min(100, conf + 10)}%` }} />
                    </div>
                    <span className="text-[10px] font-bold text-good">ONSIDE</span>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Season objectives */}
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="h-4 w-0.5 rounded-full bg-accent" />
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-faint">Season Objective</h2>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-text">
                  Top {target} finish
                  <span className="ml-2 rounded bg-good-soft px-2 py-0.5 text-[10px] font-bold text-good">ON COURSE</span>
                </h3>
                {position != null && (
                  <div className="mt-2 flex items-center gap-4">
                    <div className="text-center">
                      <div className="text-[10px] text-faint">POS</div>
                      <div className="font-num text-lg font-bold text-accent">{position}º</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] text-faint">PJ</div>
                      <div className="font-num text-lg font-bold text-text">{userRow?.played ?? 0}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] text-faint">PTS</div>
                      <div className="font-num text-lg font-bold text-text">{userRow?.pts ?? 0}</div>
                    </div>
                  </div>
                )}
              </div>
              <div className="text-right text-xs text-muted">
                <div className="flex items-center justify-end gap-2">
                  <span>Presupuesto:</span>
                  {editingBudget ? (
                    <span className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={budgetDraft}
                        autoFocus
                        onChange={(e) => setBudgetDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void applyBudget();
                          if (e.key === "Escape") setEditingBudget(false);
                        }}
                        className="w-32 rounded-md border border-white/10 bg-surface2 px-2 py-0.5 font-num text-right text-xs font-bold text-text focus:border-accent focus:outline-none"
                      />
                      <button
                        onClick={() => void applyBudget()}
                        className="rounded-md bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110"
                      >
                        OK
                      </button>
                      <button
                        onClick={() => setEditingBudget(false)}
                        className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted transition hover:text-text"
                      >
                        X
                      </button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <span className="font-num font-bold text-text">{formatMoney(budget)}</span>
                      <button
                        onClick={() => {
                          setBudgetDraft(budget != null ? String(budget) : "0");
                          setEditingBudget(true);
                        }}
                        className="rounded border border-accent/40 bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20"
                        title="Escribir presupuesto vía bridge"
                      >
                        Editar
                      </button>
                    </span>
                  )}
                </div>
                <CmdFeedback kind={budgetFb.kind} text={budgetFb.text} className="mt-1.5 justify-end" />
                <div>Reputación: <span className="font-num font-bold text-text">{rep ?? "—"}</span></div>
                <div>Plantel joven: <span className="font-num font-bold text-text">{youngShare}%</span></div>
              </div>
            </div>
          </Card>

          {/* Standings */}
          {league.standings.length > 0 && (
            <Card className="overflow-hidden">
              <div className="border-b border-white/5 px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-4 w-0.5 rounded-full bg-accent" />
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-faint">Standings</h2>
                </div>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint">
                    <th className="w-10 px-4 py-2 text-center">#</th>
                    <th className="px-3 py-2">Team</th>
                    <th className="px-2 py-2 text-center">PJ</th>
                    <th className="hidden px-2 py-2 text-center sm:table-cell">G</th>
                    <th className="hidden px-2 py-2 text-center sm:table-cell">E</th>
                    <th className="hidden px-2 py-2 text-center sm:table-cell">P</th>
                    <th className="hidden px-2 py-2 text-center md:table-cell">GF</th>
                    <th className="hidden px-2 py-2 text-center md:table-cell">GC</th>
                    <th className="hidden px-2 py-2 text-center md:table-cell">Dif</th>
                    <th className="px-4 py-2 text-center">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {league.standings.map((t, i) => {
                    const mine = t.teamid === league.user_teamid;
                    return (
                      <tr
                        key={t.teamid}
                        className={`transition ${mine ? "gaffer-row-selected" : "hover:bg-white/[0.03]"}`}
                      >
                        <td className={`font-num px-4 py-2 text-center ${mine ? "font-bold text-accent" : "text-faint"}`}>{i + 1}</td>
                        <td className={`px-3 py-2 ${mine ? "font-bold text-text" : "text-text"}`}>
                          <span className="flex items-center gap-2">
                            <TeamCrest teamid={t.teamid} size="sm" fallback={t.team_name.charAt(0)} />
                            {t.team_name}
                            {mine ? <span className="ml-1.5 text-[10px] font-normal text-accent">(you)</span> : null}
                          </span>
                        </td>
                        <td className="font-num px-2 py-2 text-center text-muted">{t.played}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.won}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.drawn}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.lost}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">{t.gf}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">{t.ga}</td>
                        <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">
                          {t.gf - t.ga > 0 ? `+${t.gf - t.ga}` : t.gf - t.ga}
                        </td>
                        <td className={`font-num px-4 py-2 text-center font-bold ${mine ? "text-accent" : "text-text"}`}>
                          {t.pts}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
