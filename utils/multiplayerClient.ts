/**
 * Lightweight WebSocket client for Snow Bowl Clash online multiplayer.
 * Uses mutable queues/refs for 60fps Three.js consumption without React re-renders.
 */

export type GiftPowerKind = 'health' | 'triple' | 'mega' | 'shield';

export interface NetFighterState {
  slotIndex: number;
  id: string;
  name: string;
  isBot: boolean;
  active?: boolean;
  color: string;
  pantsColor: string;
  skinColor: string;
  hat?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotY: number;
  hp: number;
  maxHp: number;
  score: number;
  hits: number;
  knockdowns: number;
  streak?: number;
  shieldTimer: number;
  speedTimer: number;
  tripleTimer?: number;
  megaTimer?: number;
  ammo?: number;
  ammoProgress?: number;
  actionTimer: number;
}

export interface NetSnapshot {
  timeLeft: number;
  launchTimer: number;
  stormRadius?: number;
  roundState: 'playing' | 'over';
  humanCount: number;
  fighters: NetFighterState[];
  pickups: Array<{
    id: string;
    kind?: GiftPowerKind;
    x: number;
    y: number;
    z: number;
    cooldown: number;
  }>;
}

export interface NetSnowballSpawn {
  type: 'snowball_spawn';
  id: number;
  ownerSlot: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  isMega?: boolean;
}

export interface NetHitEvent {
  type: 'hit';
  snowballId: number;
  attackerSlot: number;
  targetSlot: number;
  attackerName?: string;
  targetName?: string;
  damage?: number;
  isMega?: boolean;
  kbX?: number;
  kbZ?: number;
  x: number;
  y: number;
  z: number;
  knockedOut: boolean;
  streak?: number;
  koPoints: number;
  targetHp: number;
  attackerScore: number;
  attackerKnockdowns: number;
}

export interface NetPickupEvent {
  type: 'pickup';
  pickupId: string;
  kind?: GiftPowerKind;
  slotIndex: number;
  playerName?: string;
  x: number;
  z: number;
}

export interface NetRoundOverEvent {
  type: 'round_over';
  roomId: string;
  roundNumber: number;
  fighters: NetFighterState[];
}

export interface NetRoundStartedEvent {
  type: 'round_started';
  roomId: string;
  roundNumber: number;
  timeLeft: number;
  launchTimer: number;
}

export type NetGameEvent =
  | NetSnowballSpawn
  | NetHitEvent
  | NetPickupEvent
  | NetRoundOverEvent
  | NetRoundStartedEvent;

export interface RoomSessionInfo {
  roomId: string;
  isPrivate: boolean;
  arenaId?: string;
  slotIndex: number;
  clientId: string;
  humanCount: number;
  maxPlayers: number;
  roundNumber: number;
}

