import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  api,
  startNegotiationSessionApi,
  getTrainingDevelopment,
  setPlayerDevelopmentPlan,
  getShortlistIds,
  toggleShortlistApi,
  type Negotiation,
  type PlayerDevelopmentItem,
} from "../api/client";
import { Badge, formatMoney, PlayerFace, TeamCrest, NationFlag, SectionTitle } from "../components/ui";
import { ConditionEditor } from "../components/ConditionEditor";
import { PlayerPositionMap } from "../components/PlayerPositionMap";
import { LoanBadge } from "../components/LoanBadge";
import { formatPosEs } from "./Formacion";
import { RemoteChatModal } from "../components/RemoteChatModal";
import { IconChevron, IconSync } from "../components/icons";

interface PlayerRes {
  player: {
    playerid: number;
    name: string;
    age: number;
    position_name: string;
    overall: number;
    potential: number;
    nationality: number | null;
    nationality_name: string;
    nationality_code: string | null;
    value: number | null;
    wage: number | null;
    contract_end: string | null;
    form: number | null;
    fitness: number | null;
    sharpness: number | null;
    morale: number | null;
    loaned_out?: number;
    is_loaned_in?: number;
    loan_team_id?: number | null;
    loan_team_name?: string | null;
    team_id: number | null;
    team_name: string;
    skills: string | null;
    traits: string | null;
    playstyles: string | null;
    is_external?: boolean;
    is_academy?: boolean;
    transfer_fee?: number | null;
    value_breakdown?: {
      baseOvrValue: number;
      posMultiplier: number;
      potMultiplier: number;
      ageMultiplier: number;
      marketValue: number;
      contractMonthsRemaining: number;
      contractMultiplier: number;
      estimatedTransferFee: number;
      isExpiringSoon: boolean;
      isFreeAgent: boolean;
    };
  };
  stats: Array<{ comp: string; app: number; goals: number; assists: number; avg: number }>;
  attributes: Record<string, string>;
}

// Cálculo de los 6 pilares de la carta EA FC 26
function calcFaceStats(a: Record<string, string>, isGk: boolean) {
  const get = (k: string) => Number(a[k]) || 0;
  if (isGk) {
    return [
      { key: "DIV", label: "Estirada", val: get("pacdiv") || get("gkdiving") || 60 },
      { key: "REF", label: "Reflejos", val: get("driref") || get("gkreflexes") || 60 },
      { key: "HAN", label: "Paradas", val: get("shohan") || get("gkhandling") || 60 },
      { key: "KIC", label: "Saques", val: get("paskic") || get("gkkicking") || 60 },
      { key: "POS", label: "Posición", val: get("defspe") || get("gkpositioning") || 60 },
      { key: "SPE", label: "Velocidad", val: get("phypos") || Math.round(((get("acceleration") || 50) + (get("sprintspeed") || 50)) / 2) },
    ];
  }
  return [
    {
      key: "PAC",
      label: "Ritmo",
      val: get("pacdiv") || get("pac") || Math.round((get("acceleration") * 0.45 + get("sprintspeed") * 0.55)) || Math.round(((get("acceleration") || 60) + (get("sprintspeed") || 60)) / 2),
    },
    {
      key: "SHO",
      label: "Tiro",
      val: get("shohan") || get("sho") || Math.round(get("finishing") * 0.45 + get("shotpower") * 0.20 + get("longshots") * 0.20 + get("positioning") * 0.15) || 60,
    },
    {
      key: "PAS",
      label: "Pase",
      val: get("paskic") || get("pas") || Math.round(get("shortpassing") * 0.35 + get("vision") * 0.25 + get("crossing") * 0.20 + get("longpassing") * 0.20) || 60,
    },
    {
      key: "DRI",
      label: "Regate",
      val: get("driref") || get("dri") || Math.round(get("dribbling") * 0.50 + get("ballcontrol") * 0.35 + get("agility") * 0.10 + get("balance") * 0.05) || 60,
    },
    {
      key: "DEF",
      label: "Defensa",
      val: get("defspe") || get("def") || Math.round(get("defensiveawareness") * 0.35 + get("standingtackle") * 0.35 + get("interceptions") * 0.20 + get("headingaccuracy") * 0.10) || 60,
    },
    {
      key: "PHY",
      label: "Físico",
      val: get("phypos") || get("phy") || Math.round(get("strength") * 0.50 + get("stamina") * 0.25 + get("jumping") * 0.15 + get("aggression") * 0.10) || 60,
    },
  ];
}

