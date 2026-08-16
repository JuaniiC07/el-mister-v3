// Negociaciones con agentes y jugadores (filosofía FM24 / GAFFER).
// Conversaciones remotas interactivas con agentes de personalidades variadas,
// pretensiones salariales dinámicas, opciones de diálogo estructuradas
// (Aceptar, Disputar, Postergar, Retirarse) y soporte tanto para fichajes
// externos como renovaciones internas de contrato.

import crypto from "node:crypto";
import { AppDatabase } from "../db/database.js";
import type { CommandQueue } from "../commands/queue.js";
import { nationName } from "../bridge/nations.js";
import { naturalPositionName } from "../bridge/positions.js";
import { estimateTransferFee, getContractMonthsRemaining } from "../bridge/playerValue.js";

export interface NegTerm {
  fee?: number; // cuota de traspaso pactada (€)
  wage?: number; // salario semanal (€/semana)
  months?: number; // duración en meses (12, 24, 36, 48, 60)
  bonus?: number; // prima de fichaje / renovación (€)
  sell_on?: number; // % plusvalía futura
  release_clause?: number | null; // cláusula de rescisión (€)
  role?: string; // rol: "Clave" | "Titular habitual" | "Rotación" | "Promesa"
}

export interface NegDemands {
  wage_min: number; // salario mínimo aceptable (€/semana)
  wage_max: number; // salario pretendido (€/semana)
  months: number; // duración pretendida en meses
  bonus: number; // prima pretendida (€)
  sell_on: number; // % plusvalía pretendida
  release_clause: number | null; // cláusula exigida/deseada
  role: string; // rol pretendido
}

export interface NegPlayerData {
  age?: number;
  nationality?: number | null;
  nationality_name?: string | null;
  preferred_foot?: string;
  personality_name?: string;
  traits?: string[];
  current_wage?: number;
  contract_end?: string | null;
  position_name?: string;
  team_id?: number | null;
  team_name?: string | null;
}

export interface NegMessage {
  from: "agent" | "you" | "system";
  text: string;
  tone?: "good" | "warn" | "bad" | "muted" | "accent";
  terms?: NegTerm;
  demands?: NegDemands;
  action_type?: string;
  timestamp?: string;
}

export interface Negotiation {
  id: string;
  save_uid: string;
  kind: "signing" | "renewal" | "incoming";
  status: "open" | "accepted" | "cancelled" | "walked";
  player_id: number;
  player_kind: string | null;
  player_name: string;
  player_overall: number;
  player_potential: number;
  player_value: number;
  player_position: number;
  club_name: string;
  agent_name: string;
  agent_personality: string;
  agent_influence: string;
  agent_relationship: string;
  patience: number;
  max_patience: number;
  demands: NegDemands;
  player_data: NegPlayerData;
  rounds: number;
  terms: NegTerm;
  log: NegMessage[];
  closed_reason: string | null;
  command_id: string | null;
  game_date: string | null;
}

interface AgentProfile {
  key: string;
  name: string;
  tone: string;
  openness: number; // 0-1: facilidad de acuerdo
  feeMult: number; // multiplicador de precio
  wageMult: number; // multiplicador de salario
  bonusBias: number; // peso de la prima
  sellOnBias: number;
  patience: number; // rondas de paciencia
  influences: string[];
  relationships: string[];
  intros: string[];
  wordPool: string[];
}

