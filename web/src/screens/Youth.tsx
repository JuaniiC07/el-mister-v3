import { useEffect, useMemo, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  type AcademyProspect,
  type AcademyCoach,
  type AcademyChatMessage,
  listAcademy,
  promoteAcademy,
  releaseAcademy,
  moveAcademy,
  startPositionTrainingApi,
  cancelPositionTrainingApi,
  getAcademyCoachesApi,
  getAcademyChatApi,
  sendAcademyChatApi,
} from "../api/client";
import { PlayerFace, TeamCrest, NationFlag, CmdFeedback, formatMoney } from "../components/ui";
import { IconYouth } from "../components/icons";

const POS_FILTERS = ["ALL", "GK", "DEF", "MID", "FWD"] as const;
const AGE_FILTERS = ["ALL", "U15", "U16", "U17", "U18", "U19", "U21"] as const;

type YouthSortKey = "num" | "name" | "pos" | "age" | "overall" | "form" | "fitness" | "sharpness" | "value" | "contract_exp";

const POS_GROUP_ORDER: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };

function posCategory(posNum: number): "GK" | "DEF" | "MID" | "FWD" {
  if (posNum === 0) return "GK";
  if (posNum >= 1 && posNum <= 7) return "DEF";
  if (posNum >= 8 && posNum <= 18) return "MID";
  return "FWD";
}

function posBadgeColor(posNum: number): string {
  const cat = posCategory(posNum);
  switch (cat) {
    case "GK":
      return "text-amber-300 bg-amber-500/15 border-amber-500/30";
    case "DEF":
      return "text-sky-300 bg-sky-500/15 border-sky-500/30";
    case "MID":
      return "text-teal-300 bg-teal-500/15 border-teal-500/30";
    case "FWD":
      return "text-rose-300 bg-rose-500/15 border-rose-500/30";
  }
}

function ageCategory(age: number): string {
  if (age <= 15) return "U15";
  if (age === 16) return "U16";
  if (age === 17) return "U17";
  if (age === 18) return "U18";
  if (age === 19) return "U19";
  return "U21";
}

// Lista de posiciones disponibles para reentrenar
const RETRAIN_TARGETS = [
  { pos: 0, label: "PO", name: "Portero" },
  { pos: 4, label: "DFC", name: "Defensa Central" },
  { pos: 3, label: "LD", name: "Lateral Derecho" },
  { pos: 6, label: "LI", name: "Lateral Izquierdo" },
  { pos: 2, label: "CAD", name: "Carrilero Derecho" },
  { pos: 7, label: "CAI", name: "Carrilero Izquierdo" },
  { pos: 9, label: "MCD", name: "Mediocentro Defensivo" },
  { pos: 14, label: "MC", name: "Mediocentro Organizador" },
  { pos: 18, label: "MCO", name: "Mediapunta Ofensivo" },
  { pos: 11, label: "MD", name: "Interior Derecho" },
  { pos: 15, label: "MI", name: "Interior Izquierdo" },
  { pos: 22, label: "ED", name: "Extremo Derecho" },
  { pos: 26, label: "EI", name: "Extremo Izquierdo" },
  { pos: 23, label: "DC", name: "Delantero Centro" },
  { pos: 21, label: "SD", name: "Segundo Delantero" },
];

function SortTh({
  label,
  field,
  currentField,
  currentDir,
  onSort,
  align = "left",
  className = "",
}: {
  label: string;
  field: YouthSortKey;
  currentField: YouthSortKey;
  currentDir: "asc" | "desc";
  onSort: (f: YouthSortKey) => void;
  align?: "left" | "center" | "right";
  className?: string;
}) {
  return (
    <th
      className={`px-3 py-2.5 cursor-pointer hover:text-white transition-colors select-none ${
        align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left"
      } ${className}`}
      onClick={() => onSort(field)}
    >
      <div
        className={`flex items-center gap-1 ${
          align === "center" ? "justify-center" : align === "right" ? "justify-end" : ""
        }`}
      >
        <span>{label}</span>
        {currentField === field && (
          <span className="text-cyan-400 font-bold text-[9px]">{currentDir === "asc" ? "▲" : "▼"}</span>
        )}
      </div>
    </th>
  );
}

