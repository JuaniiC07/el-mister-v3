export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`);
  return (await res.json()) as T;
}

/** FRESH SYNC: re-ingesta el dump del save activo tal como está en FC26. */
export function freshSync(): Promise<SyncRes> {
  return api<SyncRes>("/sync", { method: "POST" });
}

export interface SyncRes {
  ok: boolean;
  saveUid: string;
  players: number;
  fixtures: number;
  stats: number;
  standings: number;
  timestamp: string;
}

export interface SimDayStep {
  date: string;
  eventsGenerated: number;
  interrupted: boolean;
  interruptReason?: "offer" | "board" | "scout" | "dressing" | "youth" | "match" | "target_date";
  interruptTitle?: string;
  interruptDescription?: string;
  targetRoute?: string;
}

export interface SimRes {
  saveUid: string;
  from: string | null;
  to: string | null;
  days: number;
  events: number;
  nextMatch: string | null;
  reachedMatch: boolean;
  academyLevels: number;
  scoutReports: number;
  interrupted: boolean;
  interruptReason?: "offer" | "board" | "scout" | "dressing" | "youth" | "match" | "target_date" | "completed";
  interruptTitle?: string;
  interruptDescription?: string;
  targetRoute?: string;
  interruptedEventId?: string;
  dailyLog?: SimDayStep[];
}

/** Simulación día a día: adelanta el calendario del save e interrumpe si hay eventos o partido. */
export function simulateDays(body: {
  days?: number;
  to_next_match?: boolean;
  to_date?: string;
  stop_at_events?: boolean;
  stop_at_match?: boolean;
}): Promise<SimRes> {
  return api<SimRes>("/simulate", { method: "POST", body: JSON.stringify(body) });
}

export interface YouthAttributes {
  pac: number; // Ritmo
  sho: number; // Tiro
  pas: number; // Pase
  dri: number; // Regate
  def: number; // Defensa
  phy: number; // Físico
}

export interface AcademyProspect {
  id: string;
  firstname: string;
  lastname: string;
  name: string;
  age: number;
  position: number;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  gender: number;
  status: "academy" | "promoted" | "released";
  category: "U15" | "U16" | "U18" | "U19" | "U21";
  personality: string;
  personality_name: string;
  personality_desc: string;
  morale: number;
  development: number;
  attributes: YouthAttributes;
  archetype: string;
  squad_number: number;
  form: number;
  fitness: number;
  sharpness: number;
  value: number;
  contract_exp: number;
  height: number;
  weight: number;
  preferred_foot: number;
  weak_foot: number;
  skill_moves: number;
  skin_type: number;
  hair_color: number;
  hair_type: number;
  eye_color: number;
  fc_attributes?: Record<string, number>;
  target_position?: number | null;
  target_position_name?: string | null;
  pos_training_progress?: number;
  promoted_at: string | null;
  command_id: string | null;
}

export interface AcademyCoach {
  id: string;
  save_uid: string;
  category: "U15" | "U16" | "U18" | "U19" | "U21";
  name: string;
  role: string;
  tactical_dev: number;
  motivation: number;
  specialty: string;
  salary: number;
  avatar: string;
  reports: AcademyStaffReport[];
  created_at: string;
}

export interface AcademyStaffReport {
  id: string;
  date: string;
  author: string;
  category: "U15" | "U16" | "U18" | "U19" | "U21";
  title: string;
  summary: string;
  recommendations: Array<{
    player_id: string;
    player_name: string;
    type: "pos_change" | "promotion" | "intensive_training" | "warning";
    text: string;
    suggested_pos?: number;
    suggested_pos_name?: string;
  }>;
}

export interface AcademyChatMessage {
  id: number;
  save_uid: string;
  player_id: string;
  sender: "coach" | "player";
  text: string;
  effect?: {
    moraleDelta?: number;
    text?: string;
  };
  created_at: string;
}

export interface YouthCandidate {
  id: string;
  firstname: string;
  lastname: string;
  name: string;
  age: number;
  position: number;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  personality: string;
  personality_name: string;
  personality_desc: string;
  attributes: YouthAttributes;
  archetype: string;
  value: number;
  form: number;
  fitness: number;
  sharpness: number;
  squad_number: number;
  height: number;
  weight: number;
  preferred_foot: number;
  weak_foot: number;
  skill_moves: number;
  skin_type: number;
  hair_color: number;
  hair_type: number;
  eye_color: number;
  fc_attributes?: Record<string, number>;
}

export interface YouthRegion {
  id: string;
  name: string;
  flag: string;
  desc: string;
  nats: Array<{ id: number; name: string; code: string }>;
}

export interface YouthScoutMission {
  id: string;
  save_uid: string;
  scout_name: string;
  region: string;
  region_name: string;
  profile_type: string;
  duration_days: number;
  days_left: number;
  cost: number;
  status: "active" | "done" | "cancelled";
  report_data: YouthCandidate[];
  created_at: string;
  completed_at: string | null;
}

export interface AcademyJournalEntry {
  id: number;
  save_uid: string;
  player_id: string;
  action: string;
  category: string | null;
  result: Record<string, unknown>;
  game_date: string | null;
  created_at: string;
}

export type AcademyInteraction = "train" | "praise" | "motivate" | "discipline" | "rest";

export interface AcademyRes {
  players: AcademyProspect[];
  saveUid: string | null;
}

/** Academia propia: prospectos generados por la app (no por FC26). */
export function listAcademy(): Promise<AcademyRes> {
  return api<AcademyRes>("/academy");
}

export function generateAcademy(count?: number): Promise<AcademyRes> {
  return api<AcademyRes>("/academy/generate", {
    method: "POST",
    body: JSON.stringify({ count }),
  });
}

export function promoteAcademy(id: string): Promise<{ player: AcademyProspect; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/promote`, { method: "POST" });
}

