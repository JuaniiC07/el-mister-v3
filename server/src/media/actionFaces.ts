import fs from "node:fs";
import path from "node:path";
import type { Response } from "express";

const TIMEOUT_MS = 9000;
const MIN_BYTES = 500;

// Cache en memoria para evitar repetir búsquedas fallidas
const failedSearches = new Set<string>();
const CACHE_MISS_TTL = 5 * 60 * 1000; // 5 minutos

function markFailed(key: string): void {
  failedSearches.add(key);
  setTimeout(() => failedSearches.delete(key), CACHE_MISS_TTL);
}

/**
 * Descarga una imagen desde cualquier URL web (PNG, JPEG, WebP) y devuelve su Buffer.
 */
export async function downloadImage(url: string, minBytes = MIN_BYTES): Promise<{ buf: Buffer; contentType: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/png";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes) return null;
    return { buf, contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Busca fotos de acción / en partido del jugador a través de múltiples fuentes públicas:
 * 1. TheSportsDB API (cutouts / match photos de alta resolución)
 * 2. Wikipedia & Wikimedia Commons API (fotos de acción en partidos de fútbol)
 */
export async function searchOnlineActionPhoto(name: string, teamName?: string): Promise<string | null> {
  const cleanName = name.trim();
  if (!cleanName) return null;

  // 1. TheSportsDB API
  try {
    const sportsDbUrl = `https://www.thesportsdb.com/api/v1/json/3/searchplayers.php?p=${encodeURIComponent(cleanName)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(sportsDbUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as { player?: Array<Record<string, unknown>> };
      if (data.player && data.player.length > 0) {
        const p = data.player[0];
        const candidate =
          (p.strCutout as string) ||
          (p.strRender as string) ||
          (p.strThumb as string) ||
          (p.strFanart1 as string);
        if (candidate && typeof candidate === "string" && candidate.startsWith("http")) {
          return candidate;
        }
      }
    }
  } catch {
    /* continuar con otras fuentes */
  }

  // 2. Wikipedia / Wikimedia Commons API
  try {
    const query = `${cleanName} ${teamName || "footballer"}`.trim();
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=2&prop=pageimages&pithumbsize=800&format=json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(wikiUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "ElMisterCompanion/3.0 (contact@elmister.app)" },
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as {
        query?: { pages?: Record<string, { thumbnail?: { source: string } }> };
      };
      if (data.query?.pages) {
        for (const pageId of Object.keys(data.query.pages)) {
          const page = data.query.pages[pageId];
          if (page.thumbnail?.source) {
            return page.thumbnail.source;
          }
        }
      }
    }
  } catch {
    /* fallback */
  }

  return null;
}

/**
 * Sirve o busca y cachea la foto de acción del jugador.
 */
export async function serveOrFetchActionFace(
  res: Response,
  actionFacesDir: string,
  playerid: number,
  name?: string,
  teamName?: string,
): Promise<void> {
  const filePng = path.join(actionFacesDir, `p${playerid}.png`);
  const fileJpg = path.join(actionFacesDir, `p${playerid}.jpg`);
  const fileRaw = path.join(actionFacesDir, `${playerid}.png`);

  // 1. Servir desde caché local si ya existe
  if (fs.existsSync(filePng)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(filePng).pipe(res);
    return;
  }
  if (fs.existsSync(fileJpg)) {
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(fileJpg).pipe(res);
    return;
  }
  if (fs.existsSync(fileRaw)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(fileRaw).pipe(res);
    return;
  }

  const cacheKey = `action:${playerid}`;
  if (failedSearches.has(cacheKey) || !name) {
    res.status(404).end();
    return;
  }

  // 2. Buscar foto de acción en la web
  const foundUrl = await searchOnlineActionPhoto(name, teamName);
  if (!foundUrl) {
    markFailed(cacheKey);
    res.status(404).end();
    return;
  }

  // 3. Descargar y guardar en caché local
  const imgData = await downloadImage(foundUrl);
  if (!imgData) {
    markFailed(cacheKey);
    res.status(404).end();
    return;
  }

  fs.mkdirSync(actionFacesDir, { recursive: true });
  fs.writeFileSync(filePng, imgData.buf);

  res.setHeader("Content-Type", imgData.contentType);
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.end(imgData.buf);
}
