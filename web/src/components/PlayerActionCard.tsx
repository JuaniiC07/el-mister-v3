import { useState } from "react";
import { NationFlag } from "./ui";
import { IconClose, IconSync } from "./icons";

interface PlayerActionCardProps {
  playerid: number;
  name: string;
  positionName: string;
  teamName?: string;
  nationalityCode: string | null;
  nationalityName?: string;
  heightCm?: number | null;
  weightKg?: number | null;
  reputation?: number | null;
  preferredFoot?: number | string | null; // 1 = Right, 2 = Left
  weakFootAbility?: number | null; // 1 to 5
  personality?: string;
  traits?: string[];
  playstyles?: string[];
}

export function PlayerActionCard({
  playerid,
  name,
  positionName,
  teamName,
  nationalityCode,
  heightCm,
  weightKg,
  reputation = 2,
  preferredFoot = 1,
  weakFootAbility = 3,
  personality = "Equilibrado",
  traits = [],
  playstyles = [],
}: PlayerActionCardProps) {
  // Estado para la imagen activa (acción -> miniface -> fallback genérico)
  const [imgStage, setImgStage] = useState<"action" | "face" | "fallback">("action");
  const [imgKey, setImgKey] = useState<number>(Date.now());
  const [isHovered, setIsHovered] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isLeftFooted =
    Number(preferredFoot) === 2 ||
    String(preferredFoot).toLowerCase().includes("left") ||
    String(preferredFoot).toLowerCase().includes("izq");
  const rightFootScore = isLeftFooted ? (weakFootAbility ?? 3) : 5;
  const leftFootScore = isLeftFooted ? 5 : (weakFootAbility ?? 3);

  const footRatingLabel = (score: number) => {
    if (score >= 5) return "Muy Fuerte";
    if (score === 4) return "Fuerte";
    if (score === 3) return "Razonable";
    if (score === 2) return "Débil";
    return "Muy Débil";
  };

  const repStars = Math.max(1, Math.min(5, Math.round(Number(reputation) || 2)));
  const repLabel = repStars >= 4 ? "Mundial" : repStars === 3 ? "Nacional" : "Regional";

  // Manejador para subir foto por URL
  const handleSaveUrl = async () => {
    if (!customUrl.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/action-faces/p${playerid}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: customUrl.trim() }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "No se pudo descargar la imagen desde la URL provista.");
      }
      setImgStage("action");
      setImgKey(Date.now());
      setIsModalOpen(false);
      setCustomUrl("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  // Manejador para subir archivo desde la PC
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/action-faces/p${playerid}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ base64 }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || "Error al guardar el archivo.");
        }
        setImgStage("action");
        setImgKey(Date.now());
        setIsModalOpen(false);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-surface/90 p-4 shadow-xl backdrop-blur-md">
      {/* ─────────────────────────────────────────────────────────────
          FM26 Action Photo Frame (Authentic White Border & Flag)
          ───────────────────────────────────────────────────────────── */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="group relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl border-2 border-white/80 bg-gradient-to-b from-slate-900 via-[#0c1424] to-[#060a14] shadow-[0_10px_30px_rgba(0,0,0,0.6)]"
      >
        {/* Dynamic Stadium Lights in Background */}
        <div className="pointer-events-none absolute inset-0 opacity-20">
          <div className="absolute -top-10 -left-10 h-64 w-64 rounded-full bg-accent/30 blur-3xl" />
          <div className="absolute -bottom-10 -right-10 h-64 w-64 rounded-full bg-cyan-600/30 blur-3xl" />
        </div>

        {/* 1. Action Photo Mode */}
        {imgStage === "action" && (
          <img
            key={`action-${imgKey}`}
            src={`/action-faces/p${playerid}.png?name=${encodeURIComponent(name)}&team=${encodeURIComponent(teamName || "")}&t=${imgKey}`}
            alt={name}
            onError={() => setImgStage("face")}
            className={`h-full w-full object-cover object-top transition-all duration-500 ease-out ${
              isHovered ? "scale-105 brightness-105" : "scale-100"
            }`}
          />
        )}

        {/* 2. Miniface Cutout Mode (Fallback 1) */}
        {imgStage === "face" && (
          <div className="relative z-10 flex h-full w-full items-end justify-center">
            <img
              key={`face-${imgKey}`}
              src={`/faces/p${playerid}.png?t=${imgKey}`}
              alt={name}
              onError={() => setImgStage("fallback")}
              className={`h-[92%] w-auto max-w-full object-contain object-bottom drop-shadow-[0_10px_20px_rgba(0,0,0,0.9)] transition-all duration-500 ease-out ${
                isHovered ? "scale-105 -translate-y-1 brightness-110" : "scale-100"
              }`}
            />
          </div>
        )}

        {/* 3. Fallback Initial Icon */}
        {imgStage === "fallback" && (
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-2">
            <div className="flex size-24 items-center justify-center rounded-2xl bg-gradient-to-br from-accent/20 to-cyan-800/40 text-3xl font-black text-accent ring-1 ring-white/20 shadow-lg">
              {name.charAt(0).toUpperCase()}
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {positionName}
            </span>
          </div>
        )}

        {/* Bottom subtle shadow for flag contrast */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {/* Top-Left: Match Profile Pill */}
        <div className="absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5 rounded-full border border-white/20 bg-black/70 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-accent backdrop-blur-md shadow-md">
          <span className="size-1.5 rounded-full bg-accent animate-pulse" />
          <span>MATCH PROFILE</span>
        </div>

        {/* Top-Right: Quick Edit Action Photo Button */}
        <button
          onClick={() => setIsModalOpen(true)}
          className={`absolute right-2.5 top-2.5 z-20 flex items-center gap-1 rounded-full border border-white/20 bg-black/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:bg-accent hover:text-on-accent shadow-md ${
            isHovered ? "opacity-100 scale-100" : "opacity-0 scale-90 sm:opacity-75 sm:scale-95"
          }`}
          title="Cambiar o buscar foto de acción"
        >
          <span>📷</span>
          <span className="text-[9px]">Editar</span>
        </button>

        {/* Bottom-Right Corner: Authentic FM National Flag */}
        {nationalityCode && (
          <div className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1.5 rounded-md border border-white/40 bg-black/85 px-2 py-1 shadow-[0_4px_12px_rgba(0,0,0,0.8)] backdrop-blur-md">
            <NationFlag code={nationalityCode} size="sm" />
            <span className="text-[10px] font-black uppercase tracking-wider text-white">
              {nationalityCode.toUpperCase()}
            </span>
          </div>
        )}
      </div>

      {/* Physical & Biographical Info Grid (FM26 Style) */}
      <div className="grid grid-cols-2 gap-2 border-y border-white/5 py-2.5 text-xs">
        <div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
            Altura / Peso
          </span>
          <p className="mt-0.5 font-num font-semibold text-text-strong">
            {heightCm ? `${(heightCm / (heightCm > 3 ? 100 : 1)).toFixed(2)} m` : "1.82 m"}
            {weightKg ? ` · ${weightKg} kg` : " · 75 kg"}
          </p>
        </div>
        <div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
            Reputación
          </span>
          <div className="mt-0.5 flex items-center gap-1">
            <span className="font-semibold text-text-strong">{repLabel}</span>
            <span className="text-[10px] text-accent">
              {"★".repeat(repStars)}{"☆".repeat(5 - repStars)}
            </span>
          </div>
        </div>
      </div>

      {/* Personality Badge */}
      <div className="flex items-center justify-between rounded-lg bg-surface2/60 px-3 py-2 text-xs">
        <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
          Personalidad
        </span>
        <span className="font-bold text-accent">
          {personality}
        </span>
      </div>

      {/* Foot Proficiency Bars (Left Foot vs Right Foot) */}
      <div className="space-y-2 rounded-lg bg-surface2/40 p-2.5 text-xs">
        {/* Left Foot */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="font-bold uppercase tracking-wider text-faint">Pie Izquierdo</span>
            <span className="font-bold text-muted">{footRatingLabel(leftFootScore)}</span>
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all ${
                  i <= leftFootScore ? "bg-accent shadow-[0_0_6px_rgba(0,229,255,0.4)]" : "bg-surface3"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right Foot */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="font-bold uppercase tracking-wider text-faint">Pie Derecho</span>
            <span className="font-bold text-muted">{footRatingLabel(rightFootScore)}</span>
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all ${
                  i <= rightFootScore ? "bg-accent shadow-[0_0_6px_rgba(0,229,255,0.4)]" : "bg-surface3"
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Traits & Playstyles */}
      {(traits.length > 0 || playstyles.length > 0) && (
        <div className="space-y-1.5 pt-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-faint">
            Rasgos y Estilos de Juego ({traits.length + playstyles.length})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[...traits, ...playstyles].slice(0, 4).map((t) => (
              <span
                key={t}
                className="rounded-md border border-accent/20 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent"
              >
                ✦ {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          Modal para Cambiar o Buscar Foto de Acción
          ───────────────────────────────────────────────────────────── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-surface p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="h-4 w-1 rounded-full bg-accent" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-text-strong">
                  Foto de Acción en Cancha
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-muted hover:bg-white/10 hover:text-text"
              >
                <IconClose className="size-4" />
              </button>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              Puedes pegar el enlace de cualquier foto del jugador en movimiento (desde Google Imágenes, Transfermarkt, Twitter/X o sitios web), o subir una foto desde tu PC.
            </p>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {/* Opción 1: Pegar URL */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-faint">
                Opción 1: Pegar Enlace / URL de la Imagen
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="https://ejemplo.com/foto_en_partido.jpg"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-surface2 px-3 py-2 text-xs text-text focus:border-accent focus:outline-none"
                />
                <button
                  onClick={handleSaveUrl}
                  disabled={loading || !customUrl.trim()}
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {loading ? <IconSync className="size-3 animate-spin" /> : "Guardar"}
                </button>
              </div>
            </div>

            {/* Opción 2: Subir Archivo */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-faint">
                Opción 2: Subir Archivo desde tu Computadora
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileUpload}
                disabled={loading}
                className="w-full text-xs text-muted file:mr-3 file:rounded-xl file:border-0 file:bg-surface2 file:px-4 file:py-2 file:text-xs file:font-bold file:text-text hover:file:bg-surface3 file:cursor-pointer"
              />
            </div>

            {/* Info Tip Facepack */}
            <div className="rounded-xl border border-white/5 bg-surface2/60 p-3 text-[11px] text-faint">
              💡 <strong>Facepacks FM:</strong> También puedes colocar cualquier imagen PNG/JPG con el nombre <code className="text-accent">p{playerid}.png</code> en la carpeta <code className="text-muted">Documents/ElMisterBridgeV3/action_faces/</code> y se cargará automáticamente.
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl border border-white/10 bg-surface2 px-4 py-2 text-xs font-bold uppercase tracking-wider text-muted hover:bg-surface3"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
