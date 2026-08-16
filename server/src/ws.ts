import { WebSocketServer, type WebSocket } from "ws";
import type { Server } from "node:http";

type Handler = (data: unknown) => void;

export class WsHub {
  private wss: WebSocketServer;
  private clients = new Set<WebSocket>();
  private handlers = new Map<string, Handler[]>();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ server, path: "/ws" });
    this.wss.on("connection", (socket) => {
      this.clients.add(socket);
      socket.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg?.event) {
            for (const h of this.handlers.get(msg.event) ?? []) h(msg.data);
          }
        } catch {
          /* ignore malformed */
        }
      });
      socket.on("close", () => this.clients.delete(socket));
    });
  }

  on(event: string, fn: Handler): void {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event)!.push(fn);
  }

  broadcast(event: string, data: unknown): void {
    const msg = JSON.stringify({ event, data });
    for (const client of this.clients) {
      if (client.readyState === client.OPEN) client.send(msg);
    }
  }
}