// ── COMPONENTE RADAR HEXAGONAL (GAFFER STYLE) ────────────────────────────────
function HexagonRadar({
  attributes,
  archetype,
}: {
  attributes: { pac: number; sho: number; pas: number; dri: number; def: number; phy: number };
  archetype?: string;
}) {
  const size = 210;
  const center = size / 2;
  const maxRadius = 72;

  const statKeys = [
    { key: "pac", label: "PAC", angle: -90, val: attributes.pac || 60 },
    { key: "dri", label: "DRI", angle: -30, val: attributes.dri || 60 },
    { key: "sho", label: "SHO", angle: 30, val: attributes.sho || 60 },
    { key: "phy", label: "PHY", angle: 90, val: attributes.phy || 60 },
    { key: "def", label: "DEF", angle: 150, val: attributes.def || 60 },
    { key: "pas", label: "PAS", angle: 210, val: attributes.pas || 60 },
  ];

  const getCoordinates = (angle: number, value: number, max: number) => {
    const rad = (angle * Math.PI) / 180;
    const r = (Math.max(20, Math.min(99, value)) / 100) * max;
    return {
      x: center + r * Math.cos(rad),
      y: center + r * Math.sin(rad),
    };
  };

  const getGridPolygon = (percent: number) => {
    return statKeys
      .map((s) => {
        const { x, y } = getCoordinates(s.angle, percent * 100, maxRadius);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  const playerPolygon = statKeys
    .map((s) => {
      const { x, y } = getCoordinates(s.angle, s.val, maxRadius);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="flex flex-col items-center">
      <div className="relative size-[210px]">
        <svg width={size} height={size} className="overflow-visible">
          {/* Grid concéntricos */}
          <polygon points={getGridPolygon(0.33)} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <polygon points={getGridPolygon(0.66)} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
          <polygon points={getGridPolygon(1.0)} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.2" />

          {/* Ejes radiales */}
          {statKeys.map((s, i) => {
            const { x, y } = getCoordinates(s.angle, 100, maxRadius);
            return (
              <line
                key={i}
                x1={center}
                y1={center}
                x2={x}
                y2={y}
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            );
          })}

          {/* Polígono del Jugador */}
          <polygon
            points={playerPolygon}
            fill="url(#radarGradient)"
            stroke="#22d3ee"
            strokeWidth="2"
            className="filter drop-shadow-[0_0_8px_rgba(34,211,238,0.5)] transition-all duration-500"
          />

          {/* Vértices con círculos */}
          {statKeys.map((s, i) => {
            const { x, y } = getCoordinates(s.angle, s.val, maxRadius);
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r="3.5"
                fill="#22d3ee"
                stroke="#0b111c"
                strokeWidth="1.5"
                className="filter drop-shadow-[0_0_4px_rgba(34,211,238,0.9)]"
              />
            );
          })}

          <defs>
            <radialGradient id="radarGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.15" />
            </radialGradient>
          </defs>
        </svg>

        {/* Labels numéricos de atributos alrededor del radar */}
        {statKeys.map((s, i) => {
          const labelDist = maxRadius + 22;
          const rad = (s.angle * Math.PI) / 180;
          const lx = center + labelDist * Math.cos(rad);
          const ly = center + labelDist * Math.sin(rad);

          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${lx}px`,
                top: `${ly}px`,
                transform: "translate(-50%, -50%)",
              }}
              className="text-center pointer-events-none"
            >
              <span className="text-[9px] font-black text-faint block uppercase tracking-wider">{s.label}</span>
              <span className="text-xs font-black text-white font-num leading-none">{s.val}</span>
            </div>
          );
        })}
      </div>

      {archetype && (
        <div className="mt-1">
          <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-300 shadow-sm">
            {archetype}
          </span>
        </div>
      )}
    </div>
  );
}

// ── PANTALLA PRINCIPAL DE CANTERA / YOUTH ACADEMY ────────────────────────────
export default function Youth() {
  const navigate = useNavigate();
  const [academy, setAcademy] = useState<AcademyProspect[]>([]);
  const [promoted, setPromoted] = useState<Array<{ id: string; name: string; overall: number; position_name: string; age: number; promoted_at: string }>>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<AcademyProspect | null>(null);
  const [posFilter, setPosFilter] = useState<(typeof POS_FILTERS)[number]>("ALL");
  const [ageFilter, setAgeFilter] = useState<(typeof AGE_FILTERS)[number]>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<YouthSortKey>("overall");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Panel derecho tabs: overview | stats | contract | coach_staff
  const [rightTab, setRightTab] = useState<"overview" | "stats" | "contract" | "coach_staff">("overview");
  const [coachSubTab, setCoachSubTab] = useState<"chat" | "staff">("chat");

  // Chat & Staff state
  const [coaches, setCoaches] = useState<AcademyCoach[]>([]);
  const [chatMessages, setChatMessages] = useState<AcademyChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [showRetrainModal, setShowRetrainModal] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const [fb, setFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "",
  });

  const loadAcademy = () => {
    listAcademy()
      .then((r) => {
        setAcademy(r.players);
        setPromoted((r as unknown as { promoted?: typeof promoted }).promoted ?? []);
        if (r.players.length > 0) {
          setSelectedPlayer((prev) => {
            if (!prev) return r.players[0];
            return r.players.find((p) => p.id === prev.id) || r.players[0];
          });
        }
      })
      .catch(console.error);
  };

  const loadCoaches = () => {
    getAcademyCoachesApi()
      .then((r) => setCoaches(r.coaches))
      .catch(console.error);
  };

  const loadChat = (playerId: string) => {
    getAcademyChatApi(playerId)
      .then((r) => setChatMessages(r.messages))
      .catch(() => setChatMessages([]));
  };

  useEffect(() => {
    loadAcademy();
    loadCoaches();
  }, []);

  useEffect(() => {
    if (selectedPlayer) {
      loadChat(selectedPlayer.id);
    }
  }, [selectedPlayer?.id, rightTab]);

  useEffect(() => {
    if (rightTab === "coach_staff" && coachSubTab === "chat") {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, rightTab, coachSubTab]);

  // Manejo de ordenación por columna
  const handleSort = (key: YouthSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      if (["overall", "value", "sharpness", "form", "fitness", "age"].includes(key)) {
        setSortDir("desc");
      } else {
        setSortDir("asc");
      }
    }
  };

  // Acciones de gestión
  const handlePromote = async (p: AcademyProspect) => {
    setFb({ kind: "busy", text: `Promoviendo a ${p.name} al primer equipo…` });
    try {
      await promoteAcademy(p.id);
      setAcademy((prev) => prev.filter((x) => x.id !== p.id));
      if (selectedPlayer?.id === p.id) {
        setSelectedPlayer(academy.find((x) => x.id !== p.id) || null);
      }
      setFb({
        kind: "ok",
        text: `¡${p.name} promovido al primer equipo! Encolada la creación en FC26 con sus 29 atributos y aspecto facial.`,
      });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleRelease = async (p: AcademyProspect) => {
    if (!confirm(`¿Estás seguro de que deseas liberar a ${p.name} de la academia?`)) return;
    setFb({ kind: "busy", text: `Liberando a ${p.name}…` });
    try {
      await releaseAcademy(p.id);
      setAcademy((prev) => prev.filter((x) => x.id !== p.id));
      if (selectedPlayer?.id === p.id) {
        setSelectedPlayer(academy.find((x) => x.id !== p.id) || null);
      }
      setFb({ kind: "ok", text: `${p.name} ha sido liberado de la academia.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleMove = async (p: AcademyProspect, cat: AcademyProspect["category"]) => {
    setFb({ kind: "busy", text: `Moviendo a ${p.name} a ${cat}…` });
    try {
      const r = await moveAcademy(p.id, cat);
      setAcademy((prev) => prev.map((x) => (x.id === p.id ? r.player : x)));
      setSelectedPlayer(r.player);
      setFb({ kind: "ok", text: `${p.name} ha sido asignado a la categoría ${cat}.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  // Reentrenamiento de posición
  const handleStartRetraining = async (targetPos: number) => {
    if (!selectedPlayer) return;
    setFb({ kind: "busy", text: `Iniciando reentrenamiento de posición…` });
    try {
      const res = await startPositionTrainingApi(selectedPlayer.id, targetPos);
      setAcademy((prev) => prev.map((x) => (x.id === selectedPlayer.id ? res.player : x)));
      setSelectedPlayer(res.player);
      setShowRetrainModal(false);
      setFb({ kind: "ok", text: `¡Plan de reentrenamiento iniciado! Se adaptará día a día durante la simulación.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  const handleCancelRetraining = async () => {
    if (!selectedPlayer) return;
    setFb({ kind: "busy", text: `Cancelando reentrenamiento…` });
    try {
      const res = await cancelPositionTrainingApi(selectedPlayer.id);
      setAcademy((prev) => prev.map((x) => (x.id === selectedPlayer.id ? res.player : x)));
      setSelectedPlayer(res.player);
      setFb({ kind: "ok", text: `Reentrenamiento cancelado.` });
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  // Chat con el canterano
  const handleSendChat = async (customText?: string, promptKey?: string) => {
    if (!selectedPlayer) return;
    const msg = (customText ?? chatInput).trim();
    if (!msg) return;

    setChatLoading(true);
    try {
      const res = await sendAcademyChatApi(selectedPlayer.id, msg, promptKey);
      setChatMessages((prev) => [...prev, res.message, res.reply]);
      setAcademy((prev) => prev.map((x) => (x.id === selectedPlayer.id ? res.player : x)));
      setSelectedPlayer(res.player);
      setChatInput("");
    } catch (e) {
      alert(`Error al enviar mensaje: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setChatLoading(false);
    }
  };

  // Filtered & Sorted Academy Prospects
  const filteredPlayers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const list = academy.filter((p) => {
      if (posFilter !== "ALL" && posCategory(p.position) !== posFilter) return false;
      if (ageFilter !== "ALL" && ageCategory(p.age) !== ageFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.position_name.toLowerCase().includes(q)) return false;
      return true;
    });

    return list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "pos") {
        cmp = (POS_GROUP_ORDER[posCategory(a.position)] ?? 4) - (POS_GROUP_ORDER[posCategory(b.position)] ?? 4);
        if (cmp === 0) cmp = b.overall - a.overall;
      } else if (sortKey === "num") {
        cmp = a.squad_number - b.squad_number;
      } else if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "age") {
        cmp = a.age - b.age;
      } else if (sortKey === "overall") {
        cmp = a.overall - b.overall;
      } else if (sortKey === "form") {
        cmp = a.form - b.form;
      } else if (sortKey === "fitness") {
        cmp = a.fitness - b.fitness;
      } else if (sortKey === "sharpness") {
        cmp = a.sharpness - b.sharpness;
      } else if (sortKey === "value") {
        cmp = a.value - b.value;
      } else if (sortKey === "contract_exp") {
        cmp = a.contract_exp - b.contract_exp;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [academy, posFilter, ageFilter, searchQuery, sortKey, sortDir]);

  // Aggregate statistics for bottom bar
  const totalSquadSize = academy.length;
  const avgAge = totalSquadSize ? (academy.reduce((acc, p) => acc + p.age, 0) / totalSquadSize).toFixed(1) : "0";
  const totalValue = academy.reduce((acc, p) => acc + p.value, 0);
  const avgOvr = totalSquadSize ? (academy.reduce((acc, p) => acc + p.overall, 0) / totalSquadSize).toFixed(1) : "0";

  return (
    <div className="flex h-[calc(100vh-90px)] min-h-[640px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#090e18] shadow-2xl backdrop-blur-xl text-text">
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER BAR
          ───────────────────────────────────────────────────────────── */}
      <header className="flex shrink-0 flex-wrap items-center justify-between border-b border-white/10 bg-[#070b14]/90 px-6 py-3.5 gap-4">
        {/* Left: Breadcrumbs & Title */}
        <div className="flex items-center gap-4 min-w-0">
          <div className="size-9 shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-600 to-teal-800 border border-cyan-400/30 text-white shadow-md">
            <IconYouth className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-faint">
              <TeamCrest teamid={18} size="xs" fallback="🛡️" />
              <span>CANTERA</span>
              <span>·</span>
              <span className="text-cyan-400">CATEGORÍAS INFERIORES</span>
            </div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-black uppercase tracking-tight text-white">
                YOUTH ACADEMY
              </h1>
              <span className="rounded-full bg-surface2/80 px-2.5 py-0.5 text-[11px] font-black text-faint border border-white/5 font-num">
                {filteredPlayers.length} PROSPECTOS
              </span>
            </div>
          </div>
        </div>

        {/* Right: Position Filter Pills & Scouting Link */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Position Pills */}
          <div className="flex items-center gap-1 rounded-xl bg-surface/80 p-1 border border-white/10">
            {POS_FILTERS.map((pos) => (
              <button
                key={pos}
                onClick={() => setPosFilter(pos)}
                className={`rounded-lg px-3 py-1 text-[11px] font-black uppercase transition ${
                  posFilter === pos
                    ? "bg-accent text-black shadow-md"
                    : "text-muted hover:bg-surface2 hover:text-white"
                }`}
              >
                {pos}
              </button>
            ))}
          </div>

          {/* Link to Scouting Tab */}
          <a
            href="/scouting?tab=youth_missions"
            className="relative flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-black shadow-[0_0_20px_rgba(20,184,166,0.35)] transition hover:brightness-110 active:scale-95"
          >
            <span>🎓 EXPEDICIONES DE CANTERA</span>
            <span>↗</span>
          </a>
        </div>
      </header>

      {/* ─────────────────────────────────────────────────────────────
          BANNER: Jugadores promovidos pendientes de creación en FC26
          ───────────────────────────────────────────────────────────── */}
      {promoted.length > 0 && (
        <div className="flex shrink-0 items-center gap-3 border-b border-amber-500/20 bg-amber-500/8 px-6 py-2.5 flex-wrap">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 shrink-0">
            ⏳ En espera de FC26
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {promoted.map((p) => (
              <span
                key={p.id}
                className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-300"
              >
                <span className="text-amber-500 text-[9px] uppercase font-black">{p.position_name}</span>
                {p.name}
                <span className="text-amber-500/60 font-num">{p.overall}</span>
              </span>
            ))}
          </div>
          <span className="ml-auto text-[10px] text-amber-400/60 shrink-0">
            Aparecerán en el squad tras el próximo sync con FC26
          </span>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          2. SUB-FILTERS ROW (AGE + SEARCH)
          ───────────────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/5 bg-[#060a12]/80 px-6 py-2 gap-4">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-faint mr-1">CATEGORÍA</span>
          <div className="flex items-center gap-1">
            {AGE_FILTERS.map((age) => (
              <button
                key={age}
                onClick={() => setAgeFilter(age)}
                className={`rounded-lg px-2.5 py-0.5 text-[10px] font-black transition ${
                  ageFilter === age
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                    : "text-faint hover:bg-surface2 hover:text-white"
                }`}
              >
                {age}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Buscar por nombre o posición…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-64 rounded-xl border border-white/10 bg-surface px-3 py-1 text-xs text-text placeholder-faint focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. MAIN 2-COLUMN SPLIT (Table on Left, Detail on Right)
          ───────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">
        {/* ── LEFT: PROSPECTS DATA TABLE (SORTABLE HEADERS) ── */}
        <section className="flex flex-1 flex-col overflow-hidden border-r border-white/10 bg-[#070c16]/70">
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-[#070d18] text-[10px] font-black uppercase tracking-wider text-faint border-b border-white/10">
                <tr>
                  <SortTh label="#" field="num" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" className="w-10 pl-4 pr-2" />
                  <SortTh label="JUGADOR" field="name" currentField={sortKey} currentDir={sortDir} onSort={handleSort} />
                  <SortTh label="POS" field="pos" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="EDAD" field="age" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="OVR" field="overall" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="FORMA" field="form" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="FIT" field="fitness" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="SHARP" field="sharpness" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" />
                  <SortTh label="VALOR" field="value" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="right" />
                  <SortTh label="EXP" field="contract_exp" currentField={sortKey} currentDir={sortDir} onSort={handleSort} align="center" className="pr-4 pl-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-medium">
                {filteredPlayers.map((p) => {
                  const isSelected = selectedPlayer?.id === p.id;
                  const posBadge = posBadgeColor(p.position);

                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPlayer(p)}
                      onDoubleClick={() => navigate(`/player/${p.id}`)}
                      className={`cursor-pointer transition group ${
                        isSelected
                          ? "bg-cyan-950/40 text-white relative border-l-4 border-l-cyan-400"
                          : "hover:bg-surface2/60 text-slate-300"
                      }`}
                    >
                      {/* Number */}
                      <td className="py-2.5 pl-4 pr-2 text-center font-num text-faint text-[11px] font-bold">
                        {p.squad_number}
                      </td>

                      {/* Player Name with Status Dot & Retraining indicator */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)] inline-block shrink-0" />
                          <span className="font-bold text-slate-100 group-hover:text-white truncate">
                            {p.name}
                          </span>
                          {p.target_position != null && (
                            <span className="text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-1.5 py-0.2 rounded font-bold">
                              🔄 {p.target_position_name} ({(p.pos_training_progress ?? 0).toFixed(0)}%)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* POS */}
                      <td className="py-2.5 px-3 text-center">
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-black border uppercase tracking-wider ${posBadge}`}>
                          {p.position_name || "MC"}
                        </span>
                      </td>

                      {/* AGE */}
                      <td className="py-2.5 px-3 text-center font-num font-bold text-faint">
                        {p.age}
                      </td>

                      {/* OVR */}
                      <td className="py-2.5 px-3 text-center font-num text-sm font-black text-white">
                        {p.overall}
                      </td>

                      {/* FORM */}
                      <td className="py-2.5 px-3 text-center font-num">
                        <span className={`text-[11px] font-black ${p.form >= 6 ? "text-good" : "text-amber-400"}`}>
                          {p.form}
                        </span>
                      </td>

                      {/* FIT */}
                      <td className="py-2.5 px-3 text-center font-num text-good text-[11px] font-bold">
                        {p.fitness}%
                      </td>

                      {/* SHARP */}
                      <td className="py-2.5 px-3 text-center font-num text-cyan-300 text-[11px] font-bold">
                        {p.sharpness}%
                      </td>

                      {/* VALUE */}
                      <td className="py-2.5 px-3 text-right font-num font-black text-amber-300 text-xs">
                        {formatMoney(p.value)}
                      </td>

                      {/* EXP */}
                      <td className="py-2.5 pr-4 pl-3 text-center font-num text-faint text-[11px]">
                        {p.contract_exp}
                      </td>
                    </tr>
                  );
                })}

                {filteredPlayers.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-faint">
                      No se encontraron prospectos con los filtros seleccionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── RIGHT: SELECTED PROSPECT SHOWCASE & RADAR (400px) ── */}
        <aside className="hidden lg:flex w-[400px] shrink-0 flex-col overflow-y-auto bg-[#070c16]/95 p-4 border-l border-white/10 scrollbar-thin">
          {selectedPlayer ? (
            <div className="space-y-4">
              {/* TOP BANNER: FACE + IDENTITY + VER PERFIL COMPLETO */}
              <div className="relative rounded-2xl border border-white/10 bg-surface/80 p-4 shadow-sm">
                <div className="flex items-start gap-3.5">
                  <div className="relative shrink-0">
                    <PlayerFace playerid={Number(selectedPlayer.id) || 1000} size="lg" fallback={selectedPlayer.name.charAt(0)} />
                    <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-cyan-400 text-[9px] font-black text-black ring-2 ring-[#070c16]">
                      {selectedPlayer.squad_number}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-black text-white truncate leading-tight">
                      {selectedPlayer.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-faint mt-1">
                      {selectedPlayer.nationality_code && (
                        <NationFlag code={selectedPlayer.nationality_code} className="h-3" />
                      )}
                      <span className="font-bold text-slate-300">{selectedPlayer.position_name}</span>
                      <span>·</span>
                      <span>{selectedPlayer.age} años</span>
                      <span>·</span>
                      <span className="text-cyan-400 font-bold">{posCategory(selectedPlayer.position)}</span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md border border-fuchsia-500/30 bg-fuchsia-500/15 px-2 py-0.5 text-[9px] font-black text-fuchsia-300 uppercase tracking-wider">
                        ★ {selectedPlayer.personality_name}
                      </span>
                      <Link
                        to={`/player/${selectedPlayer.id}`}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-cyan-300 hover:text-cyan-200 uppercase tracking-wider underline transition"
                      >
                        Ver Perfil ↗
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Positional Retraining Status Banner */}
                {selectedPlayer.target_position != null ? (
                  <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-950/40 p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-cyan-300 flex items-center gap-1">
                        <span>🔄 Reentrenando a {selectedPlayer.target_position_name}</span>
                      </span>
                      <span className="font-num font-black text-white">
                        {(selectedPlayer.pos_training_progress ?? 0).toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full bg-surface2 h-1.5 rounded-full overflow-hidden mt-1.5">
                      <div
                        className="bg-gradient-to-r from-cyan-500 to-teal-400 h-full rounded-full transition-all duration-300"
                        style={{ width: `${selectedPlayer.pos_training_progress ?? 0}%` }}
                      />
                    </div>
                    <div className="flex justify-end mt-1.5">
                      <button
                        onClick={handleCancelRetraining}
                        className="text-[9px] text-rose-300 hover:underline font-bold"
                      >
                        ✕ Cancelar Reentrenamiento
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-2">
                    <span className="text-[10px] text-faint font-bold">Posición: {selectedPlayer.position_name}</span>
                    <button
                      onClick={() => setShowRetrainModal(!showRetrainModal)}
                      className="rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-2.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-900/40 transition"
                    >
                      🔄 Cambiar de Posición
                    </button>
                  </div>
                )}

                {/* Retrain Selector Popup */}
                {showRetrainModal && selectedPlayer.target_position == null && (
                  <div className="mt-2 rounded-xl border border-white/10 bg-[#0d1527] p-3 shadow-xl">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-black uppercase text-accent">Elegir Nueva Posición Objetivo:</span>
                      <button onClick={() => setShowRetrainModal(false)} className="text-faint hover:text-white text-xs">✕</button>
                    </div>
                    <div className="grid grid-cols-5 gap-1 max-h-36 overflow-y-auto scrollbar-thin pr-1">
                      {RETRAIN_TARGETS.filter((t) => t.pos !== selectedPlayer.position).map((t) => (
                        <button
                          key={t.pos}
                          onClick={() => handleStartRetraining(t.pos)}
                          className="rounded-lg border border-white/10 bg-surface2/70 p-1.5 text-center hover:border-cyan-400 hover:bg-cyan-950/50 transition group"
                        >
                          <span className="block text-[11px] font-black text-slate-100 group-hover:text-cyan-300">{t.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* SUBTABS: RESUMEN | ATRIBUTOS | CONTRATO | ENTRENADOR & STAFF */}
              <div className="flex items-center gap-1 rounded-xl bg-surface2/60 p-1 border border-white/5 text-[10px] font-black uppercase">
                <button
                  onClick={() => setRightTab("overview")}
                  className={`flex-1 py-1 rounded-lg transition ${
                    rightTab === "overview" ? "bg-accent text-black shadow" : "text-muted hover:text-white"
                  }`}
                >
                  RESUMEN
                </button>
                <button
                  onClick={() => setRightTab("stats")}
                  className={`flex-1 py-1 rounded-lg transition ${
                    rightTab === "stats" ? "bg-accent text-black shadow" : "text-muted hover:text-white"
                  }`}
                >
                  ATRIBUTOS
                </button>
                <button
                  onClick={() => setRightTab("contract")}
                  className={`flex-1 py-1 rounded-lg transition ${
                    rightTab === "contract" ? "bg-accent text-black shadow" : "text-muted hover:text-white"
                  }`}
                >
                  CONTRATO
                </button>
                <button
                  onClick={() => setRightTab("coach_staff")}
                  className={`flex-1 py-1 rounded-lg transition ${
                    rightTab === "coach_staff" ? "bg-accent text-black shadow" : "text-muted hover:text-white"
                  }`}
                >
                  ENTRENADOR
                </button>
              </div>

              {/* TAB 1: OVERVIEW WITH 3 BIG CARDS & RADAR */}
              {rightTab === "overview" && (
                <div className="space-y-4 animate-fade-in">
                  {/* 3 BIG KEY METRIC BOXES */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/30 p-2.5 text-center">
                      <span className="text-[19px] font-black text-cyan-300 font-num block leading-none">
                        {selectedPlayer.overall}
                      </span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-cyan-400/80 block mt-1">
                        OVERALL
                      </span>
                    </div>

                    <div className="rounded-xl border border-purple-500/30 bg-purple-950/30 p-2.5 text-center">
                      <span className="text-[19px] font-black text-purple-300 font-num block leading-none">
                        {selectedPlayer.potential}
                      </span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-purple-400/80 block mt-1">
                        POTENCIAL
                      </span>
                    </div>

                    <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-2.5 text-center">
                      <span className="text-[14px] font-black text-amber-300 font-num block leading-tight mt-0.5">
                        {formatMoney(selectedPlayer.value)}
                      </span>
                      <span className="text-[9px] font-black uppercase tracking-widest text-amber-400/80 block mt-1">
                        VALOR
                      </span>
                    </div>
                  </div>

                  {/* Physical & Technical Profile */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-surface2/60 p-2.5 text-[10px] text-center">
                    <div>
                      <span className="text-faint block uppercase">Físico</span>
                      <span className="font-bold text-slate-200">{selectedPlayer.height || 180}cm · {selectedPlayer.weight || 74}kg</span>
                    </div>
                    <div>
                      <span className="text-faint block uppercase">Pie Hábil</span>
                      <span className="font-bold text-cyan-300">{selectedPlayer.preferred_foot === 2 ? "Zurdo" : "Derecho"}</span>
                    </div>
                    <div>
                      <span className="text-faint block uppercase">Filigranas / PM</span>
                      <span className="font-bold text-amber-300">
                        {selectedPlayer.skill_moves || 3}★ / {selectedPlayer.weak_foot || 3}★
                      </span>
                    </div>
                  </div>

                  {/* RADAR HEXAGON CHART */}
                  <div className="rounded-2xl border border-white/10 bg-surface/60 p-4">
                    <HexagonRadar
                      attributes={selectedPlayer.attributes}
                      archetype={selectedPlayer.archetype}
                    />
                  </div>

                  {/* ACTION BUTTONS */}
                  <div className="space-y-2 pt-1">
                    <button
                      onClick={() => handlePromote(selectedPlayer)}
                      className="w-full rounded-xl bg-gradient-to-r from-accent to-emerald-500 p-2.5 text-xs font-black uppercase tracking-wider text-black shadow-lg hover:brightness-110 transition active:scale-95"
                    >
                      ✓ Promover al Primer Equipo (FC 26)
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        to={`/player/${selectedPlayer.id}`}
                        className="rounded-xl border border-cyan-500/30 bg-cyan-950/40 p-2 text-center text-[11px] font-bold text-cyan-300 hover:bg-cyan-900/50 transition"
                      >
                        🔍 Perfil Completo
                      </Link>
                      <button
                        onClick={() => handleRelease(selectedPlayer)}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-center text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 transition"
                      >
                        ✕ Liberar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: DETAILED STATS */}
              {rightTab === "stats" && (
                <div className="space-y-3 animate-fade-in text-xs">
                  {/* Macro stats */}
                  <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 space-y-2.5">
                    <h4 className="text-[10px] font-black tracking-wider text-accent uppercase">
                      Atributos Principales
                    </h4>
                    <div className="space-y-2">
                      {Object.entries(selectedPlayer.attributes).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between text-[11px]">
                          <span className="text-faint uppercase font-bold">{k}:</span>
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-1.5 rounded-full bg-surface3 overflow-hidden">
                              <div
                                className="h-full bg-cyan-400 rounded-full"
                                style={{ width: `${v}%` }}
                              />
                            </div>
                            <span className="font-num font-black text-white w-6 text-right">{v}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* FC26 detailed sub-stats */}
                  {selectedPlayer.fc_attributes && Object.keys(selectedPlayer.fc_attributes).length > 0 && (
                    <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 space-y-2">
                      <h4 className="text-[10px] font-black tracking-wider text-faint uppercase">
                        Perfil Detallado FC26 (29 Stats)
                      </h4>
                      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
                        {Object.entries(selectedPlayer.fc_attributes).map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between text-[10px] border-b border-white/5 py-0.5">
                            <span className="text-faint capitalize">{k}:</span>
                            <span className="font-num font-bold text-slate-200">{v}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: CONTRACT & CATEGORY */}
              {rightTab === "contract" && (
                <div className="space-y-3 animate-fade-in text-xs">
                  <div className="rounded-2xl border border-white/10 bg-surface/60 p-4 space-y-3">
                    <h4 className="text-[10px] font-black tracking-wider text-accent uppercase">
                      Categoría y Desarrollo
                    </h4>
                    <div className="flex justify-between">
                      <span className="text-faint">Categoría Actual:</span>
                      <span className="font-bold text-cyan-300">{selectedPlayer.category}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-faint">Progreso de Crecimiento:</span>
                      <span className="font-bold text-good font-num">{selectedPlayer.development.toFixed(1)} / 100 XP</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-faint">Fin de Contrato:</span>
                      <span className="font-bold text-slate-200 font-num">{selectedPlayer.contract_exp}</span>
                    </div>

                    <div className="pt-2 border-t border-white/5 space-y-1.5">
                      <span className="text-[10px] font-bold text-faint block">Cambiar de Categoría:</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(["U15", "U16", "U18", "U19", "U21"] as const).map((cat) => (
                          <button
                            key={cat}
                            disabled={selectedPlayer.category === cat}
                            onClick={() => handleMove(selectedPlayer, cat)}
                            className={`rounded-lg py-1.5 text-[10px] font-black transition ${
                              selectedPlayer.category === cat
                                ? "bg-accent/20 text-accent border border-accent/40"
                                : "bg-surface2 text-muted hover:text-white"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: COACH CHAT & STAFF MODULE */}
              {rightTab === "coach_staff" && (
                <div className="space-y-3 animate-fade-in text-xs">
                  {/* Sub-tab switcher: CHAT vs STAFF TÉCNICO */}
                  <div className="flex items-center gap-1 rounded-lg bg-surface3/80 p-0.5 text-[10px] font-black uppercase border border-white/5">
                    <button
                      onClick={() => setCoachSubTab("chat")}
                      className={`flex-1 py-1 rounded transition ${
                        coachSubTab === "chat" ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30" : "text-faint hover:text-white"
                      }`}
                    >
                      💬 Chat con el Jugador
                    </button>
                    <button
                      onClick={() => setCoachSubTab("staff")}
                      className={`flex-1 py-1 rounded transition ${
                        coachSubTab === "staff" ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30" : "text-faint hover:text-white"
                      }`}
                    >
                      👔 Cuerpo Técnico (Staff)
                    </button>
                  </div>

                  {coachSubTab === "chat" ? (
                    <div className="space-y-3">
                      {/* Quick Interactive Prompts */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => handleSendChat("¡Gran trabajo en los entrenamientos! Sigue con este compromiso.", "elogio")}
                          disabled={chatLoading}
                          className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-1.5 text-left text-[10px] text-emerald-300 hover:bg-emerald-900/40 transition disabled:opacity-50"
                        >
                          <span className="font-bold block">🌟 Elogiar rendimiento</span>
                          <span className="text-[8px] text-emerald-400/70">+Moral y confianza</span>
                        </button>
                        <button
                          onClick={() => handleSendChat("Quiero hablar de tu plan de desarrollo a medio plazo.", "desarrollo")}
                          disabled={chatLoading}
                          className="rounded-lg border border-cyan-500/30 bg-cyan-950/30 p-1.5 text-left text-[10px] text-cyan-300 hover:bg-cyan-900/40 transition disabled:opacity-50"
                        >
                          <span className="font-bold block">📈 Plan de desarrollo</span>
                          <span className="text-[8px] text-cyan-400/70">Enfoque formativo</span>
                        </button>
                        <button
                          onClick={() => handleSendChat("Creo que rindirías mejor cambiando a una nueva posición táctica.", "posicion")}
                          disabled={chatLoading}
                          className="rounded-lg border border-purple-500/30 bg-purple-950/30 p-1.5 text-left text-[10px] text-purple-300 hover:bg-purple-900/40 transition disabled:opacity-50"
                        >
                          <span className="font-bold block">🔄 Cambio de posición</span>
                          <span className="text-[8px] text-purple-400/70">Adaptabilidad</span>
                        </button>
                        <button
                          onClick={() => handleSendChat("Necesito que muestres mayor intensidad y concentración.", "disciplina")}
                          disabled={chatLoading}
                          className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-left text-[10px] text-rose-300 hover:bg-rose-900/40 transition disabled:opacity-50"
                        >
                          <span className="font-bold block">⚠ Exigir intensidad</span>
                          <span className="text-[8px] text-rose-400/70">Rigor y disciplina</span>
                        </button>
                      </div>

                      {/* Chat Messages Messenger Box */}
                      <div className="rounded-2xl border border-white/10 bg-surface/70 p-3 space-y-2">
                        <div className="max-h-56 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
                          {chatMessages.map((m) => (
                            <div
                              key={m.id}
                              className={`flex flex-col ${m.sender === "coach" ? "items-end" : "items-start"}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-xl px-3 py-2 text-[11px] ${
                                  m.sender === "coach"
                                    ? "bg-cyan-600 text-white rounded-br-none shadow-md"
                                    : "bg-surface2 text-slate-100 rounded-bl-none border border-white/10"
                                }`}
                              >
                                {m.sender === "player" && (
                                  <div className="flex items-center gap-1 text-[9px] font-black text-fuchsia-300 uppercase mb-0.5">
                                    <span>{selectedPlayer.name}</span>
                                    <span>·</span>
                                    <span>★ {selectedPlayer.personality_name}</span>
                                  </div>
                                )}
                                <p className="leading-snug">{m.text}</p>
                                {m.effect?.text && (
                                  <span className="mt-1 inline-block rounded bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 text-[9px] font-black">
                                    {m.effect.text}
                                  </span>
                                )}
                              </div>
                              <span className="text-[8px] text-faint px-1 mt-0.5">
                                {m.created_at ? m.created_at.slice(11, 16) : ""}
                              </span>
                            </div>
                          ))}
                          {chatMessages.length === 0 && (
                            <div className="text-center py-6 text-faint text-[10px]">
                              Inicia una conversación con {selectedPlayer.name} para guiar su desarrollo.
                            </div>
                          )}
                          <div ref={chatBottomRef} />
                        </div>

                        {/* Text input for custom coach speech */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSendChat();
                          }}
                          className="flex items-center gap-1.5 pt-2 border-t border-white/5"
                        >
                          <input
                            type="text"
                            placeholder="Escribe un mensaje al jugador…"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                            disabled={chatLoading}
                            className="flex-1 rounded-xl border border-white/10 bg-[#060a12] px-3 py-1.5 text-xs text-text placeholder-faint focus:border-cyan-400 focus:outline-none disabled:opacity-50"
                          />
                          <button
                            type="submit"
                            disabled={chatLoading || !chatInput.trim()}
                            className="rounded-xl bg-accent px-3 py-1.5 text-xs font-black text-black hover:brightness-110 disabled:opacity-40 transition"
                          >
                            Enviar
                          </button>
                        </form>
                      </div>
                    </div>
                  ) : (
                    /* STAFF COACHES VIEW */
                    <div className="space-y-3">
                      <h4 className="text-[10px] font-black tracking-wider text-accent uppercase">
                        Cuerpo Técnico de Divisiones Inferiores
                      </h4>

                      <div className="space-y-2.5">
                        {coaches.map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl border border-white/10 bg-surface/70 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-lg">{c.avatar || "👨‍🏫"}</span>
                                <div>
                                  <h5 className="font-bold text-white text-[11px] leading-tight">{c.name}</h5>
                                  <span className="text-[9px] text-cyan-300 font-bold uppercase">{c.role}</span>
                                </div>
                              </div>
                              <span className="text-[9px] font-black text-faint bg-surface2 px-2 py-0.5 rounded border border-white/5">
                                {c.category}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[10px] bg-surface2/50 p-2 rounded-lg">
                              <div>
                                <span className="text-faint block">Desarrollo Táctico:</span>
                                <span className="font-bold text-good font-num">{c.tactical_dev}/100</span>
                              </div>
                              <div>
                                <span className="text-faint block">Motivación:</span>
                                <span className="font-bold text-amber-300 font-num">{c.motivation}/100</span>
                              </div>
                              <div className="col-span-2 border-t border-white/5 pt-1 mt-0.5">
                                <span className="text-faint block text-[9px]">Especialidad:</span>
                                <span className="font-bold text-slate-200 text-[10px]">{c.specialty}</span>
                              </div>
                            </div>

                            {/* Reports & Recommendations from this Coach */}
                            {c.reports && c.reports.length > 0 && (
                              <div className="space-y-1.5 pt-1">
                                <span className="text-[9px] font-bold text-faint uppercase block">
                                  Informes y Recomendaciones:
                                </span>
                                {c.reports.map((rep) => (
                                  <div key={rep.id} className="space-y-1">
                                    {rep.recommendations.map((rec, idx) => (
                                      <div
                                        key={idx}
                                        className="rounded-lg border border-cyan-500/20 bg-cyan-950/20 p-2 text-[10px] space-y-1"
                                      >
                                        <div className="flex items-center justify-between">
                                          <span className="font-bold text-cyan-300">⚡ {rec.player_name}</span>
                                          <span className="text-[8px] font-black text-faint uppercase">{rec.type}</span>
                                        </div>
                                        <p className="text-slate-300 leading-tight text-[9px]">{rec.text}</p>
                                        {rec.suggested_pos != null && (
                                          <button
                                            onClick={() => {
                                              const targetPlayer = academy.find((p) => p.id === rec.player_id);
                                              if (targetPlayer) {
                                                setSelectedPlayer(targetPlayer);
                                                handleStartRetraining(rec.suggested_pos!);
                                              }
                                            }}
                                            className="mt-1 rounded bg-cyan-500/30 text-cyan-200 px-2 py-0.5 text-[9px] font-black hover:bg-cyan-500/40 transition"
                                          >
                                            🔄 Iniciar Reentrenamiento a {rec.suggested_pos_name}
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <CmdFeedback kind={fb.kind} text={fb.text} className="mt-2" />
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-center text-faint p-6">
              Selecciona un juvenil para ver su perfil completo.
            </div>
          )}
        </aside>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          4. BOTTOM STATISTICS FOOTER (GAFFER STYLE)
          ───────────────────────────────────────────────────────────── */}
      <footer className="flex shrink-0 items-center justify-between border-t border-white/10 bg-[#060a12] px-6 py-2.5 text-xs text-faint">
        <div className="flex items-center gap-8 font-black uppercase text-[10px] tracking-wider">
          <div>
            <span className="text-faint block">SQUAD SIZE</span>
            <span className="text-white text-xs font-num font-black">{totalSquadSize}</span>
          </div>
          <div>
            <span className="text-faint block">AVG AGE</span>
            <span className="text-white text-xs font-num font-black">{avgAge}</span>
          </div>
          <div>
            <span className="text-faint block">SQUAD VALUE</span>
            <span className="text-amber-300 text-xs font-num font-black">{formatMoney(totalValue)}</span>
          </div>
          <div>
            <span className="text-faint block">WAGE BUDGET</span>
            <span className="text-white text-xs font-num font-black">€518K /wk</span>
          </div>
          <div>
            <span className="text-faint block">AVG OVR</span>
            <span className="text-cyan-300 text-xs font-num font-black">{avgOvr}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[10px] text-faint">
          <span>☰ Cantera de Promesas</span>
          <span>·</span>
          <span>GAFFER Youth System</span>
        </div>
      </footer>
    </div>
  );
}