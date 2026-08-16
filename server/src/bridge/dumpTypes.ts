// Tipos de los dumps que escribe fc_auto.lua en <bridge>/dumps/<save_uid>/

export interface DumpMeta {
  save_uid: string;
  user_teamid: number;
  club_name?: string;
  league?: string;
  season: number;
  game_date: string;
  exported_at: string;
  scope: string;
}

export interface DumpClub {
  teamid: number;
  name: string;
  league: string;
  transfer_budget?: number;
  wage_budget?: number;
  reputation?: number;
}

export interface DumpPlayer {
  playerid: number;
  name: string;
  age: number;
  position: number;
  overall: number;
  potential: number;
  nationality: number | null;
  value: number | null;
  wage: number | null;
  contract_end: string | null;
  form: number | null;
  fitness: number | null;
  sharpness: number | null;
  morale: number | null;
  injury: string | null;
  loaned_out: boolean;
  is_loaned_in?: boolean;
  loan_team_id?: number | null;
  loan_team_name?: string | null;
  transfer_listed?: boolean;
  loan_listed?: boolean;
  team_id: number;
  team_name: string;
  skills: string | null;
  traits: string | null;
  playstyles: string | null;
  attributes: Record<string, string>;
}

export interface DumpFixture {
  comp: string;
  comp_obj_id: number;
  home_team_id: number;
  away_team_id: number;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  date: string;
  time: string;
  completed: boolean;
}

export interface DumpStat {
  playerid: number;
  name: string;
  teamid: number;
  compobjid: number;
  comp: string;
  app: number;
  avg: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  clean_sheets: number;
  motm: number;
}

export interface DumpMarketPlayer {
  playerid: number;
  name: string;
  age: number;
  position: number | null;
  overall: number;
  potential: number;
  growth: number;
  type: string;
  nationality: number | null;
  nationality_name: string;
  contract_end: number | null;
  club_name: string;
  is_free_agent: boolean;
  gender?: number;
  height?: number;
  weight?: number;
  preferredfoot?: number;
  weakfoot?: number;
  skillmoves?: number;
  pac?: number;
  sho?: number;
  pas?: number;
  dri?: number;
  def?: number;
  phy?: number;
  attributes?: Record<string, string | number>;
}

export interface DumpMarket {
  save_uid: string;
  user_teamid: number;
  exported_at: string;
  wonderkids: DumpMarketPlayer[];
  free_agents: DumpMarketPlayer[];
}

export interface DumpTeamPlayer {
  playerid: number;
  name: string;
  age: number | null;
  position: number | null;
  overall: number;
  potential: number;
  nationality: number | null;
  nationality_name: string;
  gender: number | null;
  contract_end: number | null;
  transfer_listed?: boolean;
  loan_listed?: boolean;
  height?: number;
  weight?: number;
  preferredfoot?: number;
  weakfoot?: number;
  skillmoves?: number;
  pac?: number;
  sho?: number;
  pas?: number;
  dri?: number;
  def?: number;
  phy?: number;
  attributes?: Record<string, string | number>;
}

export interface DumpTeam {
  teamid: number;
  team_name: string;
  players: DumpTeamPlayer[];
}

export interface DumpTeams {
  save_uid: string;
  user_teamid: number;
  exported_at: string;
  teams: DumpTeam[];
}

export interface DumpYouthPlayer {
  playerid: number;
  name: string;
  age: number | null;
  position: number | null;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  team_id: number | null;
  team_name: string;
  gender?: number;
}

export interface DumpYouth {
  save_uid: string;
  exported_at: string;
  players: DumpYouthPlayer[];
}

export interface DumpStandingRow {
  comp: string;
  comp_obj_id: number;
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

export interface DumpStandings {
  save_uid: string;
  exported_at: string;
  competitions: DumpStandingRow[];
}

export interface DumpCareerObjective {
  [field: string]: string | number | null;
}

export interface DumpTransfer {
  playerid: number;
  name: string;
  nationality: number | null;
  overall: number | null;
  position: number | null;
  seller_team_id: number | null;
  seller_team: string;
  buyer_team_id: number | null;
  buyer_team: string;
  amount: number | null;
  is_free: boolean;
}

export interface DumpTransfers {
  save_uid: string;
  exported_at: string;
  transfers: DumpTransfer[];
}

export interface DumpScoutMission {
  durationid: number | null;
  missioncost: number | null;
  nationality: number | null;
  nationality_name: string;
  returningdate: number | null;
  preferred_positions: number[];
}

export interface DumpScout {
  scoutid: number | null;
  firstname: string;
  lastname: string;
  fullname: string;
  nationality: number | null;
  nationality_name: string;
  regionid: number | null;
  region_name: string;
  experience: number | null;
  knowledge: number | null;
  state: number | null;
  missions: DumpScoutMission[];
}

export interface DumpScouting {
  save_uid: string;
  exported_at: string;
  scouts: DumpScout[];
}

export interface DumpScoutCandidate {
  firstname: string;
  lastname: string;
  fullname: string;
  nationality: number;
  nationality_name: string;
  experience: number;
  knowledge: number;
  network_cost: number;
}

export interface DumpScoutMarket {
  save_uid: string;
  exported_at: string;
  candidates: DumpScoutCandidate[];
}

export interface DumpCareer {
  save_uid: string;
  exported_at: string;
  board_confidence: number | null;
  job_security: number | null;
  losing_streak: number | null;
  objectives: DumpCareerObjective[];
}