const AGENTS: AgentProfile[] = [
  {
    key: "pragmatic",
    name: "Pragmático",
    tone: "Profesional y razonable",
    openness: 0.8,
    feeMult: 1.05,
    wageMult: 1.0,
    bonusBias: 0.6,
    sellOnBias: 0.2,
    patience: 6,
    influences: ["Representante Nacional", "Agente Registrado", "Asesor de Carrera"],
    relationships: ["Es respetuoso contigo", "Tiene buena disposición profesional", "Mantiene un trato cordial"],
    intros: [
      "Gracias por contactarme para hablar de {player}. Mi representado ve con buenos ojos el proyecto y estamos dispuestos a escuchar.",
      "Hola mánager. Represento a {player}. Buscamos un entorno donde pueda competir y progresar.",
    ],
    wordPool: [
      "Entiendo cómo van estas cosas, no hace falta que me lo cuentes.",
      "Mi representado quiere sentirse valorado, no engañado.",
      "Si acercamos números, esto se cierra rápido y sin rodeos.",
    ],
  },
  {
    key: "shark",
    name: "Tiburón",
    tone: "Agresivo y mercantil",
    openness: 0.45,
    feeMult: 1.3,
    wageMult: 1.25,
    bonusBias: 1.3,
    sellOnBias: 1.4,
    patience: 4,
    influences: ["Agente de Élite Internacional", "Representante de Gran Cartera", "Director de Agencia Top"],
    relationships: ["Es exigente y competitivo", "Trata de maximizar cada cláusula", "Muestra frialdad calculadora"],
    intros: [
      "Tengo varias llamadas en espera sobre {player}, pero te escucho. Si la oferta está a la altura de su caché, podemos avanzar.",
      "Mi cliente es uno de los jugadores más cotizados de su nivel. Para sentarnos a hablar, los números tienen que convencer desde el inicio.",
    ],
    wordPool: [
      "No estoy en el negocio de regalar talento.",
      "Mi cliente vale eso y más; el mercado lo dirá.",
      "Si no pagan bien, hay otros clubes esperando en la puerta.",
    ],
  },
  {
    key: "hardball",
    name: "Duro",
    tone: "Intransigente y directo",
    openness: 0.3,
    feeMult: 1.4,
    wageMult: 1.3,
    bonusBias: 0.9,
    sellOnBias: 1.0,
    patience: 3,
    influences: ["Representante Veterano", "Abogado Deportivo", "Negociador Severo"],
    relationships: ["Es cauto y distante", "Muestra escepticismo", "Sin margen de maniobra"],
    intros: [
      "Seré claro desde el primer minuto: {player} sabe lo que vale y no vamos a regalar ni un céntimo en esta mesa.",
      "Hablemos de números claros. Si no hay acuerdo con nuestras condiciones base, no perderemos el tiempo.",
    ],
    wordPool: [
      "Ya puse mis condiciones sobre la mesa.",
      "No voy a mover ni un cero.",
      "Respeto tu tiempo, dime ya si seguimos o no.",
    ],
  },
  {
    key: "family",
    name: "De la casa / Familiar",
    tone: "Cercano y protector",
    openness: 0.85,
    feeMult: 0.95,
    wageMult: 0.9,
    bonusBias: 0.4,
    sellOnBias: 0.3,
    patience: 7,
    influences: ["Familiar / Asesor de Confianza", "Representante Personal", "Tutor Deportivo"],
    relationships: ["Es muy cercano y respetuoso", "Prioriza el bienestar del jugador", "Confía en tu gestión"],
    intros: [
      "Hola mánager. Para {player} y su familia lo más importante es sentirse en casa, tener minutos y crecer con el equipo.",
      "Agradecemos mucho el interés. Queremos un proyecto serio donde {player} se sienta respaldado y respetado.",
    ],
    wordPool: [
      "Mi jugador sueña con vestir esta camiseta y ser protagonista.",
      "Lo importante es el proyecto y la confianza, los ceros llegan solos.",
      "Hagamos un trato que deje contentos a todos y asegure estabilidad.",
    ],
  },
  {
    key: "mercenary",
    name: "Mercenario",
    tone: "Fijado en primas e incentivos",
    openness: 0.5,
    feeMult: 1.2,
    wageMult: 1.4,
    bonusBias: 2.0,
    sellOnBias: 0.6,
    patience: 5,
    influences: ["Agente Financiero", "Intermediario Independiente", "Comisionista Internacional"],
    relationships: ["Exige altas primas inmediatas", "Busca beneficios a corto plazo", "Transaccional"],
    intros: [
      "El fútbol es una carrera corta y {player} debe asegurar su futuro. Queremos una prima de firma contundente y un sueldo que marque la diferencia.",
      "Podemos llegar a un acuerdo rápido si la prima de fichaje y el salario demuestran la ambición real del club.",
    ],
    wordPool: [
      "El cariño no paga las cuentas.",
      "Mi cliente cotiza al alza, así de simple.",
      "Esa prima debe reflejar la categoría del jugador.",
    ],
  },
];

function rnd(n: number): number {
  return Math.floor(Math.random() * n);
}
function pick<T>(arr: T[]): T {
  return arr[rnd(arr.length)];
}

function profileOf(key: string): AgentProfile {
  return AGENTS.find((a) => a.key === key) ?? AGENTS[0];
}

function formatMoney(v: number | null | undefined): string {
  if (v == null || v === 0) return "€0";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) {
    const m = v / 1_000_000;
    return `€${m.toFixed(m >= 10 ? 0 : 1).replace(".", ",")}M`;
  }
  if (abs >= 1_000) return `€${Math.round(v / 1000)}K`;
  return `€${v}`;
}

function calculateDemands(
  kind: "signing" | "renewal" | "incoming",
  value: number,
  currentWage: number,
  overall: number,
  potential: number,
  age: number,
  profile: AgentProfile,
): NegDemands {
  const baseVal = Math.max(50_000, value);
  let baseWage: number;

  if (kind === "renewal") {
    // En renovación: aumento sobre el sueldo actual según OVR, POT y perfil
    const potBoost = Math.max(0, potential - overall) * 0.05;
    const ovrBoost = overall >= 75 ? 1.4 : overall >= 70 ? 1.25 : 1.15;
    const mult = Math.max(1.15, ovrBoost + potBoost) * profile.wageMult;
    baseWage = Math.max(1000, Math.round((currentWage * mult) / 250) * 250);
  } else {
    // En fichaje nuevo: sueldo proporcional al valor y OVR
    baseWage = Math.max(
      1200,
      Math.round(((baseVal / 380) * profile.wageMult) / 500) * 500,
    );
  }

  const wageMin = Math.round(baseWage * 0.88 / 100) * 100;
  const wageMax = Math.round(baseWage * 1.15 / 100) * 100;

  // Años según edad
  let months = 36; // 3 años por defecto
  if (age <= 21) months = 48; // 4 años para jóvenes
  else if (age >= 32) months = 12; // 1 año para veteranos
  else if (age >= 29) months = 24; // 2 años

  // Prima de fichaje o renovación
  const bonus = Math.round(wageMax * 5 * profile.bonusBias / 1000) * 1000;

  // Cláusula de rescisión
  const releaseClause =
    profile.key === "shark" || profile.key === "hardball"
      ? Math.round((baseVal * 2.2) / 500_000) * 500_000
      : null;

  // Rol pretendido
  let role = "Rotación";
  if (overall >= 75) role = "Clave";
  else if (overall >= 70) role = "Titular habitual";
  else if (age <= 21 && potential >= 78) role = "Promesa";

  return {
    wage_min: wageMin,
    wage_max: wageMax,
    months,
    bonus,
    sell_on: profile.sellOnBias >= 1 && baseVal >= 5_000_000 ? 15 : 0,
    release_clause: releaseClause,
    role,
  };
}

