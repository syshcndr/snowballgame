// tslint:disable
/* eslint-disable */
/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

/** Competitor identity and live scoreboard entry for Snow Bowl Clash. */
export interface CompetitorStanding {
  id: string;
  name: string;
  isPlayer: boolean;
  color: string;
  pantsColor: string;
  score: number;
  hits: number;
  knockdowns: number;
  hp: number;
  maxHp: number;
  isLeader: boolean;
  rank: number;
  hasSpeed: boolean;
}

/** Live HUD snapshot emitted from the 3D arena on discrete events. */
export interface MatchHudSnapshot {
  timeLeft: number;
  standings: CompetitorStanding[];
  playerHp: number;
  playerMaxHp: number;
  playerSpeedLeft: number;
  dashReadyRatio: number;
  leaderId: string;
  bannerText: string | null;
}

/** Snowball arena obstacle block definition. */
export interface SnowFortDef {
  id: string;
  position: Position3D;
  size: Position3D;
  rotationY: number;
  isIce?: boolean;
}

/** Arena pickup pedestal definition. */
export interface PickupDef {
  id: string;
  kind: 'cocoa';
  position: Position3D;
}