export function getDefaultWsUrl(): string {
  const configured = (import.meta as unknown as {env?: Record<string, string>})
    .env?.VITE_WS_URL;
  if (configured && configured.trim().length > 0) {
    const trimmed = configured.trim();
    if (trimmed.startsWith('/') && typeof window !== 'undefined') {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${window.location.host}${trimmed}`;
    }
    return trimmed;
  }
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${protocol}//${host}:8080`;
  }
  return 'ws://localhost:8080';
}

export function prewarmMultiplayerServer(): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const wsUrl = getDefaultWsUrl();
  const httpUrl = wsUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/$/, '');
  fetch(`${httpUrl}/health`, {mode: 'cors'}).catch(() => {
    // Non-blocking wake-up ping
  });
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private url: string;
  private intentionalClose = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastJoinPayload: {
    name: string;
    roomId: string;
    isPrivate?: boolean;
    durationSec?: number;
    arenaId?: string;
    maxPlayers?: number;
    outfit?: {color: string; pantsColor: string; hat: string};
  } | null = null;
  private visibilityHandler: (() => void) | null = null;

  public session: RoomSessionInfo | null = null;
  public latestSnapshot: NetSnapshot | null = null;
  public pendingEvents: NetGameEvent[] = [];

  public onRoomUpdate?: (session: RoomSessionInfo, bannerText?: string) => void;
  public onDisconnect?: (reason: string) => void;
  public onStatus?: (statusText: string) => void;

  constructor(url = getDefaultWsUrl()) {
    this.url = url;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private startKeepAlive(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({type: 'ping'}));
        } catch {
          // ignore
        }
      }
    }, 12_000);
  }

  private attachVisibilityReconnect(): void {
    if (this.visibilityHandler || typeof document === 'undefined') return;
    this.visibilityHandler = () => {
      if (
        document.visibilityState === 'visible' &&
        !this.intentionalClose &&
        this.lastJoinPayload &&
        (!this.ws || this.ws.readyState !== WebSocket.OPEN)
      ) {
        this.reconnectAttempts = 0;
        this.scheduleReconnect(150);
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('focus', this.visibilityHandler);
    window.addEventListener('online', this.visibilityHandler);
  }

  private detachVisibilityReconnect(): void {
    if (!this.visibilityHandler || typeof document === 'undefined') return;
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    window.removeEventListener('focus', this.visibilityHandler);
    window.removeEventListener('online', this.visibilityHandler);
    this.visibilityHandler = null;
  }

  private scheduleReconnect(delayMs?: number): void {
    if (this.intentionalClose || !this.lastJoinPayload) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // If tab is hidden (e.g. user is in WhatsApp), wait until they return without burning attempts
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    this.reconnectAttempts += 1;
    if (this.reconnectAttempts > 8) {
      this.session = null;
      this.lastJoinPayload = null;
      this.detachVisibilityReconnect();
      this.onDisconnect?.('Disconnected from multiplayer server.');
      return;
    }

    const wait =
      delayMs ?? Math.min(4000, 700 * Math.pow(1.4, this.reconnectAttempts - 1));
    if (this.session) {
      this.onRoomUpdate?.(this.session, 'RECONNECTING TO ROOM...');
    }

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionalClose || !this.lastJoinPayload) return;
      const saved = this.lastJoinPayload;
      this.openSocket(
        {
          mode: 'join_room',
          name: saved.name,
          roomId: saved.roomId,
          isPrivate: saved.isPrivate,
          durationSec: saved.durationSec,
          arenaId: saved.arenaId,
          outfit: saved.outfit,
        },
        true,
      ).catch(() => {
        this.scheduleReconnect();
      });
    }, wait);
  }

  public connectAndJoin(options: {
    mode: 'quick_join' | 'create_room' | 'join_room';
    name: string;
    roomId?: string;
    isPrivate?: boolean;
    durationSec?: number;
    arenaId?: string;
    maxPlayers?: number;
    outfit?: {color: string; pantsColor: string; hat: string};
  }): Promise<RoomSessionInfo> {
    this.disconnect();
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.attachVisibilityReconnect();
    return this.openSocket(options, false);
  }

  private openSocket(
    options: {
      mode: 'quick_join' | 'create_room' | 'join_room';
      name: string;
      roomId?: string;
      isPrivate?: boolean;
      durationSec?: number;
      arenaId?: string;
      maxPlayers?: number;
      outfit?: {color: string; pantsColor: string; hat: string};
    },
    isReconnect: boolean,
  ): Promise<RoomSessionInfo> {
    return new Promise<RoomSessionInfo>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.url);
      this.ws = ws;

      const wakeNotice = window.setTimeout(() => {
        if (!settled && !isReconnect) {
          this.onStatus?.('Waking up multiplayer server...');
        }
      }, 2800);

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(wakeNotice);
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(
            new Error(
              `Could not connect to multiplayer server (${this.url}). Try again in a few seconds.`,
            ),
          );
        }
      }, isReconnect ? 10_000 : 25_000);

      ws.onopen = () => {
        window.clearTimeout(wakeNotice);
        this.startKeepAlive();
        ws.send(
          JSON.stringify({
            type: options.mode,
            name: options.name,
            roomId: options.roomId,
            isPrivate: options.isPrivate,
            durationSec: options.durationSec,
            arenaId: options.arenaId,
            maxPlayers: options.maxPlayers,
            outfit: options.outfit,
          }),
        );
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(wakeNotice);
          window.clearTimeout(timeout);
          reject(
            new Error(
              `Connection failed to ${this.url}. Check that the multiplayer server is running.`,
            ),
          );
        }
      };

      ws.onclose = () => {
        window.clearTimeout(wakeNotice);
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error('Disconnected before joining room.'));
        } else if (this.ws === ws) {
          this.ws = null;
          if (!this.intentionalClose && this.lastJoinPayload) {
            this.scheduleReconnect();
          } else {
            this.session = null;
            this.onDisconnect?.('Disconnected from multiplayer server.');
          }
        }
      };

      ws.onmessage = (evt) => {
        let msg: any;
        try {
          msg = JSON.parse(String(evt.data));
        } catch {
          return;
        }

        if (msg.type === 'pong') return;

        if (msg.type === 'error') {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            reject(new Error(msg.message || 'Multiplayer error'));
          }
          return;
        }

        if (msg.type === 'room_joined') {
          const info: RoomSessionInfo = {
            roomId: msg.roomId,
            isPrivate: Boolean(msg.isPrivate),
            arenaId: msg.arenaId || 'snow_bowl',
            slotIndex: msg.slotIndex,
            clientId: msg.clientId,
            humanCount: msg.humanCount,
            maxPlayers: msg.maxPlayers ?? 16,
            roundNumber: msg.roundNumber ?? 1,
          };
          this.session = info;
          this.reconnectAttempts = 0;
          this.lastJoinPayload = {
            name: options.name,
            roomId: info.roomId,
            isPrivate: info.isPrivate,
            durationSec: options.durationSec,
            arenaId: info.arenaId,
            maxPlayers: info.maxPlayers,
            outfit: options.outfit,
          };
          this.latestSnapshot = {
            timeLeft: msg.timeLeft ?? 300,
            launchTimer: msg.launchTimer ?? 1.6,
            roundState: 'playing',
            humanCount: info.humanCount,
            fighters: msg.fighters ?? [],
            pickups: [],
          };
          this.pendingEvents.length = 0;
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            resolve(info);
          }
          this.onRoomUpdate?.(info, isReconnect ? 'RECONNECTED!' : undefined);
          return;
        }

        if (msg.type === 'room_meta' && this.session) {
          this.session = {
            ...this.session,
            humanCount: msg.humanCount ?? this.session.humanCount,
          };
          const banner = msg.joinedName
            ? `${msg.joinedName} JOINED!`
            : msg.leftName
              ? `${msg.leftName} LEFT`
              : undefined;
          this.onRoomUpdate?.(this.session, banner);
          return;
        }

        if (msg.type === 'snapshot') {
          this.latestSnapshot = msg as NetSnapshot;
          if (this.session && typeof msg.humanCount === 'number') {
            if (this.session.humanCount !== msg.humanCount) {
              this.session = {...this.session, humanCount: msg.humanCount};
              this.onRoomUpdate?.(this.session);
            }
          }
          return;
        }

        if (
          msg.type === 'snowball_spawn' ||
          msg.type === 'hit' ||
          msg.type === 'pickup' ||
          msg.type === 'round_over' ||
          msg.type === 'round_started'
        ) {
          if (msg.type === 'round_started' && this.session) {
            this.session = {
              ...this.session,
              roundNumber: msg.roundNumber ?? this.session.roundNumber + 1,
            };
            this.onRoomUpdate?.(this.session);
          }
          this.pendingEvents.push(msg as NetGameEvent);
        }
      };
    });
  }

  public sendPlayerState(state: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    vx: number;
    vz: number;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({type: 'state', ...state}));
  }

  public sendThrow(payload: {
    ox: number;
    oy: number;
    oz: number;
    dx: number;
    dy: number;
    dz: number;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({type: 'throw', ...payload}));
  }

  public sendNextRound(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({type: 'next_round'}));
  }

  public leaveRoom(): void {
    this.intentionalClose = true;
    this.lastJoinPayload = null;
    this.clearTimers();
    this.detachVisibilityReconnect();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({type: 'leave_room'}));
      } catch {
        // ignore
      }
    }
    this.disconnect();
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.clearTimers();
    this.detachVisibilityReconnect();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    this.session = null;
    this.lastJoinPayload = null;
    this.latestSnapshot = null;
    this.pendingEvents.length = 0;
  }
}
