import { useState, type FC } from "react";
import { TeamCrest } from "./ui";

export interface KitVisualizerProps {
  type: "home" | "away" | "third";
  imageUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  pattern?: "solid" | "stripes" | "hoops" | "sash" | "halves" | "sleeves-contrast" | "chest-band" | "quarters";
  sponsorText?: string;
  supplier?: "adidas" | "nike" | "puma" | "kappa" | "castore" | "macron" | "umbro" | "hummel" | "joma" | "new balance" | "other" | string;
  details?: string;
  teamid?: number | null;
  label?: string;
  isActive?: boolean;
  onClick?: () => void;
}

export const KitVisualizer: FC<KitVisualizerProps> = ({
  type,
  imageUrl,
  primaryColor,
  secondaryColor,
  accentColor,
  pattern = "solid",
  sponsorText = "EL MISTER",
  supplier = "adidas",
  details,
  teamid,
  label,
  isActive = false,
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);

  const c1 = primaryColor || (type === "home" ? "#da020e" : type === "away" ? "#101b37" : "#f5f5f0");
  const c2 = secondaryColor || (type === "home" ? "#ffffff" : type === "away" ? "#c5d0e6" : "#da020e");
  const c3 = accentColor || (type === "home" ? "#000000" : type === "away" ? "#da020e" : "#000000");

  const displayLabel = label || (type === "home" ? "Local" : type === "away" ? "Visitante" : "Tercera");

  // Determinar color de contraste para texto y marcas según el color de fondo
  const isLight = (hex: string) => {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return false;
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 150;
  };

  const chestBg = pattern === "chest-band" ? c2 : pattern === "halves" ? c1 : c1;
  const sponsorColor = isLight(chestBg) ? (c1 === "#ffffff" && c2 === "#ffffff" ? "#0f172a" : c3 !== "#ffffff" ? c3 : "#0f172a") : "#ffffff";
  const brandColor = isLight(c1) ? (c3 !== "#ffffff" ? c3 : "#0f172a") : "#ffffff";

  // Identificador único para los elementos SVG
  const uid = `${type}-${pattern}-${c1.replace("#", "")}`;

  return (
    <div
      onClick={onClick}
      className={`group relative flex flex-col items-center justify-between rounded-2xl border p-3.5 transition-all duration-300 cursor-pointer select-none ${
        isActive
          ? "border-accent bg-accent-soft/25 shadow-[0_0_25px_rgba(0,229,255,0.2)] scale-[1.03] ring-1 ring-accent/50"
          : "border-white/10 bg-surface2/60 hover:border-white/20 hover:bg-surface2 hover:scale-[1.01]"
      }`}
    >
      {/* Indicador de equipación activa */}
      {isActive && (
        <span className="absolute top-2 right-2 flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
        </span>
      )}

      {/* 2D / 3D Kit Display Area */}
      <div className="relative flex h-40 w-32 items-center justify-center transition-transform duration-300 group-hover:-translate-y-1">
        {/* Resplandor ambiental de color del club */}
        <div
          className="absolute inset-2 rounded-full blur-xl opacity-35 transition-opacity group-hover:opacity-75"
          style={{ backgroundColor: c1 }}
        />

        {imageUrl && !imgError ? (
          <img
            src={imageUrl}
            alt={displayLabel}
            onError={() => setImgError(true)}
            className="relative z-10 h-full w-full object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.7)]"
          />
        ) : (
          <svg
            viewBox="0 0 180 200"
            className="relative z-10 h-full w-full drop-shadow-[0_14px_22px_rgba(0,0,0,0.75)]"
          >
            <defs>
              {/* Degradados de sombreado e iluminación textil */}
              <linearGradient id={`shading-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(0,0,0,0.35)" />
                <stop offset="15%" stopColor="rgba(0,0,0,0.05)" />
                <stop offset="50%" stopColor="rgba(255,255,255,0.15)" />
                <stop offset="85%" stopColor="rgba(0,0,0,0.05)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.35)" />
              </linearGradient>

              <linearGradient id={`fold-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.2)" />
                <stop offset="30%" stopColor="rgba(0,0,0,0)" />
                <stop offset="80%" stopColor="rgba(0,0,0,0.1)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.4)" />
              </linearGradient>

              {/* Patrón de rayas verticales */}
              <pattern id={`stripes-${uid}`} width="24" height="20" patternUnits="userSpaceOnUse">
                <rect width="12" height="20" fill={c1} />
                <rect x="12" width="12" height="20" fill={c2} />
              </pattern>

              {/* Patrón de rayas horizontales (hoops) */}
              <pattern id={`hoops-${uid}`} width="20" height="24" patternUnits="userSpaceOnUse">
                <rect width="20" height="12" fill={c1} />
                <rect y="12" width="20" height="12" fill={c2} />
              </pattern>

              {/* Clip path para el cuerpo principal de la camiseta */}
              <clipPath id={`body-clip-${uid}`}>
                <path d="M 50 30 C 70 42, 110 42, 130 30 L 140 170 C 140 175, 135 178, 130 178 L 50 178 C 45 178, 40 175, 40 170 Z" />
              </clipPath>
            </defs>

            {/* Sombra de la camiseta */}
            <path
              d="M 50 30 L 10 65 L 30 96 L 50 60 L 50 172 C 50 176, 54 180, 58 180 L 122 180 C 126 180, 130 176, 130 172 L 130 60 L 150 96 L 170 65 L 130 30 Z"
              fill="rgba(0,0,0,0.4)"
              filter="blur(4px)"
              transform="translate(0, 4)"
            />

            {/* MANGA IZQUIERDA (Viewer's left) */}
            <g>
              <path
                d="M 50 30 L 10 65 L 30 96 L 56 58 Z"
                fill={pattern === "sleeves-contrast" ? c2 : c1}
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1"
              />
              {/* Sombreado de manga */}
              <path d="M 50 30 L 10 65 L 30 96 L 56 58 Z" fill="rgba(0,0,0,0.15)" />
              {/* Puño de manga izquierda */}
              <path d="M 10 65 L 30 96 L 26 100 L 6 69 Z" fill={c3} />
              {/* Rayas de hombro si es adidas */}
              {supplier === "adidas" && (
                <g stroke={c2} strokeWidth="1.5" opacity="0.8">
                  <line x1="42" y1="36" x2="20" y2="56" />
                  <line x1="46" y1="39" x2="24" y2="59" />
                  <line x1="50" y1="42" x2="28" y2="62" />
                </g>
              )}
            </g>

            {/* MANGA DERECHA (Viewer's right) */}
            <g>
              <path
                d="M 130 30 L 170 65 L 150 96 L 124 58 Z"
                fill={pattern === "sleeves-contrast" ? c2 : c1}
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1"
              />
              {/* Sombreado de manga */}
              <path d="M 130 30 L 170 65 L 150 96 L 124 58 Z" fill="rgba(0,0,0,0.15)" />
              {/* Puño de manga derecha */}
              <path d="M 170 65 L 150 96 L 154 100 L 174 69 Z" fill={c3} />
              {/* Rayas de hombro si es adidas */}
              {supplier === "adidas" && (
                <g stroke={c2} strokeWidth="1.5" opacity="0.8">
                  <line x1="138" y1="36" x2="160" y2="56" />
                  <line x1="134" y1="39" x2="156" y2="59" />
                  <line x1="130" y1="42" x2="152" y2="62" />
                </g>
              )}
            </g>

            {/* CUERPO PRINCIPAL */}
            <g clipPath={`url(#body-clip-${uid})`}>
              {/* Base según patrón */}
              {pattern === "stripes" ? (
                <rect x="30" y="20" width="120" height="170" fill={`url(#stripes-${uid})`} />
              ) : pattern === "hoops" ? (
                <rect x="30" y="20" width="120" height="170" fill={`url(#hoops-${uid})`} />
              ) : pattern === "halves" ? (
                <g>
                  <rect x="30" y="20" width="60" height="170" fill={c1} />
                  <rect x="90" y="20" width="60" height="170" fill={c2} />
                </g>
              ) : (
                <rect x="30" y="20" width="120" height="170" fill={c1} />
              )}

              {/* Banda Diagonal (SASH) */}
              {pattern === "sash" && (
                <polygon
                  points="140,20 170,20 30,180 0,180"
                  fill={c2}
                  stroke={c3}
                  strokeWidth="1.5"
                />
              )}

              {/* Franja Horizontal en el Pecho (CHEST-BAND - Estilo Boca / PSG / Sampdoria) */}
              {pattern === "chest-band" && (
                <g>
                  <rect x="30" y="85" width="120" height="34" fill={c2} />
                  <line x1="30" y1="85" x2="150" y2="85" stroke={c3} strokeWidth="1.5" />
                  <line x1="30" y1="119" x2="150" y2="119" stroke={c3} strokeWidth="1.5" />
                </g>
              )}

              {/* Costuras de ajuste atlético laterales */}
              <path
                d="M 46 65 Q 52 110 46 175"
                fill="none"
                stroke={c3}
                strokeWidth="1.5"
                opacity="0.6"
              />
              <path
                d="M 134 65 Q 128 110 134 175"
                fill="none"
                stroke={c3}
                strokeWidth="1.5"
                opacity="0.6"
              />

              {/* Luces y sombras de tela 3D */}
              <rect x="30" y="20" width="120" height="170" fill={`url(#shading-${uid})`} />
              <rect x="30" y="20" width="120" height="170" fill={`url(#fold-${uid})`} />
            </g>

            {/* Borde del cuerpo */}
            <path
              d="M 50 30 C 70 42, 110 42, 130 30 L 140 170 C 140 175, 135 178, 130 178 L 50 178 C 45 178, 40 175, 40 170 Z"
              fill="none"
              stroke="rgba(255,255,255,0.2)"
              strokeWidth="1"
            />

            {/* CUELLO DEPORTIVO (V-Neck / Crew) */}
            <g>
              <path
                d="M 68 30 C 78 52, 102 52, 112 30 C 104 38, 76 38, 68 30 Z"
                fill={c3}
                stroke="rgba(255,255,255,0.3)"
                strokeWidth="1"
              />
              <path
                d="M 76 30 C 84 44, 96 44, 104 30 Z"
                fill="rgba(0,0,0,0.6)"
              />
            </g>

            {/* LOGOTIPO DE MARCA TÉCNICA (Pecho derecho) */}
            <g transform="translate(68, 65)">
              {supplier === "nike" ? (
                // Nike Swoosh
                <path
                  d="M -6 0 C -4 4, 2 5, 8 -3 C 5 2, -1 3, -6 0 Z"
                  fill={brandColor}
                />
              ) : supplier === "puma" ? (
                // Puma Cat
                <path
                  d="M -3 -3 L 3 -1 L 5 -4 L 3 2 L -2 4 Z"
                  fill={brandColor}
                />
              ) : (
                // Adidas 3 Bars o marca técnica estándar
                <g fill={brandColor}>
                  <rect x="-6" y="2" width="2.5" height="4" rx="0.5" transform="skewX(-25)" />
                  <rect x="-2" y="-1" width="2.5" height="7" rx="0.5" transform="skewX(-25)" />
                  <rect x="2" y="-4" width="2.5" height="10" rx="0.5" transform="skewX(-25)" />
                </g>
              )}
            </g>

            {/* PATROCINADOR PRINCIPAL EN EL PECHO */}
            {sponsorText && (
              <g transform="translate(90, 104)">
                {/* Fondo suave para legibilidad del sponsor */}
                <rect
                  x="-36"
                  y="-11"
                  width="72"
                  height="18"
                  rx="3"
                  fill="rgba(0,0,0,0.25)"
                />
                <text
                  x="0"
                  y="2"
                  fill={sponsorColor}
                  fontSize="8.5"
                  fontWeight="900"
                  textAnchor="middle"
                  letterSpacing="1.2"
                  fontFamily="system-ui, -apple-system, sans-serif"
                >
                  {sponsorText.toUpperCase()}
                </text>
              </g>
            )}
          </svg>
        )}

        {/* ESCUDO OFICIAL DEL CLUB (Pecho Izquierdo con marco premium) */}
        <div className="absolute top-[48px] right-[24px] z-20 flex size-6 items-center justify-center rounded-full bg-black/50 p-0.5 shadow-[0_2px_8px_rgba(0,0,0,0.8)] border border-white/20">
          <TeamCrest teamid={teamid} size="sm" fallback="⚽" />
        </div>
      </div>

      {/* Etiqueta / Tipo de camiseta */}
      <div className="mt-2 w-full text-center">
        <div
          className={`w-full rounded-lg py-1 text-center text-xs font-bold uppercase tracking-wider transition ${
            isActive
              ? "bg-accent text-on-accent shadow-md ring-1 ring-white/20"
              : type === "home"
                ? "bg-blue-600/30 text-blue-300 border border-blue-500/30"
                : type === "away"
                  ? "bg-slate-200/20 text-slate-200 border border-white/20"
                  : "bg-orange-500/30 text-orange-300 border border-orange-500/30"
          }`}
        >
          {displayLabel}
        </div>
        {details && (
          <p className="mt-1 text-[10px] text-faint truncate max-w-[120px] mx-auto" title={details}>
            {details}
          </p>
        )}
      </div>
    </div>
  );
};
