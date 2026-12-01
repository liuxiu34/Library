import type { PresenceMode, ReaderPeer } from '../types/room';

export type SyncStatus = 'offline' | 'connecting' | 'ws-online' | 'local-broadcast';

interface SyncCallbacks {
  onPeersSnapshot: (peers: ReaderPeer[]) => void;
  onPeerUpdate: (peer: ReaderPeer) => void;
  onPeerLeave: (id: string) => void;
  onClearAllPeers: () => void;
  onStatusChange: (status: SyncStatus) => void;
  onPayloadInspected?: (packet: Record<string, unknown>) => void;
}

export function getDefaultOnlineWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3001';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

/**
 * Pure Presence Sync Client:
 * - Only transmits lightweight ephemeral 3D spatial presence (seat, avatar look, book title, timer).
 * - Never transmits book contents, wallpapers, reading notes, or reading progress.
 * - Can be completely disabled in Offline Local Client mode.
 */
export class RoomSyncClient {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private selfId: string;
  private callbacks: SyncCallbacks;
  private lastState: ReaderPeer | null = null;
  private reconnectTimer: number | null = null;
  private connectTimer: number | null = null;
  private mode: PresenceMode = 'online-presence';
  private wsUrl: string = getDefaultOnlineWsUrl();
  private disposed = false;

  constructor(selfId: string, callbacks: SyncCallbacks) {
    this.selfId = selfId;
    this.callbacks = callbacks;
  }

  start(initialState: ReaderPeer, mode: PresenceMode, customWsUrl?: string): void {
    this.lastState = initialState;
    this.mode = mode;
    if (customWsUrl) this.wsUrl = customWsUrl;

    if (mode === 'offline-local') {
      this.teardownTransports();
      this.callbacks.onStatusChange('offline');
      return;
    }

    this.setupBroadcastChannel();
    // Defer WebSocket connect by 1 tick so React StrictMode immediate unmount-remount avoids aborted socket warnings
    if (this.connectTimer !== null) window.clearTimeout(this.connectTimer);
    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null;
      this.connectWebSocket();
    }, 0);
  }

  setMode(mode: PresenceMode, customWsUrl?: string): void {
    if (customWsUrl) this.wsUrl = customWsUrl;
    if (this.mode === mode && (!customWsUrl || this.ws?.url === customWsUrl)) return;
    this.mode = mode;

    this.teardownTransports();
    this.callbacks.onClearAllPeers();

    if (mode === 'offline-local') {
      this.callbacks.onStatusChange('offline');
    } else {
      this.setupBroadcastChannel();
      this.connectWebSocket();
    }
  }

  private teardownTransports(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.bc) {
      this.bc.postMessage({ type: 'peer_leave', senderId: this.selfId, id: this.selfId });
      this.bc.close();
      this.bc = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  private setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined' || this.bc) return;
    this.bc = new BroadcastChannel('reading-room-sync-v1');
    this.bc.onmessage = (event) => {
      if (this.mode !== 'online-presence') return;
      const msg = event.data;
      if (!msg || msg.senderId === this.selfId) return;
      if (msg.type === 'peer_update' && msg.state) {
        this.callbacks.onPeerUpdate(msg.state);
      } else if (msg.type === 'peer_leave' && msg.id) {
        this.callbacks.onPeerLeave(msg.id);
      } else if (msg.type === 'ping' && this.lastState) {
        this.bc?.postMessage({ type: 'peer_update', senderId: this.selfId, state: this.lastState });
      }
    };
    this.bc.postMessage({ type: 'ping', senderId: this.selfId });
  }

  private connectWebSocket(): void {
    if (this.disposed || this.mode !== 'online-presence' || typeof window === 'undefined') return;
    this.callbacks.onStatusChange('connecting');

    try {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed || this.mode !== 'online-presence') {
          ws.close();
          return;
        }
        this.callbacks.onStatusChange('ws-online');
        if (this.lastState) {
          ws.send(JSON.stringify({ type: 'join', state: this.lastState }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'snapshot' && Array.isArray(msg.peers)) {
            this.callbacks.onPeersSnapshot(msg.peers);
          } else if (msg.type === 'peer_update' && msg.state && msg.state.id !== this.selfId) {
            this.callbacks.onPeerUpdate(msg.state);
          } else if (msg.type === 'peer_leave' && msg.id && msg.id !== this.selfId) {
            this.callbacks.onPeerLeave(msg.id);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (!this.disposed && this.mode === 'online-presence') {
          this.callbacks.onStatusChange('local-broadcast');
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        if (this.mode === 'online-presence') {
          this.callbacks.onStatusChange('local-broadcast');
        }
      };
    } catch {
      this.callbacks.onStatusChange('local-broadcast');
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.disposed || this.mode !== 'online-presence') return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, 6000);
  }

  publishState(state: ReaderPeer): void {
    this.lastState = state;
    if (this.mode === 'offline-local') return;

    const presencePacket = {
      type: 'update',
      state: {
        id: state.id,
        name: state.name,
        avatar: state.avatar,
        x: Number(state.x.toFixed(2)),
        z: Number(state.z.toFixed(2)),
        yaw: Number(state.yaw.toFixed(2)),
        seatId: state.seatId,
        isSitting: state.isSitting,
        isReading: state.isReading,
        bookTitle: state.bookTitle,
        remainingSeconds: Math.round(state.remainingSeconds)
      }
    };
    this.callbacks.onPayloadInspected?.(presencePacket);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'update', state }));
    }
    this.bc?.postMessage({ type: 'peer_update', senderId: this.selfId, state });
  }

  dispose(): void {
    this.disposed = true;
    this.teardownTransports();
  }
}
