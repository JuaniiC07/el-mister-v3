import { useState, type CSSProperties, type ReactNode } from "react";

export function Card({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={style}
      className={`rounded-[var(--radius-card)] border border-white/5 bg-surface ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="h-4 w-0.5 rounded-full bg-accent" />
      <h2 className="text-xs font-bold uppercase tracking-wider text-faint">{children}</h2>
      {count != null && <span className="font-num text-xs text-faint">({count})</span>}
    </div>
  );
}

export function Badge({
  children,
  tone = "accent",
}: {
  children: ReactNode;
  tone?: "accent" | "muted" | "good" | "warn" | "bad";
}) {
  const tones: Record<string, string> = {
    accent: "bg-accent-soft text-accent",
    muted: "bg-surface3 text-muted",
    good: "bg-good-soft text-good",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

// Escudo del equipo desde el proxy del server (/teams/{teamid}.png, descargado
// del CDN de Sofifa y cacheado). Si no existe, muestra el fallback (iniciales).
export function TeamCrest({
  teamid,
  size = "md",
  fallback,
  className = "",
}: {
  teamid: number | null | undefined;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  fallback: ReactNode;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const sz =
    size === "lg"
      ? "size-10"
      : size === "xl"
        ? "size-14"
        : size === "sm"
          ? "size-5"
          : size === "xs"
            ? "size-4"
            : "size-7";

  if (failed || !teamid || teamid <= 0) {
    if (fallback === undefined || fallback === null) return null;
    return (
      <span
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface3 font-bold text-muted ${sz} ${className}`}
      >
        {fallback || (
          <svg className="size-3/5 text-faint" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z" />
          </svg>
        )}
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface2/60 ${sz} ${className}`}
    >
      <img
        src={`/teams/${teamid}.png`}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain p-0.5"
      />
    </span>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-faint">{label}</div>
      <div className="font-num mt-1 text-2xl font-bold text-text-strong">{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-faint">{sub}</div> : null}
    </div>
  );
}

export function OvrPill({ value, size = "md" }: { value: number | null; size?: "sm" | "md" | "lg" }) {
  if (value == null) return <span className="text-faint">—</span>;
  const sz =
    size === "lg" ? "size-12 text-xl" : size === "sm" ? "size-7 text-xs" : "size-8 text-sm";
  return (
    <span
      className={`font-num inline-flex items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent-2 font-bold text-on-accent shadow-[0_2px_8px_rgba(0,229,255,0.25)] ${sz}`}
    >
      {value}
    </span>
  );
}

export function Bar({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface3">
      <div
        className="bar-shimmer bar-fill-anim h-full rounded-full"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function formatMoney(v: number | null | undefined): string {
  if (v == null) return "—";
  if (v >= 1_000_000_000) return `€${(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) return `€${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `€${(v / 1_000).toFixed(0)}K`;
  return `€${v}`;
}

// Miniface del jugador desde el bridge (/faces/p<playerid>.png). Si el PNG no
// existe aun (capture pendiente) o falla, muestra el fallback dado.
export function PlayerFace({
  playerid,
  size = "md",
  fallback,
  className = "",
}: {
  playerid: number;
  size?: "sm" | "md" | "lg" | "xl";
  fallback: ReactNode;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const sz =
    size === "lg"
      ? "size-12 text-lg"
      : size === "xl"
        ? "size-20 text-xl"
        : size === "sm"
          ? "size-8 text-xs"
          : "size-10 text-sm";

  if (failed || playerid <= 0) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface2 font-bold text-muted ${sz} ${className}`}
      >
        {fallback}
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full bg-surface2 ${sz} ${className}`}
    >
      <img
        src={`/faces/p${playerid}.png`}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover"
      />
    </div>
  );
}

// Bandera de nacionalidad desde el proxy del bridge (/flags/{iso}.png).
// Feedback compacto de una acción de escritura encolada vía /api/commands.
// kind "ok" verde / "error" rojo / "busy" acento con spinner.
export function CmdFeedback({
  kind,
  text,
  className = "",
}: {
  kind: "idle" | "busy" | "ok" | "error";
  text: string;
  className?: string;
}) {
  if (kind === "idle" || !text) return null;
  const styles: Record<string, string> = {
    ok: "border-good/30 bg-good-soft text-good",
    error: "border-bad/30 bg-bad-soft text-bad",
    busy: "border-accent/30 bg-accent-soft text-accent",
  };
  return (
    <div
      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${styles[kind]} ${className}`}
    >
      {kind === "busy" && (
        <span className="size-2.5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      )}
      <span>{text}</span>
    </div>
  );
}

// code es el iso2 de flagcdn (p.ej. "es", "gb-eng"). Muestra un rectángulo
// de reserva mientras carga o si falla.
export function NationFlag({
  code,
  size = "sm",
  className = "",
}: {
  code: string | null | undefined;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const sz =
    size === "md" ? "h-4 w-6" : size === "sm" ? "h-3 w-[18px]" : "h-2.5 w-4";
  if (!code || failed) {
    return (
      <span
        className={`inline-block shrink-0 rounded-[2px] border border-white/10 bg-surface2 ${sz} ${className}`}
      />
    );
  }
  return (
    <img
      src={`/flags/${code}.png`}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`inline-block shrink-0 rounded-[2px] object-cover shadow-sm ${sz} ${className}`}
    />
  );
}
