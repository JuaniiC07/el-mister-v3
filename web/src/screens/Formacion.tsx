import { useEffect, useMemo, useState } from "react";
import {
  getLineup,
  saveLineupApi,
  exportLineup,
  type Formation,
  type LineupRes,
  type SquadPlayer,
} from "../api/client";
import { PlayerFace, NationFlag } from "../components/ui";
import { LoanBadge } from "../components/LoanBadge";

const BENCH_SIZE = 7;

type DragPayload =
  | { type: "xi"; index: number }
  | { type: "bench"; index: number }
  | { type: "squad"; playerid: number };

export function formatPosEs(pos: string | number | null | undefined): string {
  if (pos == null) return "MC";
  const s = String(pos).toUpperCase().trim();

  const map: Record<string, string> = {
    GK: "PO",
    POR: "PO",
    PO: "PO",
    0: "PO",

    RB: "DFD",
    LD: "DFD",
    DFD: "DFD",
    3: "DFD",

    RWB: "CAD",
    CAD: "CAD",
    2: "CAD",

    CB: "DFC",
    DFC: "DFC",
    4: "DFC",
    5: "DFC",
    RCB: "DFC",
    LCB: "DFC",

    LB: "DFI",
    LI: "DFI",
    DFI: "DFI",
    6: "DFI",

    LWB: "CAI",
    CAI: "CAI",
    7: "CAI",

    CDM: "MCD",
    MCD: "MCD",
    RDM: "MCD",
    LDM: "MCD",
    8: "MCD",
    9: "MCD",
    10: "MCD",

    RM: "MD",
    MD: "MD",
    11: "MD",

    CM: "MC",
    MC: "MC",
    RCM: "MC",
    LCM: "MC",
    12: "MC",
    13: "MC",
    14: "MC",

    LM: "MI",
    MI: "MI",
    15: "MI",

    CAM: "MCO",
    MCO: "MCO",
    RAM: "MCO",
    LAM: "MCO",
    16: "MCO",
    17: "MCO",
    18: "MCO",

    RF: "SD",
    CF: "SD",
    LF: "SD",
    SD: "SD",
    19: "SD",
    20: "SD",
    21: "SD",

    RW: "ED",
    ED: "ED",
    22: "ED",

    ST: "DC",
    DC: "DC",
    RS: "DC",
    LS: "DC",
    23: "DC",
    24: "DC",
    25: "DC",

    LW: "EI",
    EI: "EI",
    26: "EI",

    SUB: "SUPL",
    RES: "RES",
  };

  return map[s] ?? s;
}

function groupOf(p: SquadPlayer): string {
  const name = (p.position_name ?? "").toUpperCase().trim();
  if (name === "GK" || name === "PO") return "GK";
  if (["CB", "RCB", "LCB", "RB", "LB", "RWB", "LWB", "DFC", "DFD", "DFI", "CAD", "CAI"].includes(name)) return "DEF";
  if (["CDM", "RDM", "LDM", "CM", "RCM", "LCM", "CAM", "RAM", "LAM", "RM", "LM", "MCD", "MC", "MCO", "MD", "MI"].includes(name)) return "MID";
  if (["ST", "RS", "LS", "CF", "RF", "LF", "RW", "LW", "DC", "SD", "ED", "EI"].includes(name)) return "FWD";

  const pos = Number(p.position);
  if (pos === 0) return "GK";
  if (pos >= 1 && pos <= 7) return "DEF";
  if (pos >= 8 && pos <= 18) return "MID";
  if (pos >= 19 && pos <= 26) return "FWD";
  return "MID";
}

function groupOfSlot(slotPos: string): string {
  const upper = slotPos.toUpperCase();
  if (upper.includes("GK") || upper.includes("PO")) return "GK";
  if (
    upper.includes("CB") ||
    upper.includes("LB") ||
    upper.includes("RB") ||
    upper.includes("LWB") ||
    upper.includes("RWB") ||
    upper.includes("DFC") ||
    upper.includes("DFD") ||
    upper.includes("DFI") ||
    upper.includes("CAD") ||
    upper.includes("CAI")
  ) return "DEF";
  if (
    upper.includes("CM") ||
    upper.includes("CDM") ||
    upper.includes("CAM") ||
    upper.includes("LM") ||
    upper.includes("RM") ||
    upper.includes("MC") ||
    upper.includes("MCD") ||
    upper.includes("MCO") ||
    upper.includes("MD") ||
    upper.includes("MI")
  ) return "MID";
  return "FWD";
}

function lastName(name: string): string {
  const parts = name.split(" ");
  return parts.length > 1 ? parts[parts.length - 1] : name;
}

export type PositionAffinity = "ideal" | "secondary" | "acceptable" | "out";

export function getPositionAffinity(playerPos: string | number | null | undefined, slotPos: string): PositionAffinity {
  if (!playerPos) return "acceptable";
  const pPos = formatPosEs(playerPos).toUpperCase();
  const sPos = formatPosEs(slotPos).toUpperCase();

  if (pPos === sPos) return "ideal";

  const secondaries: Record<string, string[]> = {
    PO: [],
    DFD: ["CAD", "DFC", "MD"],
    CAD: ["DFD", "MD", "ED"],
    DFC: ["DFD", "DFI", "MCD"],
    DFI: ["CAI", "DFC", "MI"],
    CAI: ["DFI", "MI", "EI"],
    MCD: ["MC", "DFC"],
    MC: ["MCD", "MCO", "MD", "MI"],
    MCO: ["MC", "SD", "DC", "ED", "EI"],
    MD: ["ED", "DFD", "CAD", "MC"],
    MI: ["EI", "DFI", "CAI", "MC"],
    ED: ["MD", "DC", "SD", "EI"],
    EI: ["MI", "DC", "SD", "ED"],
    SD: ["DC", "MCO", "ED", "EI"],
    DC: ["SD", "MCO", "ED", "EI"],
  };

  if (secondaries[sPos]?.includes(pPos)) return "secondary";

  const grpSlot = groupOfSlot(slotPos);
  const grpPlayer = groupOfSlot(pPos);
  if (grpSlot === grpPlayer) return "acceptable";

  return "out";
}

