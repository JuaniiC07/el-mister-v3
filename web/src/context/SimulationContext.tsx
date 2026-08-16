import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api, simulateDays, type SimRes, type CareerDetail, type EventsRes } from "../api/client";
import { useLiveSync } from "../api/live";

export interface InterruptionAlert {
  title: string;
  description: string;
  route: string;
  reason: string;
  date: string;
  eventId?: string;
}

interface SimulationContextType {
  isSimulating: boolean;
  gameDate: string;
  formattedDate: { dateStr: string; dayOfWeek: string; timeStr: string };
  career: CareerDetail | null;
  unreadEventsCount: number;
  activeAlert: InterruptionAlert | null;
  nextMatchInfo: { rival: string; date: string; daysLeft: number; isHome: boolean } | null;
  startSimulation: (mode?: "continuous" | "to_next_match" | "single_day") => Promise<void>;
  pauseSimulation: () => void;
  dismissAlert: () => void;
  refreshCareer: () => Promise<void>;
}

const SimulationContext = createContext<SimulationContextType | null>(null);

const DAYS_ES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DAYS_SHORT_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function parseGameDate(s: string | null | undefined): Date {
  if (!s) return new Date();
  const iso = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3], 12, 0);
  const compact = String(s).match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return new Date(+compact[1], +compact[2] - 1, +compact[3], 12, 0);
  return new Date();
}

export function SimulationProvider({ children }: { children: ReactNode }) {
  const [isSimulating, setIsSimulating] = useState(false);
  const [career, setCareer] = useState<CareerDetail | null>(null);
  const [gameDate, setGameDate] = useState<string>("2025-08-16");
  const [unreadEventsCount, setUnreadEventsCount] = useState<number>(0);
  const [activeAlert, setActiveAlert] = useState<InterruptionAlert | null>(null);
  const [nextMatchInfo, setNextMatchInfo] = useState<{ rival: string; date: string; daysLeft: number; isHome: boolean } | null>(null);

  const isSimulatingRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();
  const live = useLiveSync();

  const refreshCareer = async () => {
    try {
      const res = await api<{ career: CareerDetail | null }>("/careers/active");
      if (res.career) {
        setCareer(res.career);
        if (res.career.game_date) {
          setGameDate(res.career.game_date);
        }
      }
    } catch {
      /* ignore */
    }
  };

  const refreshEvents = async () => {
    try {
      const res = await api<EventsRes>("/events");
      const openCount = res.events.filter((e) => e.status === "open").length;
      setUnreadEventsCount(openCount);
    } catch {
      /* ignore */
    }
  };

  const refreshFixtures = async () => {
    try {
      const res = await api<{
        fixtures: Array<{
          date: string;
          home_team: string;
          away_team: string;
          home_team_id: number;
          away_team_id: number;
          completed: number;
        }>;
      }>("/fixtures");

      const uncompleted = res.fixtures.filter((f) => !f.completed);
      if (uncompleted.length > 0 && career?.game_date) {
        const next = uncompleted[0];
        const curD = parseGameDate(career.game_date).getTime();
        const fixD = parseGameDate(next.date).getTime();
        const daysLeft = Math.max(0, Math.round((fixD - curD) / 86_400_000));
        const clubName = career.club_name ?? "";
        const isHome = clubName ? next.home_team.toLowerCase().includes(clubName.toLowerCase()) : false;
        setNextMatchInfo({
          rival: isHome ? next.away_team : next.home_team,
          date: next.date,
          daysLeft,
          isHome,
        });
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    refreshCareer();
    refreshEvents();
    refreshFixtures();
  }, []);

  useEffect(() => {
    refreshFixtures();
  }, [career?.game_date, career?.club_name]);

  useEffect(() => {
    if (live.lastDump) {
      refreshCareer();
      refreshEvents();
      refreshFixtures();
    }
  }, [live.lastDump]);

  // Formato de fecha para el TopBar al estilo Football Manager
  const parsedDate = parseGameDate(gameDate);
  const formattedDate = {
    dateStr: `${parsedDate.getDate()} ${MONTHS_ES[parsedDate.getMonth()]} ${parsedDate.getFullYear()}`,
    dayOfWeek: DAYS_ES[parsedDate.getDay()],
    timeStr: `${DAYS_SHORT_ES[parsedDate.getDay()]} 12:00`,
  };

  const pauseSimulation = () => {
    isSimulatingRef.current = false;
    setIsSimulating(false);
  };

  const dismissAlert = () => {
    setActiveAlert(null);
  };

  /**
   * Bucle de simulación día a día (Day-by-Day Stepping Loop).
   * Avanza 1 día en cada iteración con un retardo visual elegante para que el
   * mánager observe el calendario correr. Si ocurre cualquier evento de interés
   * (ofertas, ojeadores, junta, vestuario, cantera, o día de partido),
   * el bucle se detiene inmediatamente y navega a la pantalla correspondiente.
   */
  const startSimulation = async (mode: "continuous" | "to_next_match" | "single_day" = "continuous") => {
    if (isSimulatingRef.current) {
      pauseSimulation();
      return;
    }

    isSimulatingRef.current = true;
    setIsSimulating(true);
    setActiveAlert(null);

    const maxSteps = mode === "single_day" ? 1 : 90;

    for (let step = 0; step < maxSteps; step++) {
      if (!isSimulatingRef.current) break;

      try {
        // Ejecutar simulación de 1 día con comprobación de eventos
        const res: SimRes = await simulateDays({
          days: 1,
          stop_at_events: true,
          stop_at_match: true,
        });

        if (res.to) {
          setGameDate(res.to);
        }

        await refreshCareer();
        await refreshEvents();
        await refreshFixtures();

        // 1. Si ocurrió una interrupción por evento o día de partido
        if (res.interrupted || res.reachedMatch) {
          pauseSimulation();

          const alertData: InterruptionAlert = {
            title: res.interruptTitle || (res.reachedMatch ? "¡Día de Partido Oficial!" : "Novedad en la Gestión"),
            description: res.interruptDescription || (res.reachedMatch ? "El equipo tiene un partido oficial hoy." : "Se ha producido un evento que requiere tu atención."),
            route: res.targetRoute || (res.reachedMatch ? "/formacion" : "/inbox"),
            reason: res.interruptReason || (res.reachedMatch ? "match" : "event"),
            date: res.to || gameDate,
            eventId: res.interruptedEventId,
          };

          setActiveAlert(alertData);

          // Redirigir automáticamente a la pantalla donde surgió la situación
          if (alertData.route && location.pathname !== alertData.route) {
            navigate(alertData.route);
          }
          break;
        }

        // 2. Si el modo era solo avanzar 1 día, finalizar aquí
        if (mode === "single_day") {
          pauseSimulation();
          break;
        }

        // 3. Pequeño retardo visual (380ms) para observar el paso del calendario
        await new Promise((resolve) => setTimeout(resolve, 380));
      } catch (err) {
        console.error("Error durante la simulación:", err);
        pauseSimulation();
        break;
      }
    }

    pauseSimulation();
  };

  return (
    <SimulationContext.Provider
      value={{
        isSimulating,
        gameDate,
        formattedDate,
        career,
        unreadEventsCount,
        activeAlert,
        nextMatchInfo,
        startSimulation,
        pauseSimulation,
        dismissAlert,
        refreshCareer,
      }}
    >
      {children}
    </SimulationContext.Provider>
  );
}

export function useSimulation() {
  const context = useContext(SimulationContext);
  if (!context) {
    throw new Error("useSimulation debe utilizarse dentro de un SimulationProvider");
  }
  return context;
}
