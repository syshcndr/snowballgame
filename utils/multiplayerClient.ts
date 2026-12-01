/**
 * Lightweight WebSocket client for Snow Bowl Clash online multiplayer.
 * Uses mutable queues/refs for 60fps Three.js consumption without React re-renders.
 */

export interface NetFighterState {
  slotIndex: number;
  id: string;
  name: string;
  isBot: boolean;
  active?: boolean;
  color: string;
  pantsColor: string;
  skinColor: string;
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
  shieldTimer: number;
  speedTimer: number;
  actionTimer: number;
}

export interface NetSnapshot {
  timeLeft: number;
  launchTimer: number;
  roundState: 'playing' | 'over';
  humanCount: number;
  fighters: NetFighterState[];
  pickups: Array<{id: string; x: number; y: number; z: number; cooldown: number}>;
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
}

export interface NetHitEvent {
  type: 'hit';
  snowballId: number;
  attackerSlot: number;
  targetSlot: number;
  x: number;
  y: number;
  z: number;
  knockedOut: boolean;
  koPoints: number;
  targetHp: number;
  attackerScore: number;
  attackerKnockdowns: number;
}

export interface NetPickupEvent {
  type: 'pickup';
  pickupId: string;
  slotIndex: number;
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
    return configured.trim();
  }
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${protocol}//${host}:8080`;
  }
  return 'ws://localhost:8080';
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private url: string;
  public session: RoomSessionInfo | null = null;
  public latestSnapshot: NetSnapshot | null = null;
  public pendingEvents: NetGameEvent[] = [];

  public onRoomUpdate?: (session: RoomSessionInfo, bannerText?: string) => void;
  public onDisconnect?: (reason: string) => void;

  constructor(url = getDefaultWsUrl()) {
    this.url = url;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public connectAndJoin(options: {
    mode: 'quick_join' | 'create_room' | 'join_room';
    name: string;
    roomId?: string;
    isPrivate?: boolean;
  }): Promise<RoomSessionInfo> {
    this.disconnect();

    return new Promise<RoomSessionInfo>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.url);
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(
            new Error(
              `Could not connect to multiplayer server (${this.url}). Make sure the server is running.`,
            ),
          );
        }
      }, 6000);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: options.mode,
            name: options.name,
            roomId: options.roomId,
            isPrivate: options.isPrivate,
          }),
        );
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(
            new Error(
              `Connection failed to ${this.url}. Check that the multiplayer server is running.`,
            ),
          );
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error('Disconnected before joining room.'));
        } else if (this.ws === ws) {
          this.ws = null;
          this.session = null;
          this.onDisconnect?.('Disconnected from multiplayer server.');
        }
      };

      ws.onmessage = (evt) => {
        let msg: any;
        try {
          msg = JSON.parse(String(evt.data));
        } catch {
          return;
        }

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
            slotIndex: msg.slotIndex,
            clientId: msg.clientId,
            humanCount: msg.humanCount,
            maxPlayers: msg.maxPlayers ?? 4,
            roundNumber: msg.roundNumber ?? 1,
          };
          this.session = info;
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
          this.onRoomUpdate?.(info);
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
    this.latestSnapshot = null;
    this.pendingEvents.length = 0;
  }
}
