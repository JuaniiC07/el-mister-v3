import http from "node:http";
import https from "node:https";
import { getClubDatabaseProfile, type ClubKitConfig } from "./clubDatabase.js";

export interface ClubWikiInfo {
  name: string;
  displayTitle: string;
  description: string;
  extract: string;
  foundationYear: number;
  stadium: {
    name: string;
    capacity: number;
  };
  trophies: {
    national_leagues: number;
    national_cups: number;
    international_trophies: number;
    best_position: string;
  };
  kits: {
    home: ClubKitConfig;
    away: ClubKitConfig;
    third: ClubKitConfig;
  };
}

// Mapeo de términos de búsqueda comunes para Wikipedia
const WIKI_PAGE_MAPPINGS: Record<string, { es: string; en: string }> = {
  manchester_united: { es: "Manchester_United_Football_Club", en: "Manchester_United_F.C." },
  manchester_city: { es: "Manchester_City_Football_Club", en: "Manchester_City_F.C." },
  liverpool: { es: "Liverpool_Football_Club", en: "Liverpool_F.C." },
  arsenal: { es: "Arsenal_Football_Club", en: "Arsenal_F.C." },
  chelsea: { es: "Chelsea_Football_Club", en: "Chelsea_F.C." },
  tottenham: { es: "Tottenham_Hotspur_Football_Club", en: "Tottenham_Hotspur_F.C." },
  aston_villa: { es: "Aston_Villa_Football_Club", en: "Aston_Villa_F.C." },
  bari: { es: "Società_Sportiva_Calcio_Bari", en: "SSC_Bari" },
  atalanta: { es: "Atalanta_Bergamasca_Calcio", en: "Atalanta_BC" },
  bergamo: { es: "Atalanta_Bergamasca_Calcio", en: "Atalanta_BC" },
  milan: { es: "Associazione_Calcio_Milan", en: "AC_Milan" },
  inter: { es: "Inter_de_Milán", en: "Inter_Milan" },
  juventus: { es: "Juventus_de_Turín", en: "Juventus_FC" },
  roma: { es: "Associazione_Sportiva_Roma", en: "AS_Roma" },
  napoli: { es: "Società_Sportiva_Calcio_Napoli", en: "SSC_Napoli" },
  lazio: { es: "Società_Sportiva_Lazio", en: "SS_Lazio" },
  real_madrid: { es: "Real_Madrid_Club_de_Fútbol", en: "Real_Madrid_CF" },
  barcelona: { es: "Fútbol_Club_Barcelona", en: "FC_Barcelona" },
  atletico_madrid: { es: "Club_Atlético_de_Madrid", en: "Atlético_Madrid" },
  athletic_club: { es: "Athletic_Club", en: "Athletic_Bilbao" },
  sevilla: { es: "Sevilla_Fútbol_Club", en: "Sevilla_FC" },
  boca_juniors: { es: "Club_Atlético_Boca_Juniors", en: "Boca_Juniors" },
  river_plate: { es: "Club_Atlético_River_Plate", en: "Club_Atlético_River_Plate" },
  independiente: { es: "Club_Atlético_Independiente", en: "Club_Atlético_Independiente" },
  racing_club: { es: "Racing_Club", en: "Racing_Club_de_Avellaneda" },
  bayern_munich: { es: "Bayern_de_Múnich", en: "FC_Bayern_Munich" },
  borussia_dortmund: { es: "Borussia_Dortmund", en: "Borussia_Dortmund" },
  bayer_leverkusen: { es: "Bayer_04_Leverkusen", en: "Bayer_04_Leverkusen" },
  psg: { es: "Paris_Saint-Germain_Football_Club", en: "Paris_Saint-Germain_F.C." },
  marseille: { es: "Olympique_de_Marsella", en: "Olympique_de_Marseille" },
  benfica: { es: "Sport_Lisboa_e_Benfica", en: "S.L._Benfica" },
  porto: { es: "Futebol_Clube_do_Porto", en: "FC_Porto" },
  sporting_cp: { es: "Sporting_de_Lisboa", en: "Sporting_CP" },
  ajax: { es: "Amsterdamsche_Football_Club_Ajax", en: "AFC_Ajax" },
  flamengo: { es: "Clube_de_Regatas_do_Flamengo", en: "Clube_de_Regatas_do_Flamengo" },
  palmeiras: { es: "Sociedade_Esportiva_Palmeiras", en: "Sociedade_Esportiva_Palmeiras" },
  inter_miami: { es: "Inter_de_Miami", en: "Inter_Miami_CF" },
  al_nassr: { es: "Al-Nassr_Football_Club", en: "Al_Nassr_FC" },
  al_hilal: { es: "Al-Hilal_Saudi_Football_Club", en: "Al_Hilal_SFC" },
};

function fetchJson<T>(url: string): Promise<T | null> {
  return new Promise((resolve) => {
    const client = url.startsWith("https") ? https : http;
    const req = client.get(
      url,
      {
        headers: {
          "User-Agent": "ElMisterApp/3.0 (https://github.com/elmister; contact@elmister.local) Node.js",
          Accept: "application/json",
        },
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return fetchJson<T>(res.headers.location).then(resolve);
        }
        if (res.statusCode !== 200) {
          return resolve(null);
        }
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(raw) as T);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on("error", () => resolve(null));
    req.setTimeout(4000, () => {
      req.destroy();
      resolve(null);
    });
  });
}

export async function fetchClubWikipedia(clubName: string, teamid?: number | null): Promise<ClubWikiInfo> {
  const profile = getClubDatabaseProfile(clubName, teamid);
  const norm = clubName.toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/^_+|_+$/g, "");
  const mapping = WIKI_PAGE_MAPPINGS[norm] || {
    es: encodeURIComponent(clubName.replace(/\s+/g, "_")),
    en: encodeURIComponent(clubName.replace(/\s+/g, "_")),
  };

  let extract = profile.historySummary;
  let description = `Club de fútbol profesional de ${profile.league}`;

  try {
    // 1. Intentar Wikipedia en Español
    let data: any = await fetchJson(`https://es.wikipedia.org/api/rest_v1/page/summary/${mapping.es}`);

    // 2. Si falla, intentar Wikipedia en Inglés
    if (!data || !data.extract) {
      data = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${mapping.en}`);
    }

    // 3. Si aún falla, intentar con búsqueda directa
    if (!data || !data.extract) {
      data = await fetchJson(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clubName)}`);
    }

    if (data?.extract) {
      extract = data.extract;
      if (data.description) description = data.description;
    }
  } catch {
    /* Fallback garantizado a la base de datos interna */
  }

  return {
    name: profile.name,
    displayTitle: profile.displayName,
    description,
    extract,
    foundationYear: profile.foundationYear,
    stadium: profile.stadium,
    trophies: profile.trophies,
    kits: profile.kits,
  };
}
