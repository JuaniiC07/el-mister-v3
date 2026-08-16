import { BrowserRouter, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Home from "./screens/Home";
import Menu from "./screens/Menu";
import NewCareer from "./screens/NewCareer";
import Squad from "./screens/Squad";
import PlayerProfile from "./screens/PlayerProfile";
import Market from "./screens/Market";
import Youth from "./screens/Youth";
import Scouting from "./screens/Scouting";
import Club from "./screens/Club";
import Inbox from "./screens/Inbox";
import Standings from "./screens/Standings";
import CommandCenter from "./screens/CommandCenter";
import Formacion from "./screens/Formacion";
import Training from "./screens/Training";
import Calendar from "./screens/Calendar";
import { ThemeProvider } from "./theme/ThemeContext";
import { AppLogo } from "./components/AppLogo";
import {
  IconCalendar,
  IconExit,
  IconFormation,
  IconGlobe,
  IconHome,
  IconInbox,
  IconShield,
  IconSync,
  IconTable,
  IconTraining,
  IconTransfer,
  IconUsers,
  IconYouth,
} from "./components/icons";

const NAV = [
  { to: "/home", label: "Home", icon: IconHome, end: true },
  { to: "/club", label: "Club", icon: IconShield },
  { to: "/squad", label: "Plantel", icon: IconUsers },
  { to: "/player/:id", label: "Jugador", icon: IconShield, hidden: true },
  { to: "/formacion", label: "Formación", icon: IconFormation },
  { to: "/training", label: "Entrenamiento", icon: IconTraining },
  { to: "/calendar", label: "Calendario", icon: IconCalendar },
  { to: "/market", label: "Fichajes", icon: IconTransfer },
  { to: "/standings", label: "Posiciones", icon: IconTable },
  { to: "/academy", label: "Ojeadores", icon: IconGlobe },
  { to: "/youth", label: "Academia", icon: IconYouth },
  { to: "/inbox", label: "Inbox", icon: IconInbox },
  { to: "/commands", label: "Comandos", icon: IconSync, end: true },
];

function Sidebar() {
  const navigate = useNavigate();
  return (
    <aside className="sticky top-0 z-20 flex h-screen w-[52px] shrink-0 flex-col items-center border-r border-white/5 bg-sidebar-bg py-3">
      <button
        onClick={() => navigate("/")}
        title="Menú principal (El Mister)"
        className="group mb-4 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg transition hover:scale-105"
      >
        <AppLogo className="size-full" imgClassName="scale-[1.35]" />
      </button>

      <nav className="flex flex-1 flex-col items-center gap-1">
        {NAV.filter((n) => !n.hidden).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={item.label}
            className={({ isActive }) =>
              `relative flex size-10 items-center justify-center rounded-lg transition-all duration-200 ${
                isActive
                  ? "bg-sidebar-active-bg text-sidebar-active-text"
                  : "text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-text-strong"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute -left-[1px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent" />
                )}
                <item.icon className="size-5" />
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-2">
        <button
          onClick={() => navigate("/")}
          title="Salir al Menú Principal"
          className="flex size-9 items-center justify-center rounded-lg border border-white/5 bg-surface2 text-faint transition hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
        >
          <IconExit className="size-4.5" />
        </button>
      </div>
    </aside>
  );
}

import { TopBar } from "./components/TopBar";
import { SimulationProvider } from "./context/SimulationContext";

function Shell() {
  const location = useLocation();
  const isMainMenu = location.pathname === "/";

  if (isMainMenu) {
    return (
      <div className="relative min-h-screen w-full bg-[#070b14] text-text">
        <Menu />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen bg-[#070b14] text-text">
      {/* Stadium Background Atmosphere */}
      <div
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/stadium_bg.jpg')" }}
      />
      <div className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-t from-[#060a14] via-[#080d19]/80 to-[#0b1220]/90" />

      {/* Main App Content */}
      <div className="relative z-10 flex min-h-screen w-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main
            key={location.pathname}
            className="animate-fade-up mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 py-6"
          >
            <Routes>
              <Route path="/" element={<Menu />} />
              <Route path="/home" element={<Home />} />
              <Route path="/new/:uid" element={<NewCareer />} />
              <Route path="/squad" element={<Squad />} />
              <Route path="/player/:id" element={<PlayerProfile />} />
              <Route path="/formacion" element={<Formacion />} />
              <Route path="/training" element={<Training />} />
              <Route path="/calendar" element={<Calendar />} />
              <Route path="/market" element={<Market />} />
              <Route path="/standings" element={<Standings />} />
              <Route path="/academy" element={<Scouting />} />
              <Route path="/youth" element={<Youth />} />
              <Route path="/scouting" element={<Scouting />} />
              <Route path="/club" element={<Club />} />
              <Route path="/boardroom" element={<Club />} />
              <Route path="/inbox" element={<Inbox />} />
              <Route path="/commands" element={<CommandCenter />} />
            </Routes>
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <SimulationProvider>
          <Shell />
        </SimulationProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

