// Rueda de prensa de la nueva carrera. Cada pregunta ofrece opciones con
// efectos en la confianza de la directiva y la moral del equipo.

export interface PressOption {
  label: string;
  board: number; // delta a board_confidence (-20..+20)
  morale: number; // delta a team_morale (-20..+20)
  note: string; // feedback breve mostrado al elegir
}

export interface PressQuestion {
  id: string;
  context: string;
  question: string;
  options: PressOption[];
}

export const PRESS_QUESTIONS: PressQuestion[] = [
  {
    id: "objectives",
    context: "Tu primera comparecencia como técnico. Los periodistas quieren saber cómo afrontas los objetivos que acaba de marcar la directiva.",
    question: "La junta ha fijado el objetivo de temporada. ¿Cómo lo vendes a los medios?",
    options: [
      {
        label: "Lo asumo sin miedo y prometo darlo todo.",
        board: 8,
        morale: 4,
        note: "La directiva aplaude tu compromiso. El vestuario nota tu firmeza.",
      },
      {
        label: "Lo rebajo: los objetivos son ambiciosos y habrá baches.",
        board: -6,
        morale: 3,
        note: "Proteges al vestuario, pero la junta frunce el ceño ante el pesimismo.",
      },
      {
        label: "Me desmarco: prefiero centrarme partido a partido.",
        board: -2,
        morale: 6,
        note: "El vestuario valora tu calma. La directiva se mantiene a la expectativa.",
      },
    ],
  },
  {
    id: "captain",
    context: "En el entrenamiento abierto de la semana, un capitán consagrado reclama minutos en el once titular.",
    question: "¿Cómo respondes a las preguntas sobre el capitán y su rol?",
    options: [
      {
        label: "Le doy mi apoyo público incondicional.",
        board: 2,
        morale: 8,
        note: "El grupo se une alrededor del capitán. El vestuario respira tranquilo.",
      },
      {
        label: "Dejo claro que nadie tiene el puesto asegurado.",
        board: 6,
        morale: -4,
        note: "La directiva aprecia tu mano dura. Algunos pesos pesados lo toman a pecho.",
      },
      {
        label: "Espero a hablar con él a puerta cerrada.",
        board: 3,
        morale: 3,
        note: "Gestionas el asunto con discreción. Nadie sale escaldado.",
      },
    ],
  },
  {
    id: "signing",
    context: "El mercado de fichajes está en marcha y los rumores ligan a la estrella del club con un gigante europeo.",
    question: "¿Qué mensaje lanzas sobre el futuro de tu mejor jugador?",
    options: [
      {
        label: "Es intransferible, es el corazón del proyecto.",
        board: 7,
        morale: 7,
        note: "El jugador y el vestuario se sienten valorados. La junta sonríe: sube el valor del club.",
      },
      {
        label: "Todo tiene su precio, pero no estamos buscando vender.",
        board: -4,
        morale: -5,
        note: "La sinceridad sienta mal. El jugador empieza a escuchar ofertas.",
      },
      {
        label: "No comento rumores; solo hablo de lo que controlo.",
        board: 2,
        morale: 1,
        note: "Evitas el ruido. La situación queda en tierra de nadie.",
      },
    ],
  },
  {
    id: "rival",
    context: "El derbi se acerca y un rival histórico ha lanzado un dardo provocador a la afición en rueda de prensa.",
    question: "Un periodista te pide réplica para el derbi. ¿Qué haces?",
    options: [
      {
        label: "Respondo con respeto, pero firme: hablaremos sobre el césped.",
        board: 5,
        morale: 6,
        note: "La afición enloquece. El vestuario sale motivado a muerte.",
      },
      {
        label: "Ignoro la provocación por completo.",
        board: 4,
        morale: -1,
        note: "Profesional y frío. El equipo se centra, aunque sin chispa.",
      },
      {
        label: "Le devuelvo el golpe en tono de broma.",
        board: -3,
        morale: 4,
        note: "El vestuario se ríe, pero la directiva prefiere sobriedad.",
      },
    ],
  },
  {
    id: "fan",
    context: "La afición organiza una peña para pedir más minutos a la cantera, hartos de ver talento en el banquillo.",
    question: "La presión social es real. ¿Cómo lo gestionas en público?",
    options: [
      {
        label: "Prometo integrar a dos canteranos en la rotación.",
        board: 3,
        morale: 6,
        note: "Los jóvenes se sienten importantes. La afición respalda la decisión.",
      },
      {
        label: "Defiendo a los titulares: la cantera esperará su turno.",
        board: 4,
        morale: -4,
        note: "La directiva respeta tu jerarquía, pero la grada se impacienta.",
      },
      {
        label: "Llamo a la calma: el rendimiento manda y los chicos tendrán su momento.",
        board: 1,
        morale: 3,
        note: "Mensaje equilibrado. Todo queda en manos de los resultados.",
      },
    ],
  },
  {
    id: "finish",
    context: "Antes de despedirte, un periodista del club quiere una última valoración para cerrar la rueda de prensa.",
    question: "¿Cómo resumirías tu filosofía en una sola idea?",
    options: [
      {
        label: "Ganar, y ganar con un estilo que la afición disfrute.",
        board: 6,
        morale: 5,
        note: "La directiva y el vestuario compran tu discurso. Empiezas con el pie derecho.",
      },
      {
        label: "Trabajo duro y humildad: los títulos llegan solos.",
        board: 3,
        morale: 3,
        note: "Un mensaje seguro que asienta el proyecto.",
      },
      {
        label: "Los resultados hablarán por mí.",
        board: 2,
        morale: 1,
        note: "Corto y al pie. Sin demasiada emoción, pero sin promesas vacías.",
      },
    ],
  },
];
