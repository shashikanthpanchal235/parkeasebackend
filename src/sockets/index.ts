import { Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";

let io: SocketIOServer | null = null;

export function initSocket(httpServer: HttpServer, allowedOrigins: string[]): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    socket.on("lot:join", (lotId: string) => {
      if (typeof lotId === "string" && lotId.trim()) {
        socket.join(`lot:${lotId.trim()}`);
      }
    });

    socket.on("lot:leave", (lotId: string) => {
      if (typeof lotId === "string" && lotId.trim()) {
        socket.leave(`lot:${lotId.trim()}`);
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitSlotUpdate(
  lotId: string,
  payload: {
    slotId: string;
    floor?: string;
    slotCode?: string;
    status: "available" | "booked" | "held" | "blocked";
    userId?: string;
  },
): void {
  if (!io) return;
  io.to(`lot:${lotId}`).emit("slot:updated", {
    lotId,
    ...payload,
    timestamp: new Date().toISOString(),
  });
}