function fcColor(val: number | null | undefined): string {
  const v = Number(val) || 0;
  if (v >= 85) return "text-emerald-400 font-black";
  if (v >= 75) return "text-green-400 font-bold";
  if (v >= 65) return "text-yellow-400 font-semibold";
  if (v >= 50) return "text-orange-400 font-medium";
  return "text-red-400";
}

function RadarChart({ values, labels }: { values: number[]; labels: string[] }) {
  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const r = 62;
  const n = values.length;

  const point = (i: number, scale: number) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [cx + Math.cos(angle) * r * scale, cy + Math.sin(angle) * r * scale] as const;
  };

  const polygon = (scale: number) =>
    Array.from({ length: n }, (_, i) => point(i, scale).join(",")).join(" ");

  const dataPolygon = values
    .map((v, i) => {
      const [x, y] = point(i, Math.max(0.1, Math.min(1, v / 99)));
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="mx-auto select-none">
      {[0.25, 0.5, 0.75, 1].map((s) => (
        <polygon
          key={s}
          points={polygon(s)}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
        />
      ))}
      {values.map((_, i) => {
        const [x, y] = point(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />;
      })}
      <polygon
        points={dataPolygon}
        fill="rgba(0,229,255,0.18)"
        stroke="#00e5ff"
        strokeWidth="1.8"
        className="drop-shadow-[0_0_8px_rgba(0,229,255,0.4)]"
      />
      {values.map((v, i) => {
        const [x, y] = point(i, Math.max(0.1, Math.min(1, v / 99)));
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="3"
            fill="#00e5ff"
            className="drop-shadow-[0_0_4px_rgba(0,229,255,0.8)]"
          />
        );
      })}
      {labels.map((l, i) => {
        const [x, y] = point(i, 1.25);
        return (
          <text
            key={l}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#94a3b8"
            fontSize="9"
            fontWeight="700"
          >
            {l}
          </text>
        );
      })}
    </svg>
  );
}

