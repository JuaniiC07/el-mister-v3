import { useEffect, useReducer } from "react";

export interface DumpEvent {
  saveUid: string;
  players: number;
  fixtures: number;
  stats: number;
  timestamp: string;
}

interface LiveState {
  connected: boolean;
  lastDump: DumpEvent | null;
}

const state: LiveState = { connected: false, lastDump: null };
const listeners = new Set<() => void>();
let socket: WebSocket | null = null;

function emit(): void {
  for (const fn of listeners) fn();
}

function connect(): void {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws`);

  ws.onopen = () => {
    state.connected = true;
    emit();
  };
  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(String(e.data));
      if (msg?.event === "dump" && msg?.data) {
        state.lastDump = msg.data as DumpEvent;
        emit();
      }
    } catch {
      /* ignore malformed */
    }
  };
  ws.onclose = () => {
    state.connected = false;
    emit();
    socket = null;
    setTimeout(connect, 3000);
  };
  ws.onerror = () => ws.close();
  socket = ws;
}

/** Devuelve el estado de sincronización en vivo con el server (WS singleton). */
export function useLiveSync(): LiveState {
  const [, force] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    connect();
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, []);

  return state;
}
