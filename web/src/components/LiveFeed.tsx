import { useState, useMemo } from "react";
import { TeamCrest } from "./ui";

export interface FeedPost {
  id: string;
  author: string;
  handle: string;
  avatarUrl?: string;
  verified?: boolean;
  type: "transfer" | "media" | "fan" | "player" | "injury";
  text: string;
  playerImage?: string;
  teamId?: number;
  playerOvr?: number;
  playerName?: string;
  likes: number;
  comments: number;
  retweets: number;
  time: string;
}

interface LiveFeedProps {
  gameDate?: string;
  clubName?: string;
  teamId?: number;
  rivalName?: string;
  rivalId?: number;
  compName?: string;
  className?: string;
}

export function LiveFeed({
  gameDate = "2025-07-29",
  clubName = "Mi Club",
  teamId = 1853,
  rivalName = "Bari",
  rivalId = 1848,
  compName = "Liga",
  className = "",
}: LiveFeedProps) {
  const [activeFilter, setActiveFilter] = useState<"all" | "fans" | "media" | "players">("all");
  const [likedPosts, setLikedPosts] = useState<Record<string, boolean>>({});
  const [customLikes, setCustomLikes] = useState<Record<string, number>>({});

  // Dynamic daily generated posts based on date and clubs
  const posts = useMemo(() => {
    const seed = (gameDate.split("-").map(Number).reduce((a, b) => a + b, 0)) + (teamId || 1);

    const generated: FeedPost[] = [
      {
        id: "fab-1",
        author: "Fabrizio Romano",
        handle: "@FabrizioRomano",
        avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
        verified: true,
        type: "transfer",
        text: `HERE WE GO! Transfer confirmed between European clubs. Farul Constanța have completed the signing of Henrique Menke from Como for €1.0M. Contract signed until 2029.`,
        playerName: "Henrique Menke",
        playerImage: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&auto=format&fit=crop&q=80",
        likes: 55300 + (seed % 1200),
        retweets: 9400 + (seed % 400),
        comments: 1840,
        time: "AHORA",
      },
      {
        id: "ornstein-1",
        author: "David Ornstein",
        handle: "@David_Ornstein",
        avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80",
        verified: true,
        type: "media",
        text: `🚨 Exclusive: ${clubName} closing in on contract renewal terms with key starting midfielder. Final green light expected this week before matchday.`,
        teamId: teamId,
        likes: 18400 + (seed % 800),
        retweets: 2100 + (seed % 300),
        comments: 630,
        time: "HACE 15M",
      },
      {
        id: "transfers-live-1",
        author: "Transfer News Live",
        handle: "@TransferNewsLive",
        avatarUrl: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&auto=format&fit=crop&q=80",
        verified: true,
        type: "transfer",
        text: `Atalanta and Villarreal reached verbal agreement on personal terms for €18M deal. Medicals scheduled in Milan.`,
        playerName: "Jérémy Boga",
        playerImage: "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80",
        likes: 12100 + (seed % 600),
        retweets: 1540,
        comments: 420,
        time: "HACE 1H",
      },
      {
        id: "fan-1",
        author: `Curva ${clubName}`,
        handle: `@Curva_${clubName.replace(/\s+/g, "")}`,
        verified: false,
        type: "fan",
        text: `¡Día de partido clave hoy contra ${rivalName}! El mister ha preparado bien la semana. Todos juntos al estadio a alentar 🏟️🔥 #Vamos${clubName.replace(/\s+/g, "")}`,
        likes: 8900 + (seed % 500),
        retweets: 980,
        comments: 310,
        time: "HACE 2H",
      },
      {
        id: "player-1",
        author: "Capitán del Club",
        handle: `@Capitan_${clubName.slice(0, 4)}`,
        avatarUrl: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&auto=format&fit=crop&q=80",
        verified: true,
        type: "player",
        text: `Máxima concentración para lo que viene. El vestuario está unido y listo para dejarlo todo en la cancha. ⚽💪`,
        likes: 24500 + (seed % 900),
        retweets: 3100,
        comments: 890,
        time: "HACE 3H",
      },
      {
        id: "sky-1",
        author: "Sky Sports Football",
        handle: "@SkySportsNews",
        avatarUrl: "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=100&auto=format&fit=crop&q=80",
        verified: true,
        type: "media",
        text: `Medical update: ${rivalName} recover key center-back ahead of clash against ${clubName}. Full squad reported fit for travel.`,
        teamId: rivalId,
        likes: 7300,
        retweets: 620,
        comments: 180,
        time: "HACE 5H",
      },
    ];

    return generated;
  }, [gameDate, clubName, teamId, rivalName, rivalId]);

  const filteredPosts = useMemo(() => {
    if (activeFilter === "fans") return posts.filter((p) => p.type === "fan");
    if (activeFilter === "media") return posts.filter((p) => p.type === "media" || p.type === "transfer");
    if (activeFilter === "players") return posts.filter((p) => p.type === "player");
    return posts;
  }, [posts, activeFilter]);

  const toggleLike = (id: string, initialLikes: number) => {
    setLikedPosts((prev) => {
      const next = !prev[id];
      setCustomLikes((cl) => ({
        ...cl,
        [id]: (cl[id] || initialLikes) + (next ? 1 : -1),
      }));
      return { ...prev, [id]: next };
    });
  };

  const trendingHashtag = `#${clubName.replace(/\s+/g, "")}${rivalName.replace(/\s+/g, "")}`;

  return (
    <div
      className={`flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0b1220]/95 via-[#080d19]/95 to-[#060a14]/98 backdrop-blur-xl shadow-2xl ${className}`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-black uppercase tracking-wider text-white">THE FEED</h3>
          <span className="flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-rose-400 border border-rose-500/30 animate-pulse">
            <span className="size-1.5 rounded-full bg-rose-400" />
            LIVE
          </span>
        </div>
        <div className="flex items-center gap-1 text-[10px] font-mono text-faint font-semibold">
          <span>RS: ↑ ↓</span>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 border-b border-white/5 px-3 py-2 bg-black/20">
        {(
          [
            { id: "all", label: "All" },
            { id: "fans", label: "Fans" },
            { id: "media", label: "Media" },
            { id: "players", label: "Players" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveFilter(t.id)}
            className={`rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider transition-all duration-200 ${
              activeFilter === t.id
                ? "bg-cyan-400 text-black shadow-[0_0_12px_rgba(6,182,212,0.4)]"
                : "text-muted hover:bg-white/5 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Posts Stream */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/5 p-2 space-y-2">
        {/* Trending in City / Matchday Box (Exact FC 26 Replica) */}
        <div className="rounded-xl border border-cyan-500/20 bg-gradient-to-r from-cyan-950/40 via-blue-950/30 to-transparent p-3.5 shadow-lg">
          <div className="text-[9px] font-black uppercase tracking-widest text-cyan-400">
            TRENDING IN YOUR CITY
          </div>
          <div className="mt-0.5 text-sm font-black text-white tracking-wide">
            {trendingHashtag}
          </div>
          <div className="mt-0.5 text-[10px] text-faint">
            12.4K posts · {compName.toUpperCase()}
          </div>
        </div>

        {/* Post Items */}
        {filteredPosts.map((post) => {
          const isLiked = !!likedPosts[post.id];
          const displayLikes = customLikes[post.id] ?? post.likes;

          return (
            <div
              key={post.id}
              className="rounded-xl border border-white/5 bg-white/[0.015] p-3.5 transition-all hover:bg-white/[0.035] hover:border-white/10"
            >
              {/* Post Header: Avatar, Name, Handle, Time */}
              <div className="flex items-start gap-2.5">
                <div className="relative size-8 shrink-0 overflow-hidden rounded-full border border-white/15 bg-white/10">
                  {post.avatarUrl ? (
                    <img src={post.avatarUrl} alt={post.author} className="size-full object-cover" />
                  ) : post.teamId ? (
                    <div className="flex size-full items-center justify-center p-1">
                      <TeamCrest teamid={post.teamId} size="sm" fallback="" />
                    </div>
                  ) : (
                    <div className="flex size-full items-center justify-center text-[10px] font-black text-cyan-300">
                      {post.author.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-black text-white truncate max-w-[130px]">
                      {post.author}
                    </span>
                    {post.verified && (
                      <span className="flex size-3.5 items-center justify-center rounded-full bg-cyan-400 text-[8px] font-bold text-black">
                        ✓
                      </span>
                    )}
                    <span className="text-[10px] text-faint truncate max-w-[90px]">
                      {post.handle}
                    </span>
                    <span className="ml-auto text-[9px] font-semibold text-faint">
                      {post.time}
                    </span>
                  </div>

                  {/* Post Text */}
                  <p className="mt-1.5 text-xs text-slate-200 leading-relaxed font-normal">
                    {post.text}
                  </p>

                  {/* Optional Rich Media Card (FC 26 Player Face & Graphic) */}
                  {post.playerImage && (
                    <div className="mt-2.5 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-[#0e1628] to-[#080d19] p-2.5 shadow-md">
                      <div className="relative flex items-center justify-center h-36 w-full rounded-lg bg-black/40 overflow-hidden">
                        <img
                          src={post.playerImage}
                          alt={post.playerName || "Player"}
                          className="h-full object-cover opacity-90 transition-transform duration-300 hover:scale-105"
                        />
                        {post.playerName && (
                          <div className="absolute bottom-2 left-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-black uppercase text-cyan-300 backdrop-blur-sm border border-white/10">
                            {post.playerName}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Social Interactions Bar (Likes, Retweets, Comments) */}
                  <div className="mt-3 flex items-center gap-5 text-[10px] text-faint">
                    <button
                      onClick={() => toggleLike(post.id, post.likes)}
                      className={`flex items-center gap-1.5 transition ${
                        isLiked ? "text-rose-400 font-bold" : "hover:text-rose-400"
                      }`}
                    >
                      <span>{isLiked ? "❤️" : "🤍"}</span>
                      <span>{formatNumber(displayLikes)}</span>
                    </button>

                    <span className="flex items-center gap-1 text-faint hover:text-cyan-300 transition cursor-pointer">
                      <span>🔁</span>
                      <span>{formatNumber(post.retweets)}</span>
                    </span>

                    <span className="flex items-center gap-1 text-faint hover:text-cyan-300 transition cursor-pointer">
                      <span>💬</span>
                      <span>{formatNumber(post.comments)}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}