export default function PlayerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<PlayerRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [neg, setNeg] = useState<Negotiation | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [isShortlisted, setIsShortlisted] = useState(false);
  const [shortlistBusy, setShortlistBusy] = useState(false);
  const [devInfo, setDevInfo] = useState<PlayerDevelopmentItem | null>(null);

  useEffect(() => {
    if (!id) return;
    setError(null);
    api<PlayerRes>(`/player/${id}`)
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        console.error(err);
        setError("No se pudo cargar la información del jugador o no existe en la base de datos.");
      });

    getShortlistIds()
      .then((res) => {
        setIsShortlisted(res.ids.includes(Number(id)));
      })
      .catch(console.error);

    getTrainingDevelopment()
      .then((res) => {
        const found = res.players.find((x) => x.playerid === Number(id));
        if (found) setDevInfo(found);
      })
      .catch(console.error);
  }, [id]);

  const handleToggleShortlist = async () => {
    if (!data?.player || shortlistBusy) return;
    setShortlistBusy(true);
    try {
      const pid = data.player.playerid;
      const res = await toggleShortlistApi(pid, data.player.is_external ? "team" : "team");
      setIsShortlisted(res.in_shortlist);
    } catch (e) {
      console.error("Error al alternar preselección:", e);
    } finally {
      setShortlistBusy(false);
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <div className="mb-3 size-12 rounded-full bg-bad/20 flex items-center justify-center text-bad font-black">
          ⚠️
        </div>
        <h2 className="text-lg font-bold text-text mb-2">Jugador no encontrado</h2>
        <p className="text-sm text-faint max-w-md mb-6">{error}</p>
        <div className="flex gap-3">
          <button
            onClick={() => navigate(-1)}
            className="rounded-xl border border-white/10 bg-surface px-4 py-2 text-xs font-bold uppercase text-text hover:border-accent/40"
          >
            ← Volver
          </button>
          <button
            onClick={() => navigate("/market")}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-bold uppercase text-on-accent hover:opacity-90"
          >
            Ir al Mercado
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-faint">
        <IconSync className="mr-2 size-4 animate-spin text-accent" />
        Cargando jugador…
      </div>
    );
  }

  const p = data.player;
  const a = data.attributes;
  const isGk = (p.position_name || "").toUpperCase() === "GK" || (p.position_name || "").toUpperCase() === "PO";
  const isMyTeam = !p.is_external && p.loaned_out !== 1;

  const handleStartChat = async () => {
    if (!p) return;
    setChatLoading(true);
    try {
      const res = await startNegotiationSessionApi(
        isMyTeam ? "renewal" : "signing",
        p.playerid,
        p.is_external ? "team" : undefined,
        p.is_external
          ? {
              buyerName: p.team_name,
              playerName: p.name,
              playerOverall: p.overall,
              playerValue: p.value ?? undefined,
            }
          : undefined,
      );
      setNeg(res.negotiation);
      setIsChatOpen(true);
    } catch (e) {
      alert(`No se pudo abrir el chat de negociación: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setChatLoading(false);
    }
  };

  const getAttr = (key: string): number => Number(a[key]) || 0;

  // 6 Face Stats de la carta FC26
  const faceStats = calcFaceStats(a, isGk);

  // Categorías completas de atributos EA FC 26
  const attrCategories = isGk
    ? [
        {
          name: "Portería (Goalkeeping)",
          items: [
            { label: "Estirada", val: getAttr("gkdiving") },
            { label: "Manejo / Blocaje", val: getAttr("gkhandling") },
            { label: "Saques", val: getAttr("gkkicking") },
            { label: "Colocación", val: getAttr("gkpositioning") },
            { label: "Reflejos", val: getAttr("gkreflexes") },
          ],
        },
        {
          name: "Físico & Velocidad",
          items: [
            { label: "Aceleración", val: getAttr("acceleration") },
            { label: "Velocidad de Sprint", val: getAttr("sprintspeed") },
            { label: "Agilidad", val: getAttr("agility") },
            { label: "Reacciones", val: getAttr("reactions") },
            { label: "Salto", val: getAttr("jumping") },
            { label: "Fuerza", val: getAttr("strength") },
          ],
        },
        {
          name: "Pase & Mental",
          items: [
            { label: "Pase Corto", val: getAttr("shortpassing") },
            { label: "Pase Largo", val: getAttr("longpassing") },
            { label: "Visión", val: getAttr("vision") },
            { label: "Control de Balón", val: getAttr("ballcontrol") },
            { label: "Serenidad", val: getAttr("composure") || 65 },
          ],
        },
      ]
    : [
        {
          name: "Ritmo (Pace)",
          items: [
            { label: "Aceleración", val: getAttr("acceleration") },
            { label: "Velocidad de Sprint", val: getAttr("sprintspeed") },
          ],
        },
        {
          name: "Tiro (Shooting)",
          items: [
            { label: "Posicionamiento", val: getAttr("positioning") },
            { label: "Definición", val: getAttr("finishing") },
            { label: "Potencia de Tiro", val: getAttr("shotpower") },
            { label: "Tiros Lejanos", val: getAttr("longshots") },
            { label: "Voleas", val: getAttr("volleys") },
            { label: "Penales", val: getAttr("penalties") },
          ],
        },
        {
          name: "Pase (Passing)",
          items: [
            { label: "Visión", val: getAttr("vision") },
            { label: "Centros", val: getAttr("crossing") },
            { label: "Precisión Faltas", val: getAttr("freekickaccuracy") },
            { label: "Pase Corto", val: getAttr("shortpassing") },
            { label: "Pase Largo", val: getAttr("longpassing") },
            { label: "Efecto", val: getAttr("curve") },
          ],
        },
        {
          name: "Regate (Dribbling)",
          items: [
            { label: "Agilidad", val: getAttr("agility") },
            { label: "Equilibrio", val: getAttr("balance") },
            { label: "Reacciones", val: getAttr("reactions") },
            { label: "Control de Balón", val: getAttr("ballcontrol") },
            { label: "Regates", val: getAttr("dribbling") },
            { label: "Serenidad", val: getAttr("composure") || 65 },
          ],
        },
        {
          name: "Defensa (Defending)",
          items: [
            { label: "Intercepciones", val: getAttr("interceptions") },
            { label: "Precisión Cabeceo", val: getAttr("headingaccuracy") },
            { label: "Conciencia Defensiva", val: getAttr("defensiveawareness") || getAttr("marking") },
            { label: "Entrada Limpia", val: getAttr("standingtackle") },
            { label: "Barrida", val: getAttr("slidingtackle") },
          ],
        },
        {
          name: "Físico (Physicality)",
          items: [
            { label: "Salto", val: getAttr("jumping") },
            { label: "Resistencia", val: getAttr("stamina") },
            { label: "Fuerza", val: getAttr("strength") },
            { label: "Agresividad", val: getAttr("aggression") },
          ],
        },
      ];

  const skillMoves = a.skillmoves ? Number(a.skillmoves) : 3;
  const weakFoot = a.weakfootabilitytypecode ? Number(a.weakfootabilitytypecode) : 3;
  const repStars = a.internationalrep ? Number(a.internationalrep) : 2;
  const preferredFootText =
    Number(a.preferredfoot) === 2 || String(a.preferredfoot).toLowerCase().includes("left") || String(a.preferredfoot).toLowerCase().includes("izq")
      ? "Izquierdo"
      : "Derecho";

  const traitsList = p.traits ? p.traits.split("|").filter(Boolean) : [];
  const playstylesList = p.playstyles ? p.playstyles.split("|").filter(Boolean) : [];

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* ─────────────────────────────────────────────────────────────
          1. HEADER CARD (COMPACT FACE AVATAR + FC26 LOCKUP)
          ───────────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-4 min-w-0">
          {/* Compact Player Face Avatar */}
          <div className="relative shrink-0">
            <PlayerFace
              playerid={p.playerid}
              size="xl"
              fallback={p.position_name}
              className="border-2 border-white/20 shadow-lg ring-2 ring-accent/30"
            />
          </div>

          <div className="min-w-0">
            {/* Breadcrumb / Position Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => navigate("/squad")}
                className="text-[11px] font-bold text-faint hover:text-text transition flex items-center gap-1"
              >
                <span>Plantilla</span>
                <IconChevron className="size-3" />
              </button>
              <Badge tone="accent">{formatPosEs(p.position_name)}</Badge>
              {p.age <= 21 && (
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-300 border border-emerald-500/30">
                  PROMESA
                </span>
              )}
              {p.loaned_out ? (
                <LoanBadge direction="out" teamId={p.loan_team_id} teamName={p.loan_team_name} />
              ) : p.is_loaned_in ? (
                <LoanBadge direction="in" teamId={p.loan_team_id} teamName={p.loan_team_name} />
              ) : null}
            </div>

            {/* Player Name */}
            <h1 className="mt-1 truncate text-2xl sm:text-3xl font-black uppercase tracking-tight text-text-strong">
              {p.name}
            </h1>

            {/* Club & Country meta info */}
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <TeamCrest teamid={p.team_id} size="sm" fallback="" />
                <strong className="text-text-strong">{p.team_name}</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <NationFlag code={p.nationality_code} size="sm" />
                <span>{p.nationality_name}</span>
                <span className="text-faint">({p.age} años)</span>
              </span>
              {a.height && (
                <span className="text-faint">
                  {Number(a.height) > 3 ? (Number(a.height) / 100).toFixed(2) : a.height} m
                  {a.weight ? ` · ${a.weight} kg` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Stat Tiles & Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="gaffer-stat-tile">
            <div className="font-num text-2xl font-black text-accent">{p.overall}</div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-faint">OVR</div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="font-num text-2xl font-bold text-text-strong">{p.potential}</div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-faint">POT</div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="font-num text-base font-extrabold text-text-strong">{formatMoney(p.value)}</div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-faint">VALOR MERCADO</div>
            {p.transfer_fee != null && p.transfer_fee !== p.value && (
              <div className="text-[9px] font-bold text-emerald-400">
                Fichaje: ~{formatMoney(p.transfer_fee)}
              </div>
            )}
          </div>
          <div className={`gaffer-stat-tile ${p.value_breakdown?.isExpiringSoon ? "border-amber-500/40 bg-amber-500/10" : ""}`}>
            <div className="font-num text-xs font-bold text-text-strong">{formatMoney(p.wage)}/sem</div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-faint flex items-center justify-center gap-1">
              <span>HASTA {p.contract_end ?? "2027"}</span>
              {p.value_breakdown?.isExpiringSoon && (
                <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[8px] font-black text-amber-300">
                  ⚠️ -1 AÑO
                </span>
              )}
            </div>
          </div>

          {/* Botón Preselección */}
          <button
            onClick={handleToggleShortlist}
            disabled={shortlistBusy}
            title={isShortlisted ? "Quitar de la preselección" : "Añadir a la preselección"}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition shadow-md ${
              isShortlisted
                ? "border-amber-400/50 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                : "border-white/20 bg-surface/80 text-muted hover:border-white/40 hover:text-text"
            }`}
          >
            <span className={isShortlisted ? "text-amber-400 font-black" : ""}>{isShortlisted ? "★" : "☆"}</span>
            <span>{isShortlisted ? "En Preselección" : "Preseleccionar"}</span>
          </button>

          {/* Botón Negociar / Renovar */}
          <button
            onClick={handleStartChat}
            disabled={chatLoading}
            className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2 text-xs font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20 shadow-md disabled:opacity-50"
          >
            <span>💬</span>
            <span>{isMyTeam ? "Renovar Contrato" : "Negociar Fichaje"}</span>
          </button>
        </div>
      </header>

      {/* ─────────────────────────────────────────────────────────────
          2. EA FC26 6-PILLAR FACE STATS BANNER
          ───────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {faceStats.map((fs) => (
          <div
            key={fs.key}
            className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-surface/90 py-2.5 px-2 shadow-md backdrop-blur-md transition hover:border-accent/40"
          >
            <span className="text-[10px] font-black tracking-widest text-faint uppercase">
              {fs.key}
            </span>
            <span className={`font-num text-xl sm:text-2xl ${fcColor(fs.val)}`}>
              {fs.val}
            </span>
            <span className="text-[9px] font-semibold text-muted">
              {fs.label}
            </span>
            <div className="mt-1 h-1 w-full rounded-full bg-surface3 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-accent to-cyan-300 rounded-full"
                style={{ width: `${Math.min(100, Math.max(5, fs.val))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. SKILLS & PLAYSTYLES BAR
          ───────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface/80 px-4 py-3 text-xs backdrop-blur-md">
        {/* Left: Star Ratings (Skills & Weak Foot) */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Filigranas:</span>
            <span className="text-accent font-bold">
              {"★".repeat(skillMoves)}{"☆".repeat(5 - skillMoves)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Pierna Mala:</span>
            <span className="text-accent font-bold">
              {"★".repeat(weakFoot)}{"☆".repeat(5 - weakFoot)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Pie Hábil:</span>
            <strong className="text-text-strong">{preferredFootText}</strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Reputación:</span>
            <span className="text-accent font-bold">
              {"★".repeat(repStars)}{"☆".repeat(5 - repStars)}
            </span>
          </div>
        </div>

        {/* Right: PlayStyles & Traits */}
        {(playstylesList.length > 0 || traitsList.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-faint mr-1">PlayStyles:</span>
            {[...playstylesList, ...traitsList].slice(0, 5).map((ps) => (
              <span
                key={ps}
                className="rounded-lg border border-accent/30 bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent"
              >
                ✦ {ps}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          4. MAIN 3-COLUMN LAYOUT (POSITIONS, ATTRIBUTES, DEV/CONDITION)
          ───────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Col 1: Position Minimap & Radar (lg:col-span-4) */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Position Minimap */}
          <PlayerPositionMap
            primaryPos={
              a.preferredposition1 != null
                ? Number(a.preferredposition1)
                : p.position_name
            }
            secondaryPositions={[
              a.preferredposition2,
              a.preferredposition3,
              a.preferredposition4,
            ].filter((x) => x != null && String(x).trim() !== "")}
          />

          {/* Radar Chart */}
          <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
            <SectionTitle>Radar de Habilidad EA FC</SectionTitle>
            <RadarChart
              values={faceStats.map((s) => s.val)}
              labels={faceStats.map((s) => s.key)}
            />
          </div>

          {/* Season Stats Table */}
          <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
            <SectionTitle>Estadísticas de Temporada</SectionTitle>
            {data.stats.length === 0 ? (
              <p className="text-xs text-faint py-3 text-center">Sin partidos registrados aún.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/5 text-left text-[9px] uppercase tracking-wider text-faint">
                      <th className="pb-2">Comp</th>
                      <th className="pb-2 text-center">PJ</th>
                      <th className="pb-2 text-center">Goles</th>
                      <th className="pb-2 text-center">Asist</th>
                      <th className="pb-2 text-right">Calif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.stats.map((s) => (
                      <tr key={s.comp} className="hover:bg-white/[0.02]">
                        <td className="py-2 font-bold text-text">{s.comp}</td>
                        <td className="font-num py-2 text-center text-muted">{s.app}</td>
                        <td className="font-num py-2 text-center font-bold text-accent">{s.goals}</td>
                        <td className="font-num py-2 text-center text-muted">{s.assists}</td>
                        <td className="font-num py-2 text-right font-bold text-good">{s.avg ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Col 2: Complete EA FC Attributes Breakdown (lg:col-span-5) */}
        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-surface/90 p-5 shadow-xl backdrop-blur-md space-y-5">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <SectionTitle>Desglose de Atributos</SectionTitle>
            <div className="flex items-center gap-2 text-[10px] text-faint">
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-400" /> 85+</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-green-400" /> 75+</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-yellow-400" /> 65+</span>
            </div>
          </div>

          <div className="space-y-4">
            {attrCategories.map((cat) => (
              <div key={cat.name} className="space-y-1.5">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-accent border-b border-accent/20 pb-1">
                  {cat.name}
                </h3>
                <div className="space-y-1">
                  {cat.items.map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3 text-xs py-0.5">
                      <span className="text-muted text-[11px] truncate">{item.label}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="h-1.5 w-16 rounded-full bg-surface3 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-accent to-cyan-300 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(5, item.val))}%` }}
                          />
                        </div>
                        <span className={`font-num w-6 text-right text-xs ${fcColor(item.val)}`}>
                          {item.val || "—"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Col 3: Development, Condition & Management (lg:col-span-3) */}
        <div className="lg:col-span-3 flex flex-col gap-5">
          {/* Plan de Desarrollo */}
          {devInfo && (
            <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-3">
              <div className="flex items-center justify-between">
                <SectionTitle>Plan de Desarrollo</SectionTitle>
                <span className="text-[10px] font-black uppercase tracking-wider text-accent">
                  ⚡ {devInfo.eta_weeks} sem para +1
                </span>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-faint block mb-1">
                  Rol / Enfoque
                </label>
                <select
                  value={devInfo.plan_key}
                  onChange={async (e) => {
                    await setPlayerDevelopmentPlan(devInfo.playerid, { planKey: e.target.value });
                    const updated = await getTrainingDevelopment();
                    setDevInfo(updated.players.find((x) => x.playerid === devInfo.playerid) || null);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-surface2 px-2.5 py-1.5 text-xs font-bold text-text focus:border-accent focus:outline-none"
                >
                  {devInfo.available_plans.map((pl) => (
                    <option key={pl.key} value={pl.key}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-faint mb-1 font-semibold">
                  <span>Progreso (+1 OVR)</span>
                  <span className="font-num text-accent">
                    {Math.min(100, Math.round((devInfo.progress_xp / Math.max(1, devInfo.target_xp)) * 100))}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface3">
                  <div
                    className="h-full bg-gradient-to-r from-accent to-cyan-300 rounded-full transition-all"
                    style={{ width: `${Math.min(100, (devInfo.progress_xp / Math.max(1, devInfo.target_xp)) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1 pt-1">
                {devInfo.target_attrs.slice(0, 4).map((at) => (
                  <span
                    key={at}
                    className="rounded-md border border-accent/30 bg-accent/15 px-2 py-0.5 text-[9px] font-bold text-accent"
                  >
                    ✦ {at} +1
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Condition Editor */}
          <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
            <SectionTitle>Ajuste de Condición</SectionTitle>
            <ConditionEditor
              player={{
                playerid: p.playerid,
                name: p.name,
                morale: p.morale ?? 65,
                form: p.form ?? 50,
                fitness: p.fitness ?? 75,
                sharpness: p.sharpness ?? 50,
              }}
            />
          </div>

          {/* Contract Details */}
          <div className="rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md space-y-2 text-xs">
            <SectionTitle>Contrato</SectionTitle>
            <div className="flex items-center justify-between">
              <span className="text-faint">Salario Semanal</span>
              <span className="font-num font-bold text-text-strong">{formatMoney(p.wage)}/sem</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Vencimiento</span>
              <span className="font-num text-text-strong">{p.contract_end ?? "2027"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Moral de Plantel</span>
              <span className="font-bold text-accent">{p.morale ?? 75}%</span>
            </div>

            <button
              onClick={handleStartChat}
              disabled={chatLoading}
              className="mt-3 w-full rounded-xl bg-accent py-2.5 text-xs font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110 shadow-md disabled:opacity-50"
            >
              💬 Negociar Contrato
            </button>
          </div>
        </div>
      </div>

      {/* Remote Chat Modal for Contract Negotiations */}
      <RemoteChatModal
        negotiation={neg}
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        onNegotiationUpdate={(updated) => setNeg(updated)}
      />
    </div>
  );
}