// ── Iniciar Negociación ──────────────────────────────────────────────────────
export function startNegotiationSession(
  db: AppDatabase,
  uid: string,
  params: {
    kind: "signing" | "renewal" | "incoming";
    playerId: number;
    playerKind?: string;
    buyerName?: string;
    buyerTeamId?: number;
    offerFee?: number;
    playerName?: string;
    playerOverall?: number;
    playerPosition?: number;
    playerValue?: number;
    gameDate?: string | null;
  },
): Negotiation {
  const {
    kind,
    playerId,
    playerKind,
    buyerName,
    buyerTeamId,
    offerFee,
    playerName: overrideName,
    playerOverall: overrideOverall,
    playerPosition: overridePos,
    playerValue: overrideValue,
    gameDate,
  } = params;

  // Obtener datos del jugador desde players, team_players o market_players
  let p = db.get<Record<string, unknown>>(
    "SELECT * FROM players WHERE save_uid = ? AND playerid = ?",
    uid,
    playerId,
  );

  let clubName = "Mercado";
  if (p) {
    clubName = String(p.team_name ?? "Plantel");
  } else {
    p = db.get<Record<string, unknown>>(
      "SELECT * FROM team_players WHERE save_uid = ? AND playerid = ?",
      uid,
      playerId,
    );
    if (p) {
      clubName = String(p.team_name ?? "Plantel");
    } else {
      p = db.get<Record<string, unknown>>(
        "SELECT * FROM market_players WHERE save_uid = ? AND playerid = ?",
        uid,
        playerId,
      );
      clubName = String(p?.club ?? "Mercado");
    }
  }

  const playerName = overrideName ?? String(p?.name ?? `Jugador #${playerId}`);
  const overall = overrideOverall ?? Number(p?.overall ?? 75);
  const potential = Number(p?.potential ?? Math.max(overall, 78));
  const value = overrideValue ?? Number(p?.value ?? 5_000_000);
  const position = overridePos ?? Number(p?.position ?? 5);
  const age = Number(p?.age ?? 25);
  const nationality = p?.nationality != null ? Number(p.nationality) : null;
  const currentWage = Number(p?.wage ?? 15_000);
  const contractEnd = p?.contract_end != null ? String(p.contract_end) : null;

  let attrs: Record<string, unknown> = {};
  try {
    attrs = JSON.parse(String(p?.attributes ?? "{}"));
  } catch {}

  const profile = pick(AGENTS);
  const isIncoming = kind === "incoming";
  const effectiveBuyer = buyerName ?? "Club Comprador";
  const agentName = isIncoming
    ? `${firstName()} ${lastName()} (Director Deportivo · ${effectiveBuyer})`
    : `${firstName()} ${lastName()}`;
  const influence = isIncoming ? "Director de Fútbol Profesional" : pick(profile.influences);
  const relationship = isIncoming ? `Representa los intereses de ${effectiveBuyer}` : pick(profile.relationships);
  const id = crypto.randomUUID();

  const demands = calculateDemands(
    kind,
    value,
    currentWage,
    overall,
    potential,
    age,
    profile,
  );

  const playerData: NegPlayerData = {
    age,
    nationality,
    nationality_name: nationName(nationality ?? 0),
    preferred_foot: Number(attrs.preferredfoot ?? 1) === 2 ? "Izquierdo" : "Derecho",
    personality_name: String(p?.personality_name ?? "Profesional"),
    traits: Array.isArray(p?.traits) ? (p.traits as string[]) : [],
    current_wage: currentWage,
    contract_end: contractEnd,
    position_name: naturalPositionName(position),
    team_id: buyerTeamId ?? (p?.team_id != null ? Number(p.team_id) : null),
    team_name: isIncoming ? effectiveBuyer : clubName,
  };

  const monthsLeft = getContractMonthsRemaining(contractEnd, gameDate);
  const baselineTransferFee = estimateTransferFee(value, contractEnd, gameDate);
  const initialFee = offerFee ?? (
    isIncoming
      ? Math.max(50_000, Math.round(((baselineTransferFee > 0 ? baselineTransferFee : value) * 1.10) / 50_000) * 50_000)
      : kind === "signing"
        ? Math.max(50_000, Math.round(((baselineTransferFee > 0 ? baselineTransferFee : value) * profile.feeMult) / 50_000) * 50_000)
        : 0
  );

  const introText = isIncoming
    ? `Hola mánager. Me pongo en contacto como director deportivo en representación de ${effectiveBuyer}. Estamos muy interesados en incorporar a ${playerName} a nuestra plantilla y deseamos acordar los términos del traspaso con vuestro club.`
    : pick(profile.intros).replace("{player}", playerName);

  const demandsIntro = isIncoming
    ? `📄 Oferta formal de ${effectiveBuyer}: ${formatMoney(initialFee)} por el traspaso definitivo de ${playerName}. Estamos dispuestos a escuchar vuestra postura o ajustar las condiciones.`
    : kind === "renewal"
      ? `📄 Para renovar con el club, ${playerName} solicitaría un salario de entre ${formatMoney(demands.wage_min)} y ${formatMoney(demands.wage_max)} semanales, con un contrato de ${Math.round(demands.months / 12)} años (rol pretendido: ${demands.role}).`
      : `📄 En términos salariales, ${playerName} buscaría percibir entre ${formatMoney(demands.wage_min)} y ${formatMoney(demands.wage_max)} semanales, en un contrato de ${Math.round(demands.months / 12)} años${demands.bonus ? ` y una prima de fichaje de ${formatMoney(demands.bonus)}` : ""}.`;

  const msg1: NegMessage = {
    from: "agent",
    text: `${introText} (${isIncoming ? "Esperamos llegar a un entendimiento rápido." : pick(profile.wordPool)})`,
    tone: "accent",
    timestamp: new Date().toISOString(),
  };

  const msg2: NegMessage = {
    from: "agent",
    text: demandsIntro,
    tone: "muted",
    demands,
    timestamp: new Date().toISOString(),
  };

  const initialTerms: NegTerm = {
    fee: initialFee,
    wage: currentWage,
    months: isIncoming ? 48 : demands.months,
    bonus: demands.bonus,
    sell_on: demands.sell_on,
    release_clause: demands.release_clause,
    role: isIncoming ? "Traspaso Definitivo" : demands.role,
  };

  db.run(
    `INSERT INTO negotiations (
       id, save_uid, kind, status, player_id, player_kind, player_name,
       player_overall, player_potential, player_value, player_position,
       club_name, agent_name, agent_personality, agent_influence, agent_relationship,
       demands, player_data, terms, log, rounds, game_date
     ) VALUES (?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    id,
    uid,
    kind,
    playerId,
    playerKind ?? null,
    playerName,
    overall,
    potential,
    value,
    position,
    isIncoming ? effectiveBuyer : clubName,
    agentName,
    profile.key,
    influence,
    relationship,
    JSON.stringify(demands),
    JSON.stringify(playerData),
    JSON.stringify(initialTerms),
    JSON.stringify([msg1, msg2]),
    gameDate ?? null,
  );

  return getNegotiation(db, id)!;
}

// ── Ejecutar Acción de Diálogo / Oferta (FM24 style) ─────────────────────────
export function performNegotiationAction(
  db: AppDatabase,
  uid: string,
  negotiationId: string,
  action: {
    type: "offer" | "contest" | "stall" | "accept" | "walkaway";
    dialogueKey?: string;
    terms?: NegTerm;
  },
  teamid: number,
  budget: number | undefined,
  queue?: CommandQueue,
): Negotiation {
  const neg = getNegotiation(db, negotiationId);
  if (!neg) throw new Error("Negociación no encontrada");
  if (neg.status !== "open") throw new Error("La conversación ya ha finalizado.");

  const profile = profileOf(neg.agent_personality);
  const currentDemands = { ...neg.demands };
  const rounds = neg.rounds + 1;
  const newMessages: NegMessage[] = [];

  let status: Negotiation["status"] = "open";
  let closeReason: string | null = null;
  let updatedTerms: NegTerm = { ...neg.terms };

  if (action.type === "accept") {
    // Mánager acepta las condiciones actuales
    if (neg.kind === "incoming") {
      newMessages.push({
        from: "you",
        text: `Aceptamos formalmente la oferta de traspaso de ${formatMoney(neg.terms.fee ?? neg.player_value)} por ${neg.player_name}. Procedemos a ultimar los detalles con la directiva.`,
        action_type: "accept",
        tone: "good",
        timestamp: new Date().toISOString(),
      });

      newMessages.push({
        from: "agent",
        text: `Excelente noticia. En ${neg.club_name} nos pondremos en contacto inmediato con el jugador para redactar su contrato personal. ¡Un placer hacer negocios!`,
        tone: "good",
        timestamp: new Date().toISOString(),
      });

      status = "accepted";
      closeReason = "Oferta de traspaso aceptada por el mánager.";
    } else {
      newMessages.push({
        from: "you",
        text: "Aceptamos estas condiciones. Cumplen con lo que buscamos y podemos formalizar el contrato de inmediato.",
        action_type: "accept",
        timestamp: new Date().toISOString(),
      });

      newMessages.push({
        from: "agent",
        text: pick([
          `¡Excelente! Trato cerrado. ${neg.player_name} está entusiasmado con el acuerdo y firmará en cuanto presentemos los documentos.`,
          `Perfecto. Me alegro de que hayamos llegado a un entendimiento profesional. Cerramos el acuerdo aquí mismo.`,
          `Trato hecho. Ha sido un placer negociar con el club. Enviaremos la firma hoy mismo.`,
        ]),
        tone: "good",
        timestamp: new Date().toISOString(),
      });

      status = "accepted";
      closeReason = "Acuerdo cerrado con el representante.";
      updatedTerms = { ...neg.terms, wage: currentDemands.wage_max, months: currentDemands.months, bonus: currentDemands.bonus, role: currentDemands.role };
    }
  } else if (action.type === "walkaway") {
    // Mánager se retira
    if (neg.kind === "incoming") {
      newMessages.push({
        from: "you",
        text: `Rechazamos la propuesta por ${neg.player_name}. No tenemos intención de traspasarlo bajo estas condiciones.`,
        action_type: "walkaway",
        tone: "bad",
        timestamp: new Date().toISOString(),
      });

      newMessages.push({
        from: "agent",
        text: `Lamentamos no haber llegado a un acuerdo. Retiramos nuestra propuesta formal y exploraremos otras alternativas en el mercado.`,
        tone: "bad",
        timestamp: new Date().toISOString(),
      });

      status = "walked";
      closeReason = "Oferta de traspaso rechazada por el club vendedor.";
    } else {
      newMessages.push({
        from: "you",
        text: "Con estas exigencias no podemos continuar. Damos por finalizada la conversación.",
        action_type: "walkaway",
        tone: "bad",
        timestamp: new Date().toISOString(),
      });

      newMessages.push({
        from: "agent",
        text: pick([
          "Una lástima no llegar a un punto común. Evaluaremos el interés de otros equipos.",
          "Respeto vuestra decisión económica. Mantendremos a mi cliente en el mercado.",
          "Damos por cerradas las conversaciones por nuestra parte.",
        ]),
        tone: "bad",
        timestamp: new Date().toISOString(),
      });

      status = "walked";
      closeReason = "Negociación descartada por el mánager.";
    }
  } else if (action.type === "stall") {
    // Mánager pide tiempo para pensar / consultar
    newMessages.push({
      from: "you",
      text: neg.kind === "incoming"
        ? "Gracias por el planteamiento. Debo consultar con el cuerpo técnico y la junta directiva antes de tomar una decisión definitiva."
        : "Gracias por la información. Tengo que analizar el margen salarial con la directiva antes de comprometerme formalmente.",
      action_type: "stall",
      tone: "muted",
      timestamp: new Date().toISOString(),
    });

    if (rounds >= profile.patience) {
      newMessages.push({
        from: "agent",
        text: neg.kind === "incoming"
          ? `Llevamos demasiado tiempo esperando una definición para ${neg.player_name}. No podemos congelar nuestra planificación y nos retiramos.`
          : "Llevamos demasiado tiempo esperando una respuesta definitiva y no podemos congelar el futuro de mi representado. Lo dejamos aquí.",
        tone: "bad",
        timestamp: new Date().toISOString(),
      });
      status = "walked";
      closeReason = "Conversaciones rotas por falta de definición.";
    } else {
      newMessages.push({
        from: "agent",
        text: neg.kind === "incoming"
          ? `De acuerdo, consúltalo con la junta. Pero el mercado avanza rápido y no podremos mantener la propuesta abierta indefinidamente.`
          : pick([
            "De acuerdo, consúltalo con tranquilidad. Pero no te demores demasiado, el mercado se mueve rápido.",
            "Entendido. Mantendré la propuesta abierta unos días antes de atender a otros clubes interesados.",
            "Comprendo la cautela económica. Esperaré tu llamada.",
          ]),
        tone: "accent",
        timestamp: new Date().toISOString(),
      });
    }
  } else if (action.type === "contest") {
    // Mánager disputa términos con diálogo específico (FM style)
    const key = action.dialogueKey ?? "wage_too_high";

    if (neg.kind === "incoming") {
      if (key === "wage_too_high") {
        newMessages.push({
          from: "you",
          text: `La oferta económica presentada por ${neg.player_name} está por debajo de nuestra tasación deportiva. Deberán mejorar la cuota fija.`,
          action_type: "contest",
          timestamp: new Date().toISOString(),
        });

        const newFee = Math.round((neg.terms.fee || neg.player_value) * 1.15 / 50000) * 50000;
        updatedTerms.fee = newFee;

        newMessages.push({
          from: "agent",
          text: `Estamos dispuestos a realizar un esfuerzo adicional y subir la oferta fija a ${formatMoney(newFee)} para desbloquear el traspaso.`,
          tone: "good",
          terms: updatedTerms,
          timestamp: new Date().toISOString(),
        });
      } else if (key === "longer_contract") {
        newMessages.push({
          from: "you",
          text: `Podríamos valorar la venta si incluimos una cláusula del 15% sobre la plusvalía de una futura venta del jugador.`,
          action_type: "contest",
          timestamp: new Date().toISOString(),
        });

        updatedTerms.sell_on = 15;

        newMessages.push({
          from: "agent",
          text: `Aceptamos incluir el 15% de plusvalía en una futura venta para facilitar el acuerdo.`,
          tone: "good",
          terms: updatedTerms,
          timestamp: new Date().toISOString(),
        });
      } else {
        newMessages.push({
          from: "you",
          text: `Es un futbolista fundamental en nuestro esquema y el vestuario. Solo saldrá si realizan un esfuerzo económico significativo.`,
          action_type: "contest",
          timestamp: new Date().toISOString(),
        });

        const newFee = Math.round((neg.terms.fee || neg.player_value) * 1.25 / 50000) * 50000;
        updatedTerms.fee = newFee;

        newMessages.push({
          from: "agent",
          text: `Comprendemos su importancia en el club. Incrementamos la propuesta a ${formatMoney(newFee)}. Es nuestra máxima valoración.`,
          tone: "warn",
          terms: updatedTerms,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (key === "wage_too_high") {
      newMessages.push({
        from: "you",
        text: `Las pretensiones salariales de ${neg.player_name} están por encima de la escala de nuestro vestuario. ¿Habría posibilidad de reducirlas a una cifra más accesible?`,
        action_type: "contest",
        timestamp: new Date().toISOString(),
      });

      if (profile.openness >= 0.6) {
        // Agente flexibiliza 10-15%
        currentDemands.wage_min = Math.round(currentDemands.wage_min * 0.88 / 100) * 100;
        currentDemands.wage_max = Math.round(currentDemands.wage_max * 0.9 / 100) * 100;
        newMessages.push({
          from: "agent",
          text: `Entiendo las limitaciones del club. Si garantizamos un rol importante en el campo, podríamos adaptarnos a un rango de ${formatMoney(currentDemands.wage_min)} - ${formatMoney(currentDemands.wage_max)} semanales.`,
          tone: "good",
          demands: currentDemands,
          timestamp: new Date().toISOString(),
        });
      } else {
        newMessages.push({
          from: "agent",
          text: `No hay mucho margen en el salario base. Mi cliente tiene un estatus y no vamos a devaluar su rendimiento, aunque podríamos estudiar incluir incentivos por objetivos o primas diferidas.`,
          tone: "warn",
          demands: currentDemands,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (key === "longer_contract") {
      newMessages.push({
        from: "you",
        text: "Valoramos mucho a tu representado y podemos ofrecer un contrato de mayor duración (4 o 5 años) a cambio de moderar el sueldo base.",
        action_type: "contest",
        timestamp: new Date().toISOString(),
      });

      currentDemands.months = Math.min(60, currentDemands.months + 12);
      currentDemands.wage_max = Math.round(currentDemands.wage_max * 0.92 / 100) * 100;
      currentDemands.wage_min = Math.round(currentDemands.wage_min * 0.92 / 100) * 100;

      newMessages.push({
        from: "agent",
        text: `La estabilidad deportiva es atractiva. Aceptamos extender a ${Math.round(currentDemands.months / 12)} años con un sueldo ajustado a ${formatMoney(currentDemands.wage_max)}/sem.`,
        tone: "good",
        demands: currentDemands,
        timestamp: new Date().toISOString(),
      });
    } else if (key === "bonus_reduced") {
      newMessages.push({
        from: "you",
        text: "No podemos asumir una prima de firma tan elevada en este ejercicio. Preferimos volcar ese esfuerzo en un salario competitivo.",
        action_type: "contest",
        timestamp: new Date().toISOString(),
      });

      currentDemands.bonus = Math.round(currentDemands.bonus * 0.5 / 1000) * 1000;
      newMessages.push({
        from: "agent",
        text: `Podemos rebajar la prima a ${formatMoney(currentDemands.bonus)}, siempre que el salario semanal se mantenga intacto en ${formatMoney(currentDemands.wage_max)}.`,
        tone: "accent",
        demands: currentDemands,
        timestamp: new Date().toISOString(),
      });
    }
  } else if (action.type === "offer") {
    // Mánager hace una propuesta con números específicos
    const t = action.terms ?? {};
    const offeredWage = Number(t.wage ?? currentDemands.wage_min);
    const offeredMonths = Number(t.months ?? currentDemands.months);
    const offeredBonus = Number(t.bonus ?? 0);
    const offeredFee = Number(t.fee ?? neg.terms.fee ?? 0);
    const offeredRole = String(t.role ?? currentDemands.role);

    updatedTerms = {
      fee: offeredFee,
      wage: offeredWage,
      months: offeredMonths,
      bonus: offeredBonus,
      role: offeredRole,
      sell_on: t.sell_on ?? 0,
      release_clause: t.release_clause ?? null,
    };

    if (neg.kind === "incoming") {
      newMessages.push({
        from: "you",
        text: `Contraoferta formal: Exigimos ${formatMoney(offeredFee)} por el traspaso definitivo de ${neg.player_name}.`,
        terms: updatedTerms,
        action_type: "offer",
        timestamp: new Date().toISOString(),
      });

      const maxBuyerCanPay = Math.round(neg.player_value * (1.15 + profile.openness * 0.35) / 50000) * 50000;
      if (offeredFee <= maxBuyerCanPay) {
        newMessages.push({
          from: "agent",
          text: `Trato hecho. En ${neg.club_name} aceptamos vuestra contrapropuesta de ${formatMoney(offeredFee)}. Procedemos a formalizar la documentación del traspaso.`,
          tone: "good",
          timestamp: new Date().toISOString(),
        });
        status = "accepted";
        closeReason = "Traspaso formal acordado con el club comprador.";
      } else if (rounds >= profile.patience) {
        newMessages.push({
          from: "agent",
          text: `La cifra de ${formatMoney(offeredFee)} sobrepasa totalmente nuestro presupuesto para ${neg.player_name}. Damos por concluidas las conversaciones.`,
          tone: "bad",
          timestamp: new Date().toISOString(),
        });
        status = "walked";
        closeReason = "El club comprador descartó la operación por elevado precio.";
      } else {
        const counterProposal = Math.round((offeredFee + maxBuyerCanPay) / 2 / 50000) * 50000;
        updatedTerms.fee = counterProposal;
        newMessages.push({
          from: "agent",
          text: `Entendemos vuestra tasación, pero no podemos llegar a ${formatMoney(offeredFee)}. Nuestra contraoferta final es de ${formatMoney(counterProposal)}. ¿Hay trato?`,
          tone: "warn",
          terms: updatedTerms,
          timestamp: new Date().toISOString(),
        });
      }
    } else {
      newMessages.push({
        from: "you",
        text: `Propuesta formal: ${formatMoney(offeredWage)}/sem · ${Math.round(offeredMonths / 12)} años · Rol: ${offeredRole}${offeredBonus ? ` · Prima: ${formatMoney(offeredBonus)}` : ""}${offeredFee ? ` · Traspaso: ${formatMoney(offeredFee)}` : ""}.`,
        terms: updatedTerms,
        action_type: "offer",
        timestamp: new Date().toISOString(),
      });

      // Evaluar satisfacción del agente
      const wageRatio = offeredWage / Math.max(1, currentDemands.wage_min);
      const monthsRatio = offeredMonths >= currentDemands.months ? 1 : offeredMonths / currentDemands.months;
      const bonusRatio = currentDemands.bonus > 0 ? offeredBonus / currentDemands.bonus : 1;
      const score = wageRatio * 0.55 + monthsRatio * 0.25 + bonusRatio * 0.2;

      if (score >= 0.95) {
        // Oferta aceptada de inmediato
        newMessages.push({
          from: "agent",
          text: pick([
            `Trato hecho. ${neg.player_name} y yo estamos muy satisfechos con estos números. Firma cuando esté listo.`,
            `Cumple con todas nuestras expectativas. Cerramos el acuerdo con estos términos.`,
          ]),
          tone: "good",
          timestamp: new Date().toISOString(),
        });
        status = "accepted";
        closeReason = "Acuerdo formal alcanzado.";
      } else if (rounds >= profile.patience) {
        newMessages.push({
          from: "agent",
          text: `Esta oferta sigue lejos de lo razonable y no tenemos más tiempo para vueltas. Rompemos las negociaciones.`,
          tone: "bad",
          timestamp: new Date().toISOString(),
        });
        status = "walked";
        closeReason = "El representante rechazó la oferta final y rompió el trato.";
      } else {
        // Contraoferta del agente
        const counterWage = Math.max(currentDemands.wage_min, Math.round((offeredWage + currentDemands.wage_max) / 2 / 100) * 100);
        newMessages.push({
          from: "agent",
          text: `Estamos cerca, pero aún necesitamos un pequeño esfuerzo. Con ${formatMoney(counterWage)}/sem y ${Math.round(offeredMonths / 12)} años cerramos el trato ahora mismo.`,
          tone: "warn",
          terms: { ...updatedTerms, wage: counterWage },
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  const updatedLog = [...neg.log, ...newMessages];

  db.run(
    `UPDATE negotiations
     SET terms = ?, demands = ?, log = ?, rounds = ?, status = ?, closed_reason = ?, updated_at = ?
     WHERE id = ?`,
    JSON.stringify(updatedTerms),
    JSON.stringify(currentDemands),
    JSON.stringify(updatedLog),
    rounds,
    status,
    closeReason,
    new Date().toISOString(),
    negotiationId,
  );

  // Si la negociación de oferta entrante concluyó, actualizar inmediatamente el evento en Inbox
  if (neg.kind === "incoming") {
    if (status === "walked") {
      db.run(
        `UPDATE events
         SET status = 'resolved',
             decided = ?,
             resolved_at = ?
         WHERE save_uid = ? AND kind = 'offer' AND (context LIKE ? OR context LIKE ?)`,
        JSON.stringify({ option_id: "rejected", label: "Oferta de traspaso rechazada" }),
        new Date().toISOString(),
        uid,
        `%"playerid":${neg.player_id}%`,
        `%"playerid":"${neg.player_id}"%`,
      );
    } else if (status === "accepted") {
      db.run(
        `UPDATE events
         SET status = 'resolved',
             decided = ?,
             resolved_at = ?
         WHERE save_uid = ? AND kind = 'offer' AND (context LIKE ? OR context LIKE ?)`,
        JSON.stringify({ option_id: "negotiated", label: `Acuerdo cerrado por ${formatMoney(updatedTerms.fee ?? neg.terms.fee ?? 0)}` }),
        new Date().toISOString(),
        uid,
        `%"playerid":${neg.player_id}%`,
        `%"playerid":"${neg.player_id}"%`,
      );
    }
  }

  const updated = getNegotiation(db, negotiationId)!;

  if (status === "accepted") {
    closeNegotiationCommand(db, queue, uid, negotiationId, updated, teamid, budget);
  }

  return getNegotiation(db, negotiationId)!;
}

// ── Encolar Comando al Cerrar Acuerdo ─────────────────────────────────────────
function closeNegotiationCommand(
  db: AppDatabase,
  queue: CommandQueue | undefined,
  uid: string,
  negotiationId: string,
  neg: Negotiation,
  teamid: number,
  budget: number | undefined,
): { commandId: string } | null {
  const isSigning = neg.kind === "signing";
  const fee = Number(neg.terms.fee ?? 0);

  if (isSigning && budget != null && fee > budget) {
    db.run(
      "UPDATE negotiations SET status = 'open', closed_reason = ? WHERE id = ?",
      "El presupuesto de traspasos del club no cubre la cuota acordada.",
      negotiationId,
    );
    throw new Error("Presupuesto de traspasos insuficiente para pagar la cuota.");
  }

  if (!queue) return null;

  let cmd;
  if (neg.kind === "renewal") {
    // Renovación interna de contrato
    cmd = queue.enqueue("renew_contract", {
      playerid: neg.player_id,
      wage: neg.terms.wage ?? 1500,
      contract_months: neg.terms.months ?? 36,
      role: neg.terms.role ?? "Titular habitual",
    });

    // Actualizar también inmediatamente la base de datos de jugadores del club
    db.run(
      `UPDATE players
       SET wage = ?,
           contract_end = date('now', '+' || ? || ' month')
       WHERE save_uid = ? AND playerid = ?`,
      neg.terms.wage ?? 1500,
      neg.terms.months ?? 36,
      uid,
      neg.player_id,
    );
  } else if (neg.kind === "incoming") {
    // Venta de jugador del club a otro equipo
    cmd = queue.enqueue("transfer_player", {
      playerid: neg.player_id,
      to_teamid: neg.player_data.team_id ?? 0,
      transfersum: fee,
      wage: neg.terms.wage ?? 1500,
      contract_months: neg.terms.months ?? 48,
    });

    // Marcar como resuelto el evento de oferta en el Inbox
    db.run(
      "UPDATE events SET status = 'resolved', decided = ?, resolved_at = ? WHERE save_uid = ? AND kind = 'offer' AND context LIKE ?",
      JSON.stringify({ option_id: "negotiated", label: `Acuerdo cerrado por ${formatMoney(fee)}` }),
      new Date().toISOString(),
      uid,
      `%"playerid":${neg.player_id}%`,
    );
  } else {
    // Fichaje externo
    cmd = queue.enqueue("transfer_player", {
      playerid: neg.player_id,
      to_teamid: teamid,
      transfersum: fee,
      wage: neg.terms.wage ?? 1500,
      contract_months: neg.terms.months ?? 36,
    });
  }

  db.run(
    "UPDATE negotiations SET status = 'accepted', command_id = ?, updated_at = ? WHERE id = ?",
    cmd.id,
    new Date().toISOString(),
    negotiationId,
  );

  return { commandId: cmd.id };
}

export function listNegotiations(db: AppDatabase, uid: string, openOnly = false): Negotiation[] {
  const rows = db.all<Record<string, unknown>>(
    openOnly
      ? "SELECT * FROM negotiations WHERE save_uid = ? AND status = 'open' ORDER BY updated_at DESC"
      : "SELECT * FROM negotiations WHERE save_uid = ? ORDER BY updated_at DESC LIMIT 50",
    uid,
  );
  return rows.map(negFromRow);
}

export function getNegotiation(db: AppDatabase, negotiationId: string): Negotiation | null {
  const r = db.get<Record<string, unknown>>(
    "SELECT * FROM negotiations WHERE id = ?",
    negotiationId,
  );
  return r ? negFromRow(r) : null;
}

export function cancelNegotiation(db: AppDatabase, uid: string, negotiationId: string): Negotiation {
  const neg = getNegotiation(db, negotiationId);
  if (!neg) throw new Error("Negociación no encontrada");
  db.run(
    "UPDATE negotiations SET status = 'cancelled', closed_reason = 'Cancelada por el club.', updated_at = ? WHERE id = ?",
    new Date().toISOString(),
    negotiationId,
  );

  if (neg.kind === "incoming") {
    db.run(
      `UPDATE events
       SET status = 'resolved',
           decided = ?,
           resolved_at = ?
       WHERE save_uid = ? AND kind = 'offer' AND (context LIKE ? OR context LIKE ?)`,
      JSON.stringify({ option_id: "cancelled", label: "Negociación cancelada / rechazada" }),
      new Date().toISOString(),
      uid,
      `%"playerid":${neg.player_id}%`,
      `%"playerid":"${neg.player_id}"%`,
    );
  }

  return getNegotiation(db, negotiationId)!;
}

export function acceptNegotiation(
  db: AppDatabase,
  queue: CommandQueue,
  uid: string,
  negotiationId: string,
  teamid: number,
  budget: number | undefined,
): { negotiation: Negotiation; command: unknown } {
  return {
    negotiation: performNegotiationAction(
      db,
      uid,
      negotiationId,
      { type: "accept" },
      teamid,
      budget,
      queue,
    ),
    command: { id: negotiationId },
  };
}

function negFromRow(r: Record<string, unknown>): Negotiation {
  let terms: NegTerm = {};
  let demands: NegDemands = {
    wage_min: 1000,
    wage_max: 2000,
    months: 36,
    bonus: 5000,
    sell_on: 0,
    release_clause: null,
    role: "Rotación",
  };
  let playerData: NegPlayerData = {};
  let log: NegMessage[] = [];

  try { terms = JSON.parse(String(r.terms ?? "{}")); } catch {}
  try { demands = JSON.parse(String(r.demands ?? "{}")); } catch {}
  try { playerData = JSON.parse(String(r.player_data ?? "{}")); } catch {}
  try { log = JSON.parse(String(r.log ?? "[]")); } catch {}

  const profile = profileOf(String(r.agent_personality ?? "pragmatic"));

  return {
    id: String(r.id),
    save_uid: String(r.save_uid),
    kind: (String(r.kind ?? "signing")) as Negotiation["kind"],
    status: (String(r.status ?? "open")) as Negotiation["status"],
    player_id: Number(r.player_id ?? 0),
    player_kind: r.player_kind != null ? String(r.player_kind) : null,
    player_name: String(r.player_name ?? ""),
    player_overall: Number(r.player_overall ?? 0),
    player_potential: Number(r.player_potential ?? 0),
    player_value: Number(r.player_value ?? 0),
    player_position: Number(r.player_position ?? 0),
    club_name: String(r.club_name ?? ""),
    agent_name: String(r.agent_name ?? "Representante"),
    agent_personality: String(r.agent_personality ?? "pragmatic"),
    agent_influence: String(r.agent_influence ?? profile.influences[0]),
    agent_relationship: String(r.agent_relationship ?? profile.relationships[0]),
    patience: Math.max(0, profile.patience - Number(r.rounds ?? 0)),
    max_patience: profile.patience,
    demands,
    player_data: playerData,
    rounds: Number(r.rounds ?? 0),
    terms,
    log,
    closed_reason: r.closed_reason != null ? String(r.closed_reason) : null,
    command_id: r.command_id != null ? String(r.command_id) : null,
    game_date: r.game_date != null ? String(r.game_date) : null,
  };
}

function firstName(): string {
  return pick([
    "Christopher", "Enzo", "Jorge", "Mino", "Alessandro", "Federico", "Giacomo",
    "Marco", "Sandro", "Mateo", "Damiano", "Lucas", "Valerio", "Gianluca", "Diego",
  ]);
}

function lastName(): string {
  return pick([
    "Wilkinson", "Raiola", "Mendes", "Pastorello", "Lucci", "Riso", "Giuffrida",
    "Branchini", "Canovi", "Tinti", "Bozzo", "Castagna", "Pagani", "Martini",
  ]);
}

export const AGENT_PROFILES = AGENTS;