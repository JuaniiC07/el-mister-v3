import { Router, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { downloadPng, playerFaceUrl, teamCrestUrls, flagUrl } from "./sofifa.js";
import { serveOrFetchActionFace, downloadImage } from "./actionFaces.js";
// Cache en memoria de misses (playerid/teamid que no existen en Sofifa) para
// no golpear el CDN repetidamente con IDs generados (cantera, regen, etc.).
const missCache = new Set<string>();
const IN_MEMORY_TTL = 10 * 60 * 1000;

function markMiss(key: string): void {
  missCache.add(key);
  setTimeout(() => missCache.delete(key), IN_MEMORY_TTL);
}

async function serveOrFetch(
  res: Response,
  dir: string,
  fileName: string,
  cacheKey: string,
  url: string,
  minBytes?: number,
): Promise<void> {
  const file = path.join(dir, fileName);
  if (fs.existsSync(file)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(file).pipe(res);
    return;
  }
  if (missCache.has(cacheKey)) {
    res.status(404).end();
    return;
  }
  const buf = await downloadPng(url, minBytes);
  if (!buf) {
    markMiss(cacheKey);
    res.status(404).end();
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, buf);
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.end(buf);
}

async function serveOrFetchAny(
  res: Response,
  dir: string,
  fileName: string,
  cacheKey: string,
  urls: string[],
  minBytes?: number,
): Promise<void> {
  const file = path.join(dir, fileName);
  if (fs.existsSync(file)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    fs.createReadStream(file).pipe(res);
    return;
  }
  if (missCache.has(cacheKey)) {
    res.status(404).end();
    return;
  }

  let buf: Buffer | null = null;
  for (const url of urls) {
    buf = await downloadPng(url, minBytes);
    if (buf) break;
  }

  if (!buf) {
    markMiss(cacheKey);
    res.status(404).end();
    return;
  }

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, buf);
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.end(buf);
}

export function createMediaRouter(opts: {
  facesDir: string;
  actionFacesDir: string;
  crestsDir: string;
  flagsDir: string;
}): Router {
  const router = Router();

  // Cargar caras de acción / en movimiento: /action-faces/p{playerid}.png
  router.get("/action-faces/p:playerid.png", (req: Request, res: Response) => {
    const pid = Number(req.params.playerid);
    if (!Number.isFinite(pid) || pid <= 0) return res.status(404).end();
    const name = typeof req.query.name === "string" ? req.query.name : undefined;
    const team = typeof req.query.team === "string" ? req.query.team : undefined;
    void serveOrFetchActionFace(res, opts.actionFacesDir, pid, name, team);
  });

  // Subir o asignar foto de acción personalizada por URL o Base64
  router.post("/action-faces/p:playerid", async (req: Request, res: Response) => {
    const pid = Number(req.params.playerid);
    if (!Number.isFinite(pid) || pid <= 0) return res.status(400).json({ error: "id inválido" });
    const { url, base64 } = (req.body ?? {}) as { url?: string; base64?: string };

    fs.mkdirSync(opts.actionFacesDir, { recursive: true });
    const targetPath = path.join(opts.actionFacesDir, `p${pid}.png`);

    if (url) {
      const downloaded = await downloadImage(url);
      if (!downloaded) {
        return res.status(400).json({ error: "No se pudo descargar la imagen desde la URL provista." });
      }
      fs.writeFileSync(targetPath, downloaded.buf);
      return res.json({ ok: true, url: `/action-faces/p${pid}.png?t=${Date.now()}` });
    }

    if (base64) {
      try {
        const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, "");
        const buf = Buffer.from(cleanBase64, "base64");
        fs.writeFileSync(targetPath, buf);
        return res.json({ ok: true, url: `/action-faces/p${pid}.png?t=${Date.now()}` });
      } catch (err) {
        return res.status(400).json({ error: "Error al procesar la imagen base64." });
      }
    }

    return res.status(400).json({ error: "Se requiere url o base64." });
  });

  // Cargar caras: /faces/p{playerid}.png
  router.get("/faces/p:playerid.png", (req: Request, res: Response) => {
    const pid = Number(req.params.playerid);
    if (!Number.isFinite(pid) || pid <= 0) return res.status(404).end();
    void serveOrFetch(res, opts.facesDir, `p${pid}.png`, `face:${pid}`, playerFaceUrl(pid));
  });

  // Escudos: /teams/{teamid}.png (con fallback a CDNs alternativos de EA FC)
  router.get("/teams/:teamid.png", (req: Request, res: Response) => {
    const tid = Number(req.params.teamid);
    if (!Number.isFinite(tid) || tid <= 0) return res.status(404).end();
    void serveOrFetchAny(res, opts.crestsDir, `${tid}.png`, `crest:${tid}`, teamCrestUrls(tid));
  });

  // Banderas: /flags/{iso}.png (flagcdn, cache local)
  router.get("/flags/:code.png", (req: Request, res: Response) => {
    const code = String(req.params.code).toLowerCase();
    if (!/^[a-z]{2}(-[a-z]{3})?$/.test(code)) return res.status(404).end();
    void serveOrFetch(res, opts.flagsDir, `${code}.png`, `flag:${code}`, flagUrl(code), 60);
  });

  return router;
}