export function releaseAcademy(id: string): Promise<{ ok: boolean; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/release`, { method: "POST" });
}

/** Mueve un juvenil entre categorías (regla dura de edad). */
export function moveAcademy(
  id: string,
  category: AcademyProspect["category"],
): Promise<{ player: AcademyProspect; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/move`, {
    method: "POST",
    body: JSON.stringify({ category }),
  });
}

/** Interacción del entrenador: train | praise | motivate | discipline | rest. */
export function interactAcademy(
  id: string,
  action: AcademyInteraction,
): Promise<{ player: AcademyProspect; journal: AcademyJournalEntry; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/interact`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

/** Diario de interacciones de un juvenil. */
export function journalAcademy(id: string): Promise<{ entries: AcademyJournalEntry[]; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/journal`);
}

/** Inicia plan de reentrenamiento de posición */
export function startPositionTrainingApi(
  id: string,
  targetPosition: number,
): Promise<{ player: AcademyProspect; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/position-training`, {
    method: "POST",
    body: JSON.stringify({ targetPosition }),
  });
}

/** Cancela plan de reentrenamiento de posición */
export function cancelPositionTrainingApi(
  id: string,
): Promise<{ player: AcademyProspect; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/cancel-position-training`, {
    method: "POST",
  });
}

/** Lista el cuerpo técnico de cantera (Staff Sub-21, Sub-18, Sub-16) */
export function getAcademyCoachesApi(): Promise<{ coaches: AcademyCoach[]; saveUid: string | null }> {
  return api("/academy/coaches");
}

