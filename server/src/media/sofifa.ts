// Proxy de imágenes de Sofifa (CDN público). Sirve caras de jugadores y
// escudos de equipos; los IDs de EA coinciden entre FC26 y Sofifa.
// Formato CDN:
//   cara  -> https://cdn.sofifa.net/players/{aaa}/{bbb}/{ver}_{size}.png
//            (playerid rellenado a 6 dígitos, dividido 3+3; ver = edición FC)
//   escudo-> https://cdn.sofifa.net/teams/{teamid}/{size}.png
// Los PNG se cachean en disco tras la primera descarga.

export const FACE_VER = "26";
export const FACE_SIZE = 120;
export const CREST_SIZE = 120;
const TIMEOUT_MS = 8000;
const MIN_BYTES = 100;

/** playerid -> URL de la cara en el CDN de Sofifa. */
export function playerFaceUrl(playerid: number): string {
  const p = String(playerid).padStart(6, "0");
  const a = p.slice(0, 3);
  const b = p.slice(3, 6);
  return `https://cdn.sofifa.net/players/${a}/${b}/${FACE_VER}_${FACE_SIZE}.png`;
}

export const TEAM_ID_ALIASES: Record<number, number> = {
  131681: 44,     // Milano FC -> Inter Milan
  131682: 47,     // Lombardia FC -> AC Milan
  115845: 39,     // Bergamo Calcio -> Atalanta
  115841: 46,     // Latium -> Lazio
  113974: 110741, // Spezia (FC 26 id -> Sofifa id)
};

/** teamid -> URL del escudo en el CDN de Sofifa. */
export function teamCrestUrl(teamid: number): string {
  const id = TEAM_ID_ALIASES[teamid] ?? teamid;
  return `https://cdn.sofifa.net/teams/${id}/${CREST_SIZE}.png`;
}

/** teamid -> Lista ordenada de URLs candidatas para descargar el escudo. */
export function teamCrestUrls(teamid: number): string[] {
  const ids = [teamid];
  const alias = TEAM_ID_ALIASES[teamid];
  if (alias && !ids.includes(alias)) {
    ids.push(alias);
  }

  const urls: string[] = [];
  for (const id of ids) {
    urls.push(
      `https://cdn.sofifa.net/teams/${id}/${CREST_SIZE}.png`,
      `https://cdn.sofifa.net/teams/${id}/60.png`,
      `https://cdn.futwiz.com/assets/img/fc25/badges/${id}.png`,
      `https://cdn.futwiz.com/assets/img/fc24/badges/${id}.png`,
      `https://cdn.futbin.com/content/fifa24/img/clubs/${id}.png`,
      `https://cdn.futbin.com/content/ea25/img/clubs/${id}.png`,
    );
  }
  return urls;
}

/** Código ISO (mayúsc. o minúsc., p.ej. "ES" o "gb-eng") -> URL de la bandera.
 *  flagcdn.com soporta códigos regionales del Reino Unido y Kosovo (xk). */
export function flagUrl(iso2: string): string {
  return `https://flagcdn.com/w40/${iso2.toLowerCase()}.png`;
}

/** Descarga un PNG; devuelve null ante error, timeout o imagen vacía.
 *  minBytes es un filtro anti-imágenes-rotas del CDN; las banderas de colores
 *  planos pueden pesar menos de 100 bytes (ej. Alemania 99), por eso se valida
 *  además la firma PNG en vez de depender solo del tamaño. */
export async function downloadPng(
  url: string,
  minBytes = MIN_BYTES,
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes) return null;
    const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    if (!isPng) return null;
    return buf;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
