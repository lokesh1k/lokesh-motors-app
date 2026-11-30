import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { getDb } from '../db/adapter.js';
import {
  authenticateToken,
  extractTokenFromCookieHeader,
  type AuthUser,
} from '../auth/session.js';
import type { StaffPermissions } from '../utils/validation.js';

export type RealtimeEventType =
  | 'connected'
  | 'customer:changed'
  | 'vehicle:changed'
  | 'service:changed'
  | 'invoice:changed'
  | 'payment:changed'
  | 'settings:updated'
  | 'staff:changed'
  | 'auth:permissions-updated'
  | 'auth:revoked'
  | 'backup:restored';

export interface RealtimeMessage {
  type: RealtimeEventType;
  payload?: unknown;
  timestamp: string;
}

interface ConnectedClient {
  ws: WebSocket;
  user: AuthUser;
  sessionId: string;
  isAlive: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ConnectedClient>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', async (req: IncomingMessage, socket, head) => {
      try {
        const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        if (url.pathname !== '/ws') {
          socket.destroy();
          return;
        }

        const cookieToken = extractTokenFromCookieHeader(req.headers.cookie);
        const queryToken = url.searchParams.get('token');
        const token = cookieToken || (queryToken && queryToken.length > 20 ? queryToken : null);

        const db = getDb();
        const auth = await authenticateToken(db, token);
        if (!auth) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }

        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          const client: ConnectedClient = {
            ws,
            user: auth.user,
            sessionId: auth.sessionId,
            isAlive: true,
          };
          this.clients.add(client);

          ws.on('pong', () => {
            client.isAlive = true;
          });

          ws.on('close', () => {
            this.clients.delete(client);
          });

          ws.on('error', () => {
            this.clients.delete(client);
          });

          this.sendToClient(client, {
            type: 'connected',
            payload: { userId: auth.user.id, role: auth.user.role },
            timestamp: new Date().toISOString(),
          });
        });
      } catch {
        socket.destroy();
      }
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }, 25000);
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients) {
      client.ws.terminate();
    }
    this.clients.clear();
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
  }

  private sendToClient(client: ConnectedClient, msg: RealtimeMessage): void {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(msg));
    }
  }

  private hasAnyPermission(user: AuthUser, perms: (keyof StaffPermissions)[]): boolean {
    if (user.role === 'ADMIN') return true;
    return perms.some((p) => Boolean(user.permissions[p]));
  }

  broadcast(
    type: RealtimeEventType,
    payload?: unknown,
    options?: {
      requiredPermissions?: (keyof StaffPermissions)[];
      adminOnly?: boolean;
      targetUserId?: string;
    },
  ): void {
    const msg: RealtimeMessage = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };

    for (const client of this.clients) {
      if (options?.targetUserId && client.user.id !== options.targetUserId) {
        continue;
      }
      if (options?.adminOnly && client.user.role !== 'ADMIN') {
        continue;
      }
      if (
        options?.requiredPermissions &&
        options.requiredPermissions.length > 0 &&
        !this.hasAnyPermission(client.user, options.requiredPermissions)
      ) {
        continue;
      }
      this.sendToClient(client, msg);
    }
  }

  updateConnectedUser(updatedUser: AuthUser): void {
    for (const client of this.clients) {
      if (client.user.id === updatedUser.id) {
        client.user = updatedUser;
        this.sendToClient(client, {
          type: 'auth:permissions-updated',
          payload: { user: updatedUser },
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  revokeUserConnections(userId: string, exceptSessionId?: string): void {
    for (const client of this.clients) {
      if (client.user.id === userId && (!exceptSessionId || client.sessionId !== exceptSessionId)) {
        this.sendToClient(client, {
          type: 'auth:revoked',
          payload: { reason: 'Session revoked by administrator or security update' },
          timestamp: new Date().toISOString(),
        });
        setTimeout(() => {
          client.ws.close(4001, 'Session revoked');
          this.clients.delete(client);
        }, 100);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
