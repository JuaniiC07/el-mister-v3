import { TeamCrest } from "./ui";

export function LoanBadge({
  direction,
  teamId,
  teamName,
  className = "",
}: {
  direction: "in" | "out";
  teamId?: number | null;
  teamName?: string | null;
  className?: string;
}) {
  const isIn = direction === "in";
  const title = isIn
    ? `Cedido desde ${teamName || "otro club"}`
    : `Cedido en ${teamName || "otro club"}`;

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide border shadow-sm transition-colors ${
        isIn
          ? "bg-cyan-950/40 border-cyan-500/30 text-cyan-300 hover:border-cyan-500/50"
          : "bg-amber-950/40 border-amber-500/30 text-amber-300 hover:border-amber-500/50"
      } ${className}`}
      title={title}
    >
      {/* Direction Arrow & Crest */}
      {isIn ? (
        <>
          {/* Arrow pointing LEFT (incoming into our squad) */}
          <svg
            className="size-3 text-cyan-400 shrink-0"
            viewBox="0 0 20 16"
            fill="currentColor"
          >
            {/* Incoming: arrow head on left pointing in + vertical stripes on right */}
            <path d="M7 3.5L2 8l5 4.5V9.5H12V6.5H7V3.5z M14 3h2v10h-2V3z M17.5 3h1.5v10h-1.5V3z" />
          </svg>

          {/* Origin Club Crest */}
          {teamId && teamId > 0 ? (
            <TeamCrest teamid={teamId} size="xs" fallback="" className="shrink-0" />
          ) : null}
        </>
      ) : (
        <>
          {/* Arrow pointing RIGHT directly towards the destination club crest */}
          <svg
            className="size-3 text-amber-400 shrink-0"
            viewBox="0 0 20 16"
            fill="currentColor"
          >
            {/* Outgoing: vertical stripes on left + arrow head pointing right at crest */}
            <path d="M1 3h1.5v10H1V3z M4 3h2v10H4V3z M13 3.5l5 4.5-5 4.5V9.5H8V6.5h5V3.5z" />
          </svg>

          {/* Destination Club Crest that the arrow points directly at */}
          {teamId && teamId > 0 ? (
            <TeamCrest teamid={teamId} size="xs" fallback="" className="shrink-0" />
          ) : null}
        </>
      )}

      {/* Club Name or Fallback label */}
      <span className="font-medium truncate max-w-[100px]">
        {teamName || (isIn ? "Cedido IN" : "Cedido")}
      </span>
    </div>
  );
}

