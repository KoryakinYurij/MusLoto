import type { DisplaySnapshot, SyncMessage } from '../types/show';

const CHANNEL_NAME = 'musical-lotto-sync-v1';

export type SyncRole = 'console' | 'display';

export interface SyncClientHandlers {
  onSnapshot?: (snapshot: DisplaySnapshot) => void;
  onEqFrame?: (bands: number[], active: boolean) => void;
  onDisplayHello?: () => void;
  onShowUpdated?: () => void;
  onConnectionChange?: (wsConnected: boolean) => void;
}

/**
 * Hybrid BroadcastChannel (0ms same-laptop + 30Hz EQ) + local WebSocket (reload snapshot + 2nd device fallback).
 */
export class LottoSyncClient {
  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private disposed = false;
  private role: SyncRole;
  private handlers: SyncClientHandlers;
  private lastWsEqSentAt = 0;

  constructor(role: SyncRole, handlers: SyncClientHandlers) {
    this.role = role;
    this.handlers = handlers;

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(CHANNEL_NAME);
      this.bc.onmessage = (event) => {
        this.handleMessage(event.data as SyncMessage);
      };
    }

    this.connectWebSocket();

    if (role === 'display') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      // Request immediate snapshot over BroadcastChannel
      this.sendHello();
    }
  }

  private onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.sendHello();
    }
  };

  private connectWebSocket() {
    if (this.disposed) return;
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.handlers.onConnectionChange?.(true);
        if (this.role === 'display') {
          this.sendHello();
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as SyncMessage;
          this.handleMessage(msg);
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        this.handlers.onConnectionChange?.(false);
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        this.handlers.onConnectionChange?.(false);
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer) return;
    const delay = Math.min(8000, 600 * Math.pow(1.6, this.reconnectAttempts++));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, delay);
  }

  private handleMessage(msg: SyncMessage) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'STATE_SNAPSHOT' && msg.snapshot) {
      this.handlers.onSnapshot?.(msg.snapshot);
    } else if (msg.type === 'EQ_FRAME' && Array.isArray(msg.bands)) {
      this.handlers.onEqFrame?.(msg.bands, msg.active);
    } else if (msg.type === 'DISPLAY_HELLO') {
      this.handlers.onDisplayHello?.();
    } else if (msg.type === 'SHOW_UPDATED') {
      this.handlers.onShowUpdated?.();
    }
  }

  public sendHello() {
    const msg: SyncMessage = { type: 'DISPLAY_HELLO', sentAt: Date.now() };
    this.bc?.postMessage(msg);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public publishSnapshot(snapshot: DisplaySnapshot) {
    const msg: SyncMessage = { type: 'STATE_SNAPSHOT', snapshot };
    this.bc?.postMessage(msg);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public publishEqFrame(bands: number[], active: boolean) {
    const now = performance.now();
    const msg: SyncMessage = { type: 'EQ_FRAME', bands, active, sentAt: now };
    // Full 30fps over zero-overhead local BroadcastChannel
    this.bc?.postMessage(msg);
    // Throttle WS EQ frames (~15fps) for optional second-device display fallback
    if (this.ws && this.ws.readyState === WebSocket.OPEN && now - this.lastWsEqSentAt >= 66) {
      this.lastWsEqSentAt = now;
      this.ws.send(JSON.stringify(msg));
    }
  }

  public dispose() {
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.bc?.close();
    this.ws?.close();
  }
}