/** Contrata o edita un entrenador de división de cantera */
export function hireAcademyCoachApi(
  id: string,
  data: Partial<AcademyCoach>,
): Promise<{ coach: AcademyCoach; saveUid: string | null }> {
  return api(`/academy/coaches/${encodeURIComponent(id)}/hire`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

/** Historial de mensajes de chat con el canterano */
export function getAcademyChatApi(
  id: string,
): Promise<{ messages: AcademyChatMessage[]; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/chat`);
}

/** Enviar mensaje de chat o acción rápida al canterano */
export function sendAcademyChatApi(
  id: string,
  text: string,
  promptKey?: string,
): Promise<{ player: AcademyProspect; message: AcademyChatMessage; reply: AcademyChatMessage; saveUid: string | null }> {
  return api(`/academy/${encodeURIComponent(id)}/chat`, {
    method: "POST",
    body: JSON.stringify({ text, promptKey }),
  });
}

/** Misiones de ojeo de cantera */
export function getYouthMissions(): Promise<{ missions: YouthScoutMission[]; regions: YouthRegion[]; saveUid: string | null }> {
  return api("/academy/missions");
}

export function startYouthMissionApi(payload: {
  scoutName?: string;
  region: string;
  profileType?: string;
  durationDays?: number;
}): Promise<{ mission: YouthScoutMission; saveUid: string | null }> {
  return api("/academy/missions/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function cancelYouthMissionApi(missionId: string): Promise<{ ok: boolean; saveUid: string | null }> {
  return api(`/academy/missions/${encodeURIComponent(missionId)}/cancel`, { method: "POST" });
}

export function signYouthCandidateApi(
  missionId: string,
  candidateId: string,
): Promise<{ player: AcademyProspect; saveUid: string | null }> {
  return api(`/academy/missions/${encodeURIComponent(missionId)}/sign`, {
    method: "POST",
    body: JSON.stringify({ candidateId }),
  });
}

export function dismissYouthCandidateApi(
  missionId: string,
  candidateId: string,
): Promise<{ ok: boolean; saveUid: string | null }> {
  return api(`/academy/missions/${encodeURIComponent(missionId)}/dismiss`, {
    method: "POST",
    body: JSON.stringify({ candidateId }),
  });
}

export interface SaveMeta {
  saveUid: string;
  club_name: string | null;
  league: string | null;
  season: number | null;
  game_date: string | null;
  last_ingested: string | null;
}

export interface SquadPlayer {
  playerid: number;
  name: string;
  age: number;
  position: number;
  position_name: string;
  secondary_positions?: string[];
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
  loaned_out: number;
  is_loaned_in?: number;
  loan_team_id?: number | null;
  loan_team_name?: string | null;
  transfer_listed: number;
  loan_listed: number;
  team_id: number | null;
  team_name: string;
  app: number;
  goals: number;
  assists: number;
  avg: number | null;
  motm: number;
}

export interface Fixture {
  comp: string;
  home_team_id: number;
  away_team_id: number;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  date: string;
  time: string;
  completed: number;
}

export interface MarketPlayer {
  playerid: number;
  kind: "wonderkid" | "free_agent";
  name: string;
  age: number;
  position: number | null;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  type: string;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  nationality_region: string | null;
  contract_end: number | null;
  club_name: string;
  gender?: number | null;
}

export interface MarketRes {
  wonderkids: MarketPlayer[];
  freeAgents: MarketPlayer[];
  saveUid: string | null;
}

export interface TransferItem {
  playerid: number;
  name: string;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  overall: number | null;
  position: number | null;
  position_name: string | null;
  seller_team_id: number | null;
  seller_team: string;
  buyer_team_id: number | null;
  buyer_team: string;
  amount: number | null;
  is_free: number;
}

export interface TransfersRes {
  transfers: TransferItem[];
  saveUid: string | null;
}

export interface ClubFull {
  teamid?: number;
  name?: string;
  league?: string | null;
  transfer_budget?: number;
  wage_budget?: number;
  reputation?: number;
}

export interface NetworkScout {
  id: string;
  fullname: string;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  region_name: string;
  experience: number;
  knowledge: number;
  status: "idle" | "scouting";
  active_mission: ScoutMission | null;
}

export interface ScoutMission {
  id: string;
  scoutid: string;
  zone: ScoutZone | null;
  days_total: number;
  days_left: number;
  cost: number;
  status: "active" | "done";
}

export type ScoutZone = "Europe" | "South America" | "North/Central America" | "Africa" | "Asia" | "Oceania";

export interface ScoutCandidate {
  fullname: string;
  nationality: number;
  nationality_name: string;
  nationality_code: string | null;
  experience: number;
  knowledge: number;
  network_cost: number;
}

export interface ScoutingRes {
  scouts: NetworkScout[];
  candidates: ScoutCandidate[];
  saveUid: string | null;
}

export function listScouting(): Promise<ScoutingRes> {
  return api<ScoutingRes>("/scouting/network");
}

export function hireScout(fullname: string): Promise<{ scout: NetworkScout; saveUid: string | null }> {
  return api("/scouting/hire", {
    method: "POST",
    body: JSON.stringify({ fullname }),
  });
}

export function startMission(
  scoutid: string,
  zone: ScoutZone,
  days: number,
): Promise<{ mission: ScoutMission; saveUid: string | null }> {
  return api("/scouting/mission", {
    method: "POST",
    body: JSON.stringify({ scoutid, zone, days }),
  });
}

export function cancelMission(scoutid: string): Promise<{ ok: boolean; saveUid: string | null }> {
  return api("/scouting/mission/cancel", {
    method: "POST",
    body: JSON.stringify({ scoutid }),
  });
}

/** Mercado con intel del ojeo: OVR/POT/valor ocultos por defecto (knowledge 0). */
export interface ScoutedMarketPlayer {
  playerid: number;
  kind: "wonderkid" | "free_agent";
  name: string;
  age: number;
  position: number;
  overall: number | null;
  overall_range: [number | null, number | null] | null;
  potential: number | null;
  potential_range: [number | null, number | null] | null;
  growth: number | null;
  nationality: number;
  contract_end: number | null;
  club_name: string;
  gender: number;
  knowledge: number; // 0 oculto · 1 rango · 2 completo
  value_est: number | null;
  value_exact: number | null;
  transfer_fee?: number | null;
  is_expiring_soon?: boolean;
}

export interface ScoutedMarketRes {
  players: ScoutedMarketPlayer[];
  saveUid: string | null;
}

export function listScoutedMarket(): Promise<ScoutedMarketRes> {
  return api<ScoutedMarketRes>("/scouting/market");
}

/** Jugador del browse global (plantillas completas de todos los equipos). */
export interface WorldMarketPlayer {
  playerid: number;
  name: string;
  teamid: number;
  team_name: string;
  age: number | null;
  position: number | null;
  position_name: string | null;
  overall: number | null;
  overall_range: [number | null, number | null] | null;
  potential: number | null;
  potential_range: [number | null, number | null] | null;
  growth: number | null;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  contract_end: number | null;
  knowledge: number; // 0 oculto · 1 rango · 2 completo (famosos ya en 2)
  value_est: number | null;
  value_exact: number | null;
  transfer_fee?: number | null;
  is_expiring_soon?: boolean;
}

export interface WorldTeam {
  teamid: number;
  team_name: string;
}

export interface WorldMarketRes {
  players: WorldMarketPlayer[];
  teams: WorldTeam[];
  saveUid: string | null;
}

export interface WorldMarketQuery {
  q?: string;
  team?: string;
  pos?: string;
  maxAge?: number;
  minOvr?: number;
  sort?: string;
  limit?: number;
}

export function listWorldMarket(query: WorldMarketQuery = {}): Promise<WorldMarketRes> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.team) params.set("team", query.team);
  if (query.pos) params.set("pos", query.pos);
  if (query.maxAge != null) params.set("maxAge", String(query.maxAge));
  if (query.minOvr != null) params.set("minOvr", String(query.minOvr));
  if (query.sort) params.set("sort", query.sort);
  if (query.limit != null) params.set("limit", String(query.limit));
  const qs = params.toString();
  return api<WorldMarketRes>(`/market/world${qs ? `?${qs}` : ""}`);
}

export interface ShortlistPlayer {
  playerid: number;
  name: string;
  teamid: number | null;
  team_name: string;
  age: number;
  position: number;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  nationality_region: string | null;
  contract_end: string | null;
  value: number;
  transfer_fee: number;
  is_expiring_soon: boolean;
  added_at: string;
  notes: string | null;
  player_kind: string;
}

export interface ShortlistRes {
  players: ShortlistPlayer[];
  saveUid: string | null;
}

export function getShortlist(): Promise<ShortlistRes> {
  return api<ShortlistRes>("/shortlist");
}

export function getShortlistIds(): Promise<{ ids: number[]; saveUid: string | null }> {
  return api<{ ids: number[]; saveUid: string | null }>("/shortlist/ids");
}

export function toggleShortlistApi(
  playerid: number,
  player_kind?: string,
): Promise<{ ok: boolean; in_shortlist: boolean; count: number; saveUid: string | null }> {
  return api("/shortlist/toggle", {
    method: "POST",
    body: JSON.stringify({ playerid, player_kind }),
  });
}

/** Plantilla completa de un equipo cualquiera (para previsión 11v11). */
export interface TeamSquadPlayer {
  playerid: number;
  name: string;
  age: number | null;
  position: number | null;
  position_name: string | null;
  overall: number;
  potential: number;
  nationality_name: string;
  nationality_code: string | null;
}

export interface TeamSquadRes {
  squad: TeamSquadPlayer[];
  saveUid: string | null;
  teamid: number;
}

export function getTeamSquad(teamid: number): Promise<TeamSquadRes> {
  return api<TeamSquadRes>(`/squad/${teamid}`);
}

export function getTeamFixtures(teamid: number): Promise<{ fixtures: Fixture[]; saveUid: string }> {
  return api<{ fixtures: Fixture[]; saveUid: string }>(`/fixtures?team_id=${teamid}`);
}

export function sendPreMatchTeamTalk(speech_type: "motivational" | "calm" | "aggressive" | "tactical" | "confidence"): Promise<{
  ok: boolean;
  speech_type: string;
  morale_delta: number;
  sharpness_delta: number;
  feedback: string;
}> {
  return api<{
    ok: boolean;
    speech_type: string;
    morale_delta: number;
    sharpness_delta: number;
    feedback: string;
  }>("/match/team-talk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ speech_type }),
  });
}

export function sendPreMatchPress(
  tone: "confident" | "cautious" | "respectful" | "aggressive",
  rival_name?: string,
): Promise<{
  ok: boolean;
  tone: string;
  board_delta: number;
  morale_delta: number;
  note: string;
}> {
  return api<{
    ok: boolean;
    tone: string;
    board_delta: number;
    morale_delta: number;
    note: string;
  }>("/match/pre-press", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tone, rival_name }),
  });
}

export interface YouthPlayer {
  playerid: number;
  name: string;
  age: number | null;
  position: number | null;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  team_id: number | null;
  team_name: string;
  gender?: number | null;
}

export interface YouthRes {
  players: YouthPlayer[];
  saveUid: string | null;
}

export interface LeagueTeam {
  teamid: number;
  team_name: string;
  position?: number | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface LeagueRes {
  standings: LeagueTeam[];
  user_teamid: number | null;
  league: string | null;
  saveUid: string | null;
}

export interface LeagueComp {
  comp: string;
  total: number;
  played: number;
}

export interface StandingsRes {
  comps: LeagueComp[];
  standings: LeagueTeam[];
  user_teamid: number | null;
  league: string | null;
  saveUid: string | null;
}

export interface BoardObjective {
  title: string;
  detail: string;
  priority: "top" | "mid" | "low";
}

export interface CareerItem {
  save_uid: string;
  club_name: string | null;
  league: string | null;
  season: number | null;
  game_date: string | null;
  teamid?: number | null;
  board_confidence: number | null;
  job_security: number | null;
  team_morale: number;
  objectives: BoardObjective[];
  onboarding_done: boolean;
  has_career_file: boolean;
  active: boolean;
  last_ingested: string | null;
}

export interface MenuRes {
  careers: CareerItem[];
  activeSave: string | null;
}

export interface PressOption {
  label: string;
  board: number;
  morale: number;
  note: string;
}

export interface PressQuestion {
  id: string;
  context: string;
  question: string;
  options: PressOption[];
}

export interface CareerDetail {
  save_uid: string;
  club_name: string | null;
  league: string | null;
  season: number | null;
  game_date: string | null;
  board_confidence: number | null;
  job_security: number | null;
  team_morale: number;
  objectives: BoardObjective[];
  press_log: Array<{ question_id: string; option: number }>;
  onboarding_done: boolean;
  active: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface StartCareerRes {
  career: CareerDetail;
  board: { objectives: BoardObjective[]; press_total: number };
  press: { total: number; answered: string[] };
}

export interface PressStateRes {
  board_confidence: number | null;
  team_morale: number;
  answered: number;
  total: number;
  done: boolean;
  question: PressQuestion | null;
}

export interface PressAnswerRes {
  effect: { board_delta: number; morale_delta: number; note: string };
  board_confidence: number | null;
  team_morale: number;
  done: boolean;
  answered: number;
  total: number;
  next: string | null;
}

// ── Eventos / decisiones ────────────────────────────────────────────────────

export type EventKind = "board" | "offer" | "market" | "scout" | "dressing" | "news";
export type EventTone = "accent" | "good" | "warn" | "bad" | "muted";

export interface EventOption {
  id: string;
  label: string;
  effect: {
    kind: "none" | "career" | "command";
    action?: string;
    payload?: Record<string, unknown>;
    deltas?: Partial<{ board_confidence: number; team_morale: number; job_security: number }>;
  };
}

export interface EventItem {
  id: string;
  save_uid: string;
  kind: EventKind;
  title: string;
  body: string;
  tone: EventTone;
  context: Record<string, unknown>;
  options: EventOption[];
  status: "open" | "resolved" | "dismissed";
  decided: { option_id: string; label: string } | null;
  game_date: string | null;
  created_at: string | null;
}

export interface EventsRes {
  events: EventItem[];
  saveUid: string | null;
}

export interface DecideRes {
  event: EventItem;
  command: { id: string; action: string } | null;
}

// ── Negociaciones con agentes ────────────────────────────────────────────────



export interface NegTerm {
  fee?: number;
  wage?: number;
  months?: number;
  bonus?: number;
  sell_on?: number;
  release_clause?: number | null;
  role?: string;
}

export interface NegDemands {
  wage_min: number;
  wage_max: number;
  months: number;
  bonus: number;
  sell_on: number;
  release_clause: number | null;
  role: string;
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

export interface NegotiationsRes {
  negotiations: Negotiation[];
  saveUid: string | null;
}

export interface ContractsOverviewRes {
  squad: Array<{
    playerid: number;
    name: string;
    age: number;
    position: number;
    position_name?: string;
    overall: number;
    potential: number;
    wage: number;
    contract_end: string | null;
    value: number;
    loaned_out: number;
    is_loaned_in: number;
    nationality: number | null;
  }>;
  stats: {
    totalWeeklyWage: number;
    totalYearlyWage: number;
    expiring6Months: number;
    expiring1Year: number;
    totalPlayers: number;
  } | null;
  saveUid: string | null;
}

export function listNegotiations(): Promise<NegotiationsRes> {
  return api<NegotiationsRes>("/negotiations");
}

export function startNegotiation(
  kind: "wonderkid" | "free_agent" | "team" | "signing" | "renewal",
  playerid: number,
): Promise<{ negotiation: Negotiation; saveUid: string | null }> {
  return api("/negotiations/start", {
    method: "POST",
    body: JSON.stringify({ kind, playerid }),
  });
}

export function startNegotiationSessionApi(
  kind: "signing" | "renewal" | "incoming",
  playerid: number,
  playerKind?: string,
  extra?: {
    buyerName?: string;
    buyerTeamId?: number;
    offerFee?: number;
    playerName?: string;
    playerOverall?: number;
    playerPosition?: number;
    playerValue?: number;
  },
): Promise<{ negotiation: Negotiation; saveUid: string | null }> {
  return api("/negotiations/start", {
    method: "POST",
    body: JSON.stringify({ kind, playerid, playerKind, ...extra }),
  });
}

export function performNegotiationAction(
  id: string,
  action: {
    type: "offer" | "contest" | "stall" | "accept" | "walkaway";
    dialogueKey?: string;
    terms?: NegTerm;
  },
): Promise<{ negotiation: Negotiation; saveUid: string | null }> {
  return api(`/negotiations/${encodeURIComponent(id)}/action`, {
    method: "POST",
    body: JSON.stringify(action),
  });
}

export function makeNegotiationOffer(
  id: string,
  terms: NegTerm,
): Promise<{ negotiation: Negotiation; saveUid: string | null }> {
  return api(`/negotiations/${encodeURIComponent(id)}/offer`, {
    method: "POST",
    body: JSON.stringify(terms),
  });
}

export function acceptNegotiation(
  id: string,
): Promise<{ negotiation: Negotiation; command: { id: string; action: string } | null; saveUid: string | null }> {
  return api(`/negotiations/${encodeURIComponent(id)}/accept`, { method: "POST" });
}

export function cancelNegotiation(
  id: string,
): Promise<{ negotiation: Negotiation; saveUid: string | null }> {
  return api(`/negotiations/${encodeURIComponent(id)}/cancel`, { method: "POST" });
}

export function getContractsOverview(): Promise<ContractsOverviewRes> {
  return api<ContractsOverviewRes>("/contracts/overview");
}

// ── Condiciones dinámicas ──────────────────────────────────────────────────

export interface ConditionPlayer {
  playerid: number;
  name: string;
  morale: number;
  form: number;
  fitness: number;
  sharpness: number;
}

export interface ConditionsRes {
  players: ConditionPlayer[];
  saveUid: string | null;
}

export function listConditions(): Promise<ConditionsRes> {
  return api<ConditionsRes>("/conditions");
}

export function talkToPlayer(
  playerid: number,
): Promise<{ ok: boolean; morale: number | null; saveUid: string | null }> {
  return api("/conditions/talk", {
    method: "POST",
    body: JSON.stringify({ playerid }),
  });
}

export function pressConference(
  tone: "good" | "bad",
): Promise<{ ok: boolean; saveUid: string | null }> {
  return api("/conditions/press", {
    method: "POST",
    body: JSON.stringify({ tone }),
  });
}

export function exportConditions(): Promise<{ ok: boolean; commands: number; saveUid: string | null }> {
  return api("/conditions/export", { method: "POST" });
}

// ── Entrevista post-partido ────────────────────────────────────────────────

export interface InterviewOption {
  id: string;
  label: string;
  tone: "positive" | "neutral" | "negative";
  morale_delta: number;
  board_delta: number;
}

export interface InterviewQuestion {
  id: string;
  question: string;
  options: InterviewOption[];
}

export interface MatchInterview {
  fixture_date: string;
  home_team: string;
  away_team: string;
  home_team_id: number;
  away_team_id: number;
  my_score: number;
  rival_score: number;
  result: "win" | "draw" | "loss";
  comp: string | null;
  questions: InterviewQuestion[];
}

export function getPendingInterview(): Promise<{ interview: MatchInterview | null; saveUid: string | null }> {
  return api<{ interview: MatchInterview | null; saveUid: string | null }>("/interview/pending");
}

export function answerInterview(
  fixture_date: string,
  home_team_id: number,
  away_team_id: number,
  question_id: string,
  option_id: string,
): Promise<{ question: InterviewQuestion; option: InterviewOption; teamid: number; saveUid: string | null }> {
  return api("/interview/answer", {
    method: "POST",
    body: JSON.stringify({ fixture_date, home_team_id, away_team_id, question_id, option_id }),
  });
}

// ── Formación / Alineación (XI + banco) ────────────────────────────────────

export interface FormationSlot {
  pos: string;
  code: number;
  x: number;
  y: number;
}

export interface Formation {
  value: number;
  name: string;
  category?: "4_at_back" | "3_at_back" | "5_at_back";
  slots: FormationSlot[];
}

export interface Lineup {
  save_uid: string;
  formation_value: number;
  xi: number[];
  bench: number[];
  captain_playerid: number | null;
  updated_at: string;
}

export interface LineupRes {
  lineup: Lineup | null;
  squad: SquadPlayer[];
  formations: Formation[];
  saveUid: string | null;
}

export function getLineup(): Promise<LineupRes> {
  return api<LineupRes>("/lineup");
}

export function saveLineupApi(
  formation_value: number,
  xi: number[],
  bench: number[],
  captain_playerid?: number | null,
): Promise<{ ok: boolean; lineup: Lineup; saveUid: string | null }> {
  return api("/lineup", {
    method: "POST",
    body: JSON.stringify({ formation_value, xi, bench, captain_playerid: captain_playerid ?? null }),
  });
}

export function exportLineup(): Promise<{ ok: boolean; commands: number; fields: number; saveUid: string | null }> {
  return api("/lineup/export", { method: "POST" });
}

export interface LastMatchResult {
  fixture_date: string;
  home_team_id: number;
  away_team_id: number;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  my_score: number;
  rival_score: number;
  rival_name: string;
  comp: string | null;
  result: "win" | "draw" | "loss";
}

export function getLastMatchResult(): Promise<{ match: LastMatchResult | null; saveUid: string | null }> {
  return api("/match/latest-result");
}

// ── Entrenamientos y Planes de Desarrollo (FM24 & EA FC) ────────────────────

export type TrainingSessionKey =
  | "rest"
  | "recovery"
  | "team_bonding"
  | "match_review"
  | "overall"
  | "outfield"
  | "physical"
  | "possession"
  | "transition_press"
  | "transition_rest"
  | "attacking_patient"
  | "ground_defence"
  | "aerial_defence"
  | "defensive_shape"
  | "chance_conversion"
  | "attacking_overlap"
  | "set_pieces"
  | "match_tactics"
  | "match_focus"
  | "match";

export interface SessionImpactDef {
  key: TrainingSessionKey;
  name: string;
  category: "general" | "tactical" | "physical" | "defending" | "attacking" | "recovery" | "match";
  description: string;
  badgeColor: string;
  injuryRisk: number;
  conditionDelta: number;
  fatigueDelta: number;
  sharpnessDelta: number;
  moraleDelta: number;
  cohesionDelta: number;
  unitLoads: {
    gk: number;
    def: number;
    mid: number;
    att: number;
  };
  primaryAttrs: string[];
}

export interface DaySchedule {
  s1: TrainingSessionKey;
  s2: TrainingSessionKey;
  es: TrainingSessionKey;
}

export interface WeekSchedule {
  mon: DaySchedule;
  tue: DaySchedule;
  wed: DaySchedule;
  thu: DaySchedule;
  fri: DaySchedule;
  sat: DaySchedule;
  sun: DaySchedule;
}

export interface TrainingPreset {
  key: string;
  name: string;
  description: string;
  week: WeekSchedule;
}

export interface ScheduleMetrics {
  injuryRisk: number;
  condition: number;
  fatigue: number;
  sharpness: number;
  cohesion: number;
  happiness: number;
  familiarity: number;
  deltas: {
    injuryRisk: number;
    condition: number;
    fatigue: number;
    sharpness: number;
    morale: number;
    cohesion: number;
  };
  unitLoads: {
    gk: number;
    def: number;
    mid: number;
    att: number;
  };
}

export interface TrainingOverviewRes {
  schedule: {
    id: string;
    name: string;
    preset_key: string;
    week: WeekSchedule;
    intensity_mode: string;
  } | null;
  metrics: ScheduleMetrics | null;
  presets: TrainingPreset[];
  catalog: Record<TrainingSessionKey, SessionImpactDef>;
  latestReport: {
    id: string;
    game_date: string;
    summary: string;
    overall_rating: number;
    standouts: Array<{ playerid: number; name: string; note: string }>;
    concerns: Array<{ playerid: number; name: string; note: string }>;
    improvements: Array<{ playerid: number; name: string; oldOvr: number; newOvr: number; attrs: string[] }>;
  } | null;
  saveUid: string | null;
}

export interface DevelopmentPlanDef {
  key: string;
  name: string;
  description: string;
  positionCategory: "GK" | "DEF" | "LAT" | "MED" | "EXT" | "DEL";
  targetAttrs: string[];
  growthMultiplier: number;
}

export interface PlayerDevelopmentItem {
  playerid: number;
  name: string;
  age: number;
  position: number;
  position_name: string;
  position_category: "GK" | "DEF" | "LAT" | "MED" | "EXT" | "DEL";
  overall: number;
  potential: number;
  morale: number;
  form: number;
  fitness: number;
  sharpness: number;
  plan_key: string;
  role_name: string;
  target_position: string | null;
  progress_xp: number;
  target_xp: number;
  eta_weeks: number;
  weekly_growth: number;
  target_attrs: string[];
  training_unit: string;
  workload: string;
  available_plans: DevelopmentPlanDef[];
}

export interface TrainingDevelopmentRes {
  players: PlayerDevelopmentItem[];
  plansCatalog: Record<string, DevelopmentPlanDef>;
  saveUid: string | null;
}

export interface TrainingExecutionRes {
  ok: boolean;
  reportId: string;
  summary: string;
  metrics: ScheduleMetrics;
  standouts: Array<{ playerid: number; name: string; note: string }>;
  concerns: Array<{ playerid: number; name: string; note: string }>;
  improvements: Array<{ playerid: number; name: string; oldOvr: number; newOvr: number; attrs: string[] }>;
  totalPlayers: number;
  saveUid: string | null;
}

export function getTrainingOverview(): Promise<TrainingOverviewRes> {
  return api<TrainingOverviewRes>("/training/overview");
}

export function saveTrainingSchedule(payload: {
  presetKey?: string;
  week?: WeekSchedule;
  name?: string;
  intensityMode?: string;
}): Promise<{ ok: boolean; schedule: any; metrics: ScheduleMetrics; saveUid: string | null }> {
  return api("/training/schedule", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTrainingDevelopment(): Promise<TrainingDevelopmentRes> {
  return api<TrainingDevelopmentRes>("/training/development");
}

export function setPlayerDevelopmentPlan(
  playerId: number,
  payload: {
    planKey?: string;
    targetPosition?: string | null;
    workload?: string;
  },
): Promise<{ ok: boolean; development: any; saveUid: string | null }> {
  return api(`/training/development/${playerId}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function executeTraining(mode: "week" | "day" = "week"): Promise<TrainingExecutionRes> {
  return api<TrainingExecutionRes>("/training/execute", {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
}

export function getTrainingReports(): Promise<{ reports: any[]; saveUid: string | null }> {
  return api("/training/reports");
}
