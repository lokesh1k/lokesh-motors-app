import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import type { AuthUser, ShopSettings } from '../types';

export type SyncConnectionState = 'connected' | 'connecting' | 'offline';

export interface RealtimeEvent {
  type: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

type EventListener = (event: RealtimeEvent) => void;

interface RealtimeContextValue {
  connectionState: SyncConnectionState;
  subscribe: (eventTypes: string[], handler: EventListener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, isOnline, setUserDirect, setSettingsDirect, refreshAuth } = useAuth();
  const { showToast } = useToast();
  const [connectionState, setConnectionState] = useState<SyncConnectionState>('offline');
  const listenersRef = useRef<Set<{ types: string[]; handler: EventListener }>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);

  const subscribe = useCallback((eventTypes: string[], handler: EventListener) => {
    const entry = { types: eventTypes, handler };
    listenersRef.current.add(entry);
    return () => {
      listenersRef.current.delete(entry);
    };
  }, []);

  useEffect(() => {
    if (!user || !isOnline) {
      setConnectionState('offline');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setConnectionState('connecting');

      const baseEnv = (import.meta.env.VITE_API_BASE_URL || '').trim();
      let wsUrl: string;
      if (baseEnv.startsWith('http')) {
        wsUrl = `${baseEnv.replace(/^http/, 'ws').replace(/\/+$/, '')}/ws`;
      } else {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        wsUrl = `${proto}//${window.location.host}/ws`;
      }

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnectionState('connected');
      };

      ws.onmessage = (msgEvent) => {
        try {
          const parsed = JSON.parse(msgEvent.data) as RealtimeEvent;
          if (parsed.type === 'auth:permissions-updated' && parsed.payload?.user) {
            setUserDirect(parsed.payload.user as AuthUser);
            showToast('Your account permissions were updated by Admin', 'info');
          } else if (parsed.type === 'auth:revoked') {
            showToast('Your session was ended by an administrator', 'error');
            setUserDirect(null);
            return;
          } else if (parsed.type === 'settings:updated' && parsed.payload?.settings) {
            setSettingsDirect(parsed.payload.settings as ShopSettings);
          } else if (parsed.type === 'backup:restored') {
            showToast('Database was restored from backup. Syncing latest records...', 'info');
            refreshAuth();
          }

          for (const listener of listenersRef.current) {
            if (listener.types.includes('*') || listener.types.includes(parsed.type)) {
              listener.handler(parsed);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionState('offline');
        const delay = Math.min(10000, 1000 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && wsRef.current?.readyState !== WebSocket.OPEN) {
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user?.id, isOnline, setUserDirect, setSettingsDirect, refreshAuth, showToast]);

  return (
    <RealtimeContext.Provider value={{ connectionState, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(eventTypes?: string[], onEvent?: EventListener) {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');

  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const typesKey = eventTypes ? eventTypes.join(',') : '';

  useEffect(() => {
    if (!eventTypes || eventTypes.length === 0 || !onEventRef.current) return;
    return ctx.subscribe(eventTypes, (ev) => {
      onEventRef.current?.(ev);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.subscribe, typesKey]);

  return ctx;
}