const AFFINITY_STYLES: Record<PositionAffinity, { dot: string; ring: string; border: string; glow: string; text: string }> = {
  ideal: {
    dot: "bg-[#00ff88]",
    ring: "ring-2 ring-[#00ff88]/80 shadow-[0_0_12px_rgba(0,255,136,0.6)]",
    border: "border-[#00ff88]/60",
    glow: "bg-[#00ff88]/20",
    text: "text-[#00ff88]",
  },
  secondary: {
    dot: "bg-[#06b6d4]",
    ring: "ring-2 ring-[#06b6d4]/80 shadow-[0_0_12px_rgba(6,182,212,0.5)]",
    border: "border-[#06b6d4]/60",
    glow: "bg-[#06b6d4]/20",
    text: "text-[#06b6d4]",
  },
  acceptable: {
    dot: "bg-[#f59e0b]",
    ring: "ring-2 ring-[#f59e0b]/80 shadow-[0_0_12px_rgba(245,158,11,0.5)]",
    border: "border-[#f59e0b]/60",
    glow: "bg-[#f59e0b]/20",
    text: "text-[#f59e0b]",
  },
  out: {
    dot: "bg-red-400",
    ring: "ring-1 ring-red-400/50",
    border: "border-red-400/40",
    glow: "bg-red-500/10",
    text: "text-red-400",
  },
};

export default function Formacion() {
  const [data, setData] = useState<LineupRes>({ lineup: null, squad: [], formations: [], saveUid: null });
  const [formation, setFormation] = useState<Formation | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"all" | "4_at_back" | "3_at_back" | "5_at_back">("all");
  const [xi, setXi] = useState<(SquadPlayer | null)[]>(Array(11).fill(null));
  const [bench, setBench] = useState<(SquadPlayer | null)[]>([]);
  const [captain, setCaptain] = useState<number | null>(null);
  const [picked, setPicked] = useState<{ slot: number } | { benchIndex: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  // Drag & drop state
  const [dragged, setDragged] = useState<DragPayload | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<
    { type: "xi"; index: number } | { type: "bench"; index: number } | { type: "squad" } | null
  >(null);

  // Squad filters and sorting
  const [squadFilter, setSquadFilter] = useState<"all" | "xi" | "bench" | "reserves" | "gk" | "def" | "mid" | "fwd">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [squadSort, setSquadSort] = useState<{ field: string; dir: "asc" | "desc" }>({ field: "overall", dir: "desc" });

  const handleSquadSort = (field: string) => {
    setSquadSort((prev) => ({
      field,
      dir: prev.field === field ? (prev.dir === "asc" ? "desc" : "asc") : ["overall", "age"].includes(field) ? "desc" : "asc",
    }));
  };

  useEffect(() => {
    getLineup()
      .then((res) => {
        setData(res);
        const f = res.formations.find((x) => x.value === res.lineup?.formation_value) ?? res.formations[0] ?? null;
        setFormation(f);
        if (res.lineup) {
          const byId = new Map(res.squad.map((p) => [p.playerid, p]));
          const xiP = res.lineup.xi.map((pid) => byId.get(pid) ?? null);
          setXi(xiP);
          setBench(res.lineup.bench.map((pid) => byId.get(pid) ?? null));
          setCaptain(res.lineup.captain_playerid);
        } else {
          setXi(Array(11).fill(null));
          setBench([]);
        }
      })
      .catch(console.error);
  }, []);

  const avg = xi.filter(Boolean).length === 11
    ? xi.reduce((s, p) => s + (p?.overall ?? 0), 0) / 11
    : null;

  const filteredFormations = useMemo(() => {
    if (categoryFilter === "all") return data.formations;
    return data.formations.filter((f) => f.category === categoryFilter);
  }, [data.formations, categoryFilter]);

  function getPlayerStatus(p: SquadPlayer) {
    const xiIdx = xi.findIndex((x) => x?.playerid === p.playerid);
    if (xiIdx >= 0) {
      return {
        status: "XI",
        label: formatPosEs(formation?.slots[xiIdx]?.pos ?? `XI #${xiIdx + 1}`),
        badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        xiIdx,
        order: 0,
      };
    }
    const benchIdx = bench.findIndex((b) => b?.playerid === p.playerid);
    if (benchIdx >= 0) {
      return {
        status: "SUPL",
        label: `S${benchIdx + 1}`,
        badgeClass: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
        benchIdx,
        order: 1,
      };
    }
    return {
      status: "RES",
      label: "RES",
      badgeClass: "bg-slate-500/20 text-slate-400 border-slate-500/40",
      order: 2,
    };
  }

  const filteredSquad = useMemo(() => {
    return data.squad
      .filter((p) => {
        const q = searchQuery.toLowerCase().trim();
        if (q && !p.name.toLowerCase().includes(q) && !p.position_name.toLowerCase().includes(q)) {
          return false;
        }
        const st = getPlayerStatus(p);
        const grp = groupOf(p);
        if (squadFilter === "reserves") return st.status === "RES";
        if (squadFilter === "xi") return st.status === "XI";
        if (squadFilter === "bench") return st.status === "SUPL";
        if (squadFilter === "gk") return grp === "GK";
        if (squadFilter === "def") return grp === "DEF";
        if (squadFilter === "mid") return grp === "MID";
        if (squadFilter === "fwd") return grp === "FWD";
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (squadSort.field === "overall") cmp = (a.overall ?? 0) - (b.overall ?? 0);
        else if (squadSort.field === "name") cmp = a.name.localeCompare(b.name);
        else if (squadSort.field === "pos") cmp = (a.position_name ?? "").localeCompare(b.position_name ?? "");
        else if (squadSort.field === "age") cmp = (a.age ?? 0) - (b.age ?? 0);
        else if (squadSort.field === "status") {
          const stA = getPlayerStatus(a);
          const stB = getPlayerStatus(b);
          cmp = stA.order - stB.order;
        }
        return squadSort.dir === "asc" ? cmp : -cmp;
      });
  }, [data.squad, searchQuery, squadFilter, xi, bench, formation, squadSort]);

  // Drag & drop logic
  function handleDragStart(e: React.DragEvent, payload: DragPayload) {
    e.dataTransfer.setData("application/json", JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
    setDragged(payload);
  }

  function handleDragOver(
    e: React.DragEvent,
    target: { type: "xi"; index: number } | { type: "bench"; index: number } | { type: "squad" }
  ) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverTarget(target);
  }

  function handleDragLeave() {
    setDragOverTarget(null);
  }

  function executeMove(
    source: DragPayload,
    target: { type: "xi"; index: number } | { type: "bench"; index: number } | { type: "squad" }
  ) {
    setDragOverTarget(null);
    setDragged(null);

    if (target.type === "xi") {
      const targetIdx = target.index;
      if (source.type === "xi") {
        if (source.index === targetIdx) return;
        setXi((prev) => {
          const next = [...prev];
          const temp = next[source.index];
          next[source.index] = next[targetIdx];
          next[targetIdx] = temp;
          return next;
        });
      } else if (source.type === "bench") {
        const benchPlayer = bench[source.index];
        const xiPlayer = xi[targetIdx];
        setXi((prev) => {
          const next = [...prev];
          next[targetIdx] = benchPlayer ?? null;
          return next;
        });
        setBench((prev) => {
          const next = [...prev];
          next[source.index] = xiPlayer ?? null;
          return next;
        });
      } else if (source.type === "squad") {
        const p = data.squad.find((x) => x.playerid === source.playerid);
        if (!p) return;
        const oldXiIdx = xi.findIndex((x) => x?.playerid === p.playerid);
        const oldBenchIdx = bench.findIndex((x) => x?.playerid === p.playerid);

        if (oldXiIdx >= 0) {
          setXi((prev) => {
            const next = [...prev];
            const temp = next[oldXiIdx];
            next[oldXiIdx] = next[targetIdx];
            next[targetIdx] = temp;
            return next;
          });
        } else if (oldBenchIdx >= 0) {
          const targetXI = xi[targetIdx];
          setXi((prev) => {
            const next = [...prev];
            next[targetIdx] = p;
            return next;
          });
          setBench((prev) => {
            const next = [...prev];
            next[oldBenchIdx] = targetXI ?? null;
            return next;
          });
        } else {
          const replacedXI = xi[targetIdx];
          setXi((prev) => {
            const next = [...prev];
            next[targetIdx] = p;
            return next;
          });
          if (replacedXI) {
            setBench((prev) => {
              if (prev.length < BENCH_SIZE) return [...prev, replacedXI];
              const emptyIdx = prev.findIndex((b) => b == null);
              if (emptyIdx >= 0) {
                const next = [...prev];
                next[emptyIdx] = replacedXI;
                return next;
              }
              return prev;
            });
          }
        }
      }
    } else if (target.type === "bench") {
      const targetIdx = target.index;
      if (source.type === "xi") {
        const xiPlayer = xi[source.index];
        const benchPlayer = bench[targetIdx];
        setXi((prev) => {
          const next = [...prev];
          next[source.index] = benchPlayer ?? null;
          return next;
        });
        setBench((prev) => {
          const next = [...prev];
          next[targetIdx] = xiPlayer ?? null;
          return next;
        });
      } else if (source.type === "bench") {
        if (source.index === targetIdx) return;
        setBench((prev) => {
          const next = [...prev];
          const temp = next[source.index];
          next[source.index] = next[targetIdx];
          next[targetIdx] = temp;
          return next;
        });
      } else if (source.type === "squad") {
        const p = data.squad.find((x) => x.playerid === source.playerid);
        if (!p) return;
        const oldXiIdx = xi.findIndex((x) => x?.playerid === p.playerid);
        const oldBenchIdx = bench.findIndex((x) => x?.playerid === p.playerid);

        if (oldXiIdx >= 0) {
          const targetBench = bench[targetIdx];
          setXi((prev) => {
            const next = [...prev];
            next[oldXiIdx] = targetBench ?? null;
            return next;
          });
          setBench((prev) => {
            const next = [...prev];
            next[targetIdx] = p;
            return next;
          });
        } else if (oldBenchIdx >= 0) {
          setBench((prev) => {
            const next = [...prev];
            const temp = next[oldBenchIdx];
            next[oldBenchIdx] = next[targetIdx];
            next[targetIdx] = temp;
            return next;
          });
        } else {
          setBench((prev) => {
            const next = [...prev];
            next[targetIdx] = p;
            return next;
          });
        }
      }
    } else if (target.type === "squad") {
      if (source.type === "xi") {
        setXi((prev) => {
          const next = [...prev];
          next[source.index] = null;
          return next;
        });
      } else if (source.type === "bench") {
        setBench((prev) => {
          const next = [...prev];
          next[source.index] = null;
          return next;
        });
      }
    }
  }

  function handleDrop(
    e: React.DragEvent,
    target: { type: "xi"; index: number } | { type: "bench"; index: number } | { type: "squad" }
  ) {
    e.preventDefault();
    let source = dragged;
    if (!source) {
      try {
        const raw = e.dataTransfer.getData("application/json");
        if (raw) source = JSON.parse(raw);
      } catch (err) {
        console.error(err);
      }
    }
    if (source) {
      executeMove(source, target);
    }
  }

  function pickPlayer(p: SquadPlayer) {
    if (!picked) return;
    if ("slot" in picked) {
      const slot = picked.slot;
      const oldXi = xi[slot];
      setXi((prev) => {
        const next = [...prev];
        const inXiIdx = prev.findIndex((x) => x?.playerid === p.playerid);
        if (inXiIdx >= 0) {
          next[inXiIdx] = oldXi;
        }
        next[slot] = p;
        return next;
      });

      const inBenchIdx = bench.findIndex((x) => x?.playerid === p.playerid);
      if (inBenchIdx >= 0) {
        setBench((prev) => {
          const next = [...prev];
          next[inBenchIdx] = oldXi;
          return next;
        });
      }
      setPicked(null);
    } else if ("benchIndex" in picked) {
      const bi = picked.benchIndex;
      const oldBench = bench[bi];

      const inXiIdx = xi.findIndex((x) => x?.playerid === p.playerid);
      if (inXiIdx >= 0) {
        setXi((prev) => {
          const next = [...prev];
          next[inXiIdx] = oldBench;
          return next;
        });
      }

      setBench((prev) => {
        const next = [...prev];
        const inBenchIdx = prev.findIndex((x) => x?.playerid === p.playerid);
        if (inBenchIdx >= 0) {
          next[inBenchIdx] = oldBench;
        }
        next[bi] = p;
        return next;
      });
      setPicked(null);
    }
  }

  function assignToXi(p: SquadPlayer) {
    const emptyIdx = xi.findIndex((x) => x == null);
    const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;
    executeMove({ type: "squad", playerid: p.playerid }, { type: "xi", index: targetIdx });
  }

  function assignToBench(p: SquadPlayer) {
    const emptyIdx = bench.findIndex((b) => b == null);
    const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;
    executeMove({ type: "squad", playerid: p.playerid }, { type: "bench", index: targetIdx });
  }

  function removeFromLineup(p: SquadPlayer) {
    const xiIdx = xi.findIndex((x) => x?.playerid === p.playerid);
    if (xiIdx >= 0) {
      setXi((prev) => {
        const next = [...prev];
        next[xiIdx] = null;
        return next;
      });
    }
    const benchIdx = bench.findIndex((b) => b?.playerid === p.playerid);
    if (benchIdx >= 0) {
      setBench((prev) => {
        const next = [...prev];
        next[benchIdx] = null;
        return next;
      });
    }
  }

  function autoFillXi() {
    if (data.squad.length === 0) return;
    const sorted = [...data.squad].sort((a, b) => b.overall - a.overall);
    const xiResult: (SquadPlayer | null)[] = Array(11).fill(null);
    const used = new Set<number>();

    // 1. Portero
    const gk = sorted.find((p) => groupOf(p) === "GK");
    if (gk) {
      xiResult[0] = gk;
      used.add(gk.playerid);
    }

    // 2. Afinidad Exacta
    for (let i = 1; i < 11; i++) {
      const slotPos = formation?.slots[i]?.pos ?? "CM";
      const exact = sorted.find(
        (p) => !used.has(p.playerid) && getPositionAffinity(p.position_name, slotPos) === "ideal"
      );
      if (exact) {
        xiResult[i] = exact;
        used.add(exact.playerid);
      }
    }

    // 3. Afinidad Secundaria
    for (let i = 1; i < 11; i++) {
      if (xiResult[i] != null) continue;
      const slotPos = formation?.slots[i]?.pos ?? "CM";
      const sec = sorted.find(
        (p) => !used.has(p.playerid) && getPositionAffinity(p.position_name, slotPos) === "secondary"
      );
      if (sec) {
        xiResult[i] = sec;
        used.add(sec.playerid);
      }
    }

    // 4. Afinidad Aceptable (mismo grupo)
    for (let i = 1; i < 11; i++) {
      if (xiResult[i] != null) continue;
      const slotPos = formation?.slots[i]?.pos ?? "CM";
      const acc = sorted.find(
        (p) => !used.has(p.playerid) && getPositionAffinity(p.position_name, slotPos) === "acceptable"
      );
      if (acc) {
        xiResult[i] = acc;
        used.add(acc.playerid);
      }
    }

    // 5. Restantes por mejor OVR
    for (let i = 1; i < 11; i++) {
      if (xiResult[i] != null) continue;
      const rem = sorted.find((p) => !used.has(p.playerid));
      if (rem) {
        xiResult[i] = rem;
        used.add(rem.playerid);
      }
    }

    // 6. Suplentes
    const benchResult: (SquadPlayer | null)[] = [];
    for (const p of sorted) {
      if (!used.has(p.playerid) && benchResult.length < BENCH_SIZE) {
        benchResult.push(p);
        used.add(p.playerid);
      }
    }

    setXi(xiResult);
    setBench(benchResult);
    if (xiResult[0]) setCaptain(xiResult[0].playerid);
    setMsg({ tone: "good", text: "Alineación optimizada por posición ideal y valoración." });
  }

  async function save() {
    if (xi.some((p) => !p)) {
      setMsg({ tone: "bad", text: "El XI debe tener 11 jugadores completos." });
      return;
    }
    setBusy(true);
    try {
      const res = await saveLineupApi(
        formation?.value ?? 4,
        xi.map((p) => p!.playerid),
        bench.filter((p): p is SquadPlayer => p != null).map((p) => p.playerid),
        captain,
      );
      setMsg({
        tone: "good",
        text: "Alineación guardada y sincronizada automáticamente con FC26.",
      });
      setData((d) => ({ ...d, lineup: res.lineup }));
    } catch (e) {
      setMsg({ tone: "bad", text: String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function sendToFc() {
    if (xi.some((p) => !p)) {
      setMsg({ tone: "bad", text: "Completá primero los 11 jugadores del XI titular." });
      return;
    }
    setBusy(true);
    try {
      await save();
      const res = await exportLineup();
      setMsg({
        tone: "good",
        text: `¡Listo para jugar! Alineación cargada en FC26 (${res.fields} datos encolados para Live Editor).`,
      });
    } catch (e) {
      setMsg({ tone: "bad", text: String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── Header Principal con Selector de Formaciones ───────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-white/5 bg-surface px-5 py-3.5 shadow-sm">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold uppercase tracking-tight text-text">Formación</h1>
          <span className="text-sm font-semibold text-accent">
            {formation?.name ?? "4-2-3-1"}
          </span>
        </div>

        {/* Categorías y Selector de Formación */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={autoFillXi}
            className="flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-amber-300 transition hover:bg-amber-400/20 shadow-sm"
          >
            ✨ Auto XI
          </button>

          {/* Filtro de Línea */}
          <div className="flex items-center rounded-xl bg-surface2 p-0.5 border border-white/5 text-[11px] font-bold">
            <button
              onClick={() => setCategoryFilter("all")}
              className={`rounded-lg px-2.5 py-1 transition ${
                categoryFilter === "all" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-text"
              }`}
            >
              Todas ({data.formations.length})
            </button>
            <button
              onClick={() => setCategoryFilter("4_at_back")}
              className={`rounded-lg px-2.5 py-1 transition ${
                categoryFilter === "4_at_back" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-text"
              }`}
            >
              Línea de 4
            </button>
            <button
              onClick={() => setCategoryFilter("3_at_back")}
              className={`rounded-lg px-2.5 py-1 transition ${
                categoryFilter === "3_at_back" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-text"
              }`}
            >
              Línea de 3
            </button>
            <button
              onClick={() => setCategoryFilter("5_at_back")}
              className={`rounded-lg px-2.5 py-1 transition ${
                categoryFilter === "5_at_back" ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-text"
              }`}
            >
              Línea de 5
            </button>
          </div>

          {/* Dropdown de Formaciones */}
          <select
            value={formation?.value ?? 4}
            onChange={(e) => {
              const val = Number(e.target.value);
              const found = data.formations.find((f) => f.value === val);
              if (found) {
                setFormation(found);
                setPicked(null);
              }
            }}
            className="rounded-xl border border-white/10 bg-surface2 px-3 py-1.5 text-xs font-bold text-text focus:border-accent focus:outline-none"
          >
            {filteredFormations.map((f) => (
              <option key={f.value} value={f.value}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            msg.tone === "good"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-red-500/40 bg-red-500/10 text-red-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* ── Cuerpo Principal: Cancha Táctica Estilo Tarjeta + Tabla ───────── */}
      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Columna Izquierda: Tarjeta de Cancha Táctica con Luces Neon */}
        <div className="shrink-0 space-y-3 lg:w-[460px]">
          <div className="rounded-2xl border border-white/10 bg-[#0c141c] p-4 shadow-2xl">
            {/* Header del Canvas con Leyenda de Luces */}
            <div className="mb-3 flex items-center justify-between border-b border-white/5 pb-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Posiciones en Cancha
              </span>
              <div className="flex items-center gap-3 text-[10px] font-bold">
                <span className="flex items-center gap-1.5 text-text">
                  <span className="size-2.5 rounded-full bg-[#00ff88] shadow-[0_0_8px_#00ff88]" />
                  Ideal
                </span>
                <span className="flex items-center gap-1.5 text-text">
                  <span className="size-2.5 rounded-full bg-[#06b6d4] shadow-[0_0_8px_#06b6d4]" />
                  Secundaria
                </span>
                <span className="flex items-center gap-1.5 text-text">
                  <span className="size-2.5 rounded-full bg-[#f59e0b] shadow-[0_0_8px_#f59e0b]" />
                  Aceptable
                </span>
              </div>
            </div>

            {/* Layout Cancha + Columna Banquillo */}
            <div className="flex gap-2.5">
              {/* Cancha SVG Verde Oscuro con Césped Rayado */}
              <div className="relative flex-1 rounded-xl border border-white/10 bg-[#081810] overflow-hidden select-none">
                <div className="relative mx-auto w-full">
                  <svg viewBox="0 0 100 145" className="w-full h-auto block" role="presentation">
                    <defs>
                      {/* Césped con franjas verticales realistas */}
                      <pattern id="turf-stripes" width="10" height="145" patternUnits="userSpaceOnUse">
                        <rect x="0" y="0" width="5" height="145" fill="#071a11" />
                        <rect x="5" y="0" width="5" height="145" fill="#0a2217" />
                      </pattern>
                      {/* Degradado sutil de iluminación central */}
                      <radialGradient id="pitch-light" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.08" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0.4" />
                      </radialGradient>
                    </defs>

                    {/* Fondo césped */}
                    <rect width="100" height="145" fill="url(#turf-stripes)" rx="4" />
                    <rect width="100" height="145" fill="url(#pitch-light)" rx="4" />

                    {/* Líneas reglamentarias del campo */}
                    <g stroke="rgba(255, 255, 255, 0.22)" strokeWidth="0.6" fill="none">
                      {/* Borde exterior */}
                      <rect x="3" y="3" width="94" height="139" rx="2" />

                      {/* Línea de medio campo */}
                      <line x1="3" y1="72.5" x2="97" y2="72.5" />

                      {/* Círculo central y punto */}
                      <circle cx="50" cy="72.5" r="9.5" />
                      <circle cx="50" cy="72.5" r="0.8" fill="rgba(255, 255, 255, 0.4)" stroke="none" />

                      {/* Área Grande Portería Propia (Abajo) */}
                      <rect x="25" y="117" width="50" height="25" />
                      {/* Área Chica (Abajo) */}
                      <rect x="35" y="132" width="30" height="10" />
                      {/* Punto Penal y Arco (Abajo) */}
                      <circle cx="50" cy="128" r="0.7" fill="rgba(255, 255, 255, 0.4)" stroke="none" />
                      <path d="M 40 117 A 10 10 0 0 1 60 117" />

                      {/* Área Grande Rival (Arriba) */}
                      <rect x="25" y="3" width="50" height="25" />
                      {/* Área Chica (Arriba) */}
                      <rect x="35" y="3" width="30" height="10" />
                      {/* Punto Penal y Arco (Arriba) */}
                      <circle cx="50" cy="17" r="0.7" fill="rgba(255, 255, 255, 0.4)" stroke="none" />
                      <path d="M 40 28 A 10 10 0 0 0 60 28" />

                      {/* Córners */}
                      <path d="M 3 6 A 3 3 0 0 0 6 3" />
                      <path d="M 94 3 A 3 3 0 0 0 97 6" />
                      <path d="M 3 139 A 3 3 0 0 1 6 142" />
                      <path d="M 94 142 A 3 3 0 0 1 97 139" />
                    </g>
                  </svg>

                  {/* Nodos y Tokens de Jugadores */}
                  <div className="pointer-events-none absolute inset-0">
                    {formation?.slots.map((slot, i) => {
                      const p = xi[i];
                      const activePick = !!(picked && "slot" in picked && picked.slot === i);
                      const isDragTarget = !!(
                        dragOverTarget && dragOverTarget.type === "xi" && dragOverTarget.index === i
                      );

                      const affinity = p ? getPositionAffinity(p.position_name, slot.pos) : "acceptable";
                      const affStyle = AFFINITY_STYLES[affinity];

                      // Coordenadas: y va de 0.06 (abajo arco propio) a 0.88 (arriba ataque)
                      // Invertimos el eje vertical para que el arquero esté abajo (cancha local)
                      const topPercent = (1 - slot.y) * 88 + 6;

                      return (
                        <div
                          key={i}
                          className="absolute pointer-events-auto"
                          style={{
                            left: `${slot.x * 100}%`,
                            top: `${topPercent}%`,
                            transform: "translate(-50%, -50%)",
                          }}
                        >
                          <PitchPlayerToken
                            player={p}
                            slotPos={slot.pos}
                            affinity={affinity}
                            affStyle={affStyle}
                            captain={p?.playerid === captain}
                            active={activePick}
                            isDragTarget={isDragTarget}
                            onClick={() => {
                              if (picked && ("slot" in picked || "benchIndex" in picked)) {
                                if (p) pickPlayer(p);
                                else {
                                  setXi((prev) => {
                                    const next = [...prev];
                                    next[i] = null;
                                    return next;
                                  });
                                }
                              } else {
                                setPicked(activePick ? null : { slot: i });
                              }
                            }}
                            onDragStart={(e) => handleDragStart(e, { type: "xi", index: i })}
                            onDragOver={(e) => handleDragOver(e, { type: "xi", index: i })}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => handleDrop(e, { type: "xi", index: i })}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Columna Lateral del Banquillo */}
              <div className="w-24 shrink-0 flex flex-col justify-between rounded-xl border border-white/5 bg-[#080d14] p-1.5">
                <div className="text-center border-b border-white/5 pb-1 mb-1">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-muted">Banquillo</span>
                </div>
                <div className="flex flex-col gap-1.5 flex-1 justify-around">
                  {Array.from({ length: BENCH_SIZE }).map((_, i) => {
                    const p = bench[i] ?? null;
                    const activePick = !!(picked && "benchIndex" in picked && picked.benchIndex === i);
                    const isDragTarget = !!(
                      dragOverTarget && dragOverTarget.type === "bench" && dragOverTarget.index === i
                    );

                    return (
                      <BenchPlayerChip
                        key={i}
                        player={p}
                        slotNumber={i + 1}
                        captain={p?.playerid === captain}
                        active={activePick}
                        isDragTarget={isDragTarget}
                        onClick={() => {
                          if (!p) {
                            setPicked({ benchIndex: i });
                            return;
                          }
                          if (picked) {
                            pickPlayer(p);
                          } else {
                            setPicked(activePick ? null : { benchIndex: i });
                          }
                        }}
                        onDragStart={(e) => handleDragStart(e, { type: "bench", index: i })}
                        onDragOver={(e) => handleDragOver(e, { type: "bench", index: i })}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, { type: "bench", index: i })}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer de la Tarjeta con Capitán y OVR Medio */}
            <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-faint">Media del XI:</span>
                <span className="font-num font-bold text-accent">
                  {avg != null ? Math.round(avg) : "—"} OVR
                </span>
              </div>
              <button
                onClick={() => {
                  const capPlayer = xi.find((p) => p != null && p.playerid === captain);
                  const first = xi.find((p): p is SquadPlayer => p != null);
                  setCaptain(capPlayer ? null : (first?.playerid ?? null));
                }}
                className="rounded-lg border border-white/10 bg-surface2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted hover:border-amber-400/40 hover:text-amber-300 transition"
                disabled={!xi.some((p) => p)}
              >
                {captain ? "👑 Quitar Capitán" : "👑 Elegir Capitán"}
              </button>
            </div>
          </div>
        </div>

        {/* Columna Derecha: Plantilla Completa de Jugadores y Acciones */}
        <div className="min-w-0 flex-1 space-y-3">
          <div
            className={`rounded-2xl border border-white/5 bg-surface p-4 transition shadow-sm ${
              dragOverTarget?.type === "squad" ? "ring-2 ring-rose-400 bg-surface2" : ""
            }`}
            onDragOver={(e) => handleDragOver(e, { type: "squad" })}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, { type: "squad" })}
          >
            {/* Header + Filtros de Plantilla */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">
                  Plantilla del Club
                </span>
                <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[10px] font-bold text-accent">
                  {filteredSquad.length}/{data.squad.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Buscar jugador..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-36 rounded-lg border border-white/10 bg-surface2 px-2.5 py-1 text-xs text-text placeholder-muted focus:border-accent focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                  {(["all", "xi", "bench", "reserves", "gk", "def", "mid", "fwd"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setSquadFilter(tab)}
                      className={`rounded-lg px-2 py-1 transition ${
                        squadFilter === tab
                          ? "bg-accent text-on-accent shadow-sm"
                          : "bg-surface2 text-muted hover:text-text"
                      }`}
                    >
                      {tab === "all"
                        ? "Todos"
                        : tab === "xi"
                        ? "XI"
                        : tab === "bench"
                        ? "Suplentes"
                        : tab === "reserves"
                        ? "Reservas"
                        : tab === "gk"
                        ? "POR"
                        : tab === "def"
                        ? "DEF"
                        : tab === "mid"
                        ? "MED"
                        : "DEL"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tabla de Jugadores */}
            <div className="overflow-x-auto rounded-xl border border-white/5 bg-black/20">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/5 bg-white/[0.02] text-[9px] uppercase tracking-wider text-faint select-none">
                    <th onClick={() => handleSquadSort("status")} className="px-3 py-2.5 cursor-pointer hover:text-text">
                      Estado {squadSort.field === "status" && (squadSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleSquadSort("name")} className="px-3 py-2.5 cursor-pointer hover:text-text">
                      Jugador {squadSort.field === "name" && (squadSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleSquadSort("pos")} className="px-3 py-2.5 text-center cursor-pointer hover:text-text">
                      Pos {squadSort.field === "pos" && (squadSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th onClick={() => handleSquadSort("age")} className="px-3 py-2.5 text-center cursor-pointer hover:text-text">
                      Edad {squadSort.field === "age" && (squadSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-3 py-2.5 text-center">Nat</th>
                    <th onClick={() => handleSquadSort("overall")} className="px-3 py-2.5 text-center cursor-pointer hover:text-text text-accent font-bold">
                      OVR {squadSort.field === "overall" && (squadSort.dir === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-3 py-2.5 text-right">Asignar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredSquad.map((p) => {
                    const st = getPlayerStatus(p);
                    const isSelected = picked && ("slot" in picked || "benchIndex" in picked);

                    return (
                      <tr
                        key={p.playerid}
                        draggable
                        onDragStart={(e) => handleDragStart(e, { type: "squad", playerid: p.playerid })}
                        onClick={() => (isSelected ? pickPlayer(p) : null)}
                        className={`group cursor-pointer transition hover:bg-white/[0.04] ${
                          isSelected ? "bg-accent/10" : ""
                        }`}
                      >
                        {/* Estado / Slot Badge */}
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                        </td>

                        {/* Jugador */}
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <PlayerFace
                              playerid={p.playerid}
                              size="sm"
                              fallback={<span className="text-[9px]">{lastName(p.name).slice(0, 3)}</span>}
                            />
                            <span className="font-semibold text-text group-hover:text-accent">
                              {p.name}
                            </span>
                            {p.loaned_out ? (
                              <LoanBadge direction="out" teamId={p.loan_team_id} teamName={p.loan_team_name} />
                            ) : p.is_loaned_in ? (
                              <LoanBadge direction="in" teamId={p.loan_team_id} teamName={p.loan_team_name} />
                            ) : null}
                          </div>
                        </td>

                        {/* Posición Natural */}
                        <td className="px-3 py-2 text-center">
                          <span className="font-bold text-accent">{formatPosEs(p.position_name)}</span>
                        </td>

                        {/* Edad */}
                        <td className="font-num px-3 py-2 text-center text-muted">
                          {p.age}
                        </td>

                        {/* Nacionalidad */}
                        <td className="px-3 py-2 text-center">
                          <NationFlag code={p.nationality_code} size="xs" />
                        </td>

                        {/* OVR */}
                        <td className="font-num px-3 py-2 text-center">
                          <span className="inline-flex size-6 items-center justify-center rounded-md bg-accent/20 font-bold text-accent">
                            {p.overall}
                          </span>
                        </td>

                        {/* Acciones */}
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover:opacity-100">
                            {st.status === "RES" ? (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    assignToXi(p);
                                  }}
                                  title="Añadir a Titulares"
                                  className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30 transition"
                                >
                                  + XI
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    assignToBench(p);
                                  }}
                                  title="Añadir a Suplentes"
                                  className="rounded-lg bg-cyan-500/20 px-2 py-1 text-[10px] font-bold uppercase text-cyan-300 hover:bg-cyan-500/30 transition"
                                >
                                  + Sub
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeFromLineup(p);
                                }}
                                title="Enviar a Reservas"
                                className="rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold uppercase text-rose-300 hover:bg-rose-500/30 transition"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Panel de Botones de Guardar y Carga Directa en FC26 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/5 bg-surface p-4 shadow-sm">
            <div className="text-xs text-muted">
              <span className="font-bold text-text">Sincronización Automática:</span> Al guardar o jugar partido, la formación y el 11 se inyectan en FC26 vía Live Editor.
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={save}
                disabled={busy || xi.some((p) => !p)}
                className="rounded-xl border border-white/10 bg-surface2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-text transition hover:border-accent/40 hover:text-text disabled:opacity-40"
              >
                💾 Guardar Alineación
              </button>
              <button
                onClick={sendToFc}
                disabled={busy || xi.some((p) => !p)}
                className="rounded-xl bg-accent px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110 shadow-lg shadow-accent/25 disabled:opacity-40"
              >
                🎮 Cargar en FC26 / Jugar Partido
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Componentes de Tokens y Chips de Cancha ─────────────────────────────────

function PitchPlayerToken({
  player,
  slotPos,
  affStyle,
  captain,
  active,
  isDragTarget,
  onClick,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  player: SquadPlayer | null;
  slotPos: string;
  affinity?: PositionAffinity;
  affStyle: { dot: string; ring: string; border: string; glow: string; text: string };
  captain?: boolean;
  active?: boolean;
  isDragTarget?: boolean;
  onClick?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
}) {
  const shortPos = formatPosEs(slotPos);

  if (!player) {
    return (
      <div
        role="button"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={onClick}
        className={`flex size-10 items-center justify-center rounded-full border border-dashed border-white/30 bg-black/50 text-[11px] font-extrabold text-white/50 transition hover:scale-110 hover:border-accent hover:text-accent ${
          active ? "ring-2 ring-accent scale-110 bg-accent/20" : ""
        } ${isDragTarget ? "ring-4 ring-emerald-400 scale-125 bg-emerald-500/30" : ""}`}
      >
        {shortPos}
      </div>
    );
  }

  return (
    <div
      role="button"
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onClick}
      title={`${player.name} · ${player.overall} OVR · Pos: ${formatPosEs(player.position_name)}`}
      className={`group relative flex flex-col items-center justify-center select-none cursor-pointer transition-transform duration-150 ${
        active ? "scale-110 z-30" : "hover:scale-105"
      } ${isDragTarget ? "scale-125 z-40" : ""}`}
    >
      {/* Token Circular con Anillo Neon */}
      <div
        className={`relative flex size-9 items-center justify-center rounded-full bg-[#0b1219] border ${affStyle.border} ${affStyle.ring} transition-all`}
      >
        <span className={`text-[11px] font-black tracking-tight ${affStyle.text}`}>
          {shortPos}
        </span>

        {/* Badge de OVR */}
        <span className="absolute -top-1.5 -right-2 flex size-4 items-center justify-center rounded-full bg-black/90 border border-white/20 text-[8px] font-black text-white shadow">
          {player.overall}
        </span>

        {/* Brazalete de Capitán */}
        {captain && (
          <span className="absolute -bottom-1 -left-1 flex size-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-black text-black shadow">
            C
          </span>
        )}
      </div>

      {/* Nombre del Jugador */}
      <div className="mt-0.5 max-w-[68px] truncate rounded bg-black/80 px-1 py-0.2 text-[9px] font-bold text-white text-center shadow border border-white/10">
        {lastName(player.name)}
      </div>
    </div>
  );
}

function BenchPlayerChip({
  player,
  slotNumber,
  captain,
  active,
  isDragTarget,
  onClick,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  player: SquadPlayer | null;
  slotNumber: number;
  captain?: boolean;
  active?: boolean;
  isDragTarget?: boolean;
  onClick?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
}) {
  return (
    <div
      role="button"
      draggable={!!player}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onClick}
      className={`group relative flex select-none items-center gap-1.5 rounded-lg border px-1.5 py-1 transition ${
        player
          ? "border-white/10 bg-surface/80 hover:border-accent/40 cursor-grab active:cursor-grabbing"
          : "border-dashed border-white/10 bg-transparent opacity-40 cursor-pointer"
      } ${active ? "ring-2 ring-accent scale-105" : ""} ${
        isDragTarget ? "ring-2 ring-emerald-400 bg-emerald-500/20" : ""
      }`}
    >
      <span className="font-num flex size-4.5 shrink-0 items-center justify-center rounded bg-white/10 text-[9px] font-bold text-accent">
        {player ? player.overall : `S${slotNumber}`}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-[10px] font-bold text-white">
          {player ? lastName(player.name) : "Vacío"}
        </div>
        {player && (
          <div className="text-[8px] font-semibold text-accent">
            {formatPosEs(player.position_name)}
            {captain && <span className="ml-1 text-amber-300">(C)</span>}
          </div>
        )}
      </div>
    </div>
  );
}