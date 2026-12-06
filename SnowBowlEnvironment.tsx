import {useFrame} from '@react-three/fiber';
import {CuboidCollider, RigidBody} from '@react-three/rapier';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {getConfig} from './constants';
import type {PickupDef, SnowFortDef} from './types';
import {createSeededRandom} from './utils';
import {
  createArcticOceanMaterial,
  createArenaPbrMaps,
  createAuroraRibbonMaterial,
  createSkyDomeMaterial,
  createSoftGlowTexture,
} from './utils/sceneRealism';

export type ArenaId =
  | 'snow_bowl'
  | 'frozen_lake'
  | 'frost_fortress'
  | 'aurora_night'
  | 'alpine_village'
  | 'glacier_maze';

export interface ArenaThemeMeta {
  id: ArenaId;
  name: string;
  tagline: string;
  skyColor: string;
  outerColor: string;
  floorTint: string;
  floorRoughness: number;
  floorMetalness: number;
  slippery: boolean;
  radius: number;
  sides: number; // 64 = circle, 8 = octagon, 6 = hexagon, 4 = square
  shapeRotation: number;
  ambientBoost?: number;
}

export const ARENA_CATALOG: readonly ArenaThemeMeta[] = [
  {
    id: 'snow_bowl',
    name: 'Snow Bowl',
    tagline: 'Alpine Snow Stadium',
    skyColor: '#bfe6ff',
    outerColor: '#8fb6d8',
    floorTint: '#ffffff',
    floorRoughness: 0.85,
    floorMetalness: 0.02,
    slippery: false,
    radius: 23,
    sides: 64,
    shapeRotation: 0,
  },
  {
    id: 'alpine_village',
    name: 'Snowy Street',
    tagline: 'City Road & Parked Cars',
    skyColor: '#cbd5e1',
    outerColor: '#475569',
    floorTint: '#ffffff',
    floorRoughness: 0.9,
    floorMetalness: 0.05,
    slippery: false,
    radius: 24,
    sides: 4,
    shapeRotation: Math.PI / 4,
  },
  {
    id: 'frozen_lake',
    name: 'Ice Rink',
    tagline: 'Slippery Pro Hockey Rink',
    skyColor: '#67b7e8',
    outerColor: '#4f8bb8',
    floorTint: '#ffffff',
    floorRoughness: 0.16,
    floorMetalness: 0.25,
    slippery: true,
    radius: 26,
    sides: 64,
    shapeRotation: 0,
  },
  {
    id: 'frost_fortress',
    name: 'Castle Yard',
    tagline: 'Medieval Stone Courtyard',
    skyColor: '#e9b8d4',
    outerColor: '#8b7796',
    floorTint: '#ffffff',
    floorRoughness: 0.88,
    floorMetalness: 0.04,
    slippery: false,
    radius: 22,
    sides: 8,
    shapeRotation: Math.PI / 8,
  },
  {
    id: 'aurora_night',
    name: 'Neon Night',
    tagline: 'Midnight Aurora Plaza',
    skyColor: '#0f172a',
    outerColor: '#0b1224',
    floorTint: '#ffffff',
    floorRoughness: 0.32,
    floorMetalness: 0.3,
    slippery: false,
    radius: 21,
    sides: 6,
    shapeRotation: 0,
    ambientBoost: 0.55,
  },
  {
    id: 'glacier_maze',
    name: 'Frost Port',
    tagline: 'Shipping Container Dock',
    skyColor: '#93c5fd',
    outerColor: '#0c4a6e',
    floorTint: '#ffffff',
    floorRoughness: 0.72,
    floorMetalness: 0.12,
    slippery: false,
    radius: 22,
    sides: 4,
    shapeRotation: Math.PI / 4,
  },
];

export function getArenaMeta(arenaId: ArenaId): ArenaThemeMeta {
  return ARENA_CATALOG.find((a) => a.id === arenaId) ?? ARENA_CATALOG[0];
}

/** Strategic cover formations for each arena (synced with server/index.mjs). */
export const SNOW_FORTS: readonly SnowFortDef[] = [
  {id: 'fort-nw', position: [-8.5, 0, -8.5], size: [3.6, 1.45, 1.5], rotationY: Math.PI / 4, isIce: false},
  {id: 'fort-ne', position: [8.5, 0, -8.5], size: [3.6, 1.45, 1.5], rotationY: -Math.PI / 4, isIce: false},
  {id: 'fort-sw', position: [-8.5, 0, 8.5], size: [3.6, 1.45, 1.5], rotationY: -Math.PI / 4, isIce: false},
  {id: 'fort-se', position: [8.5, 0, 8.5], size: [3.6, 1.45, 1.5], rotationY: Math.PI / 4, isIce: false},
  {id: 'fort-n', position: [0, 0, -13.5], size: [4.2, 1.75, 1.5], rotationY: 0, isIce: true},
  {id: 'fort-s', position: [0, 0, 13.5], size: [4.2, 1.75, 1.5], rotationY: 0, isIce: true},
  {id: 'fort-w', position: [-13.5, 0, 0], size: [1.5, 1.75, 4.2], rotationY: 0, isIce: true},
  {id: 'fort-e', position: [13.5, 0, 0], size: [1.5, 1.75, 4.2], rotationY: 0, isIce: true},
];

export const ARENA_FORTS: Record<ArenaId, readonly SnowFortDef[]> = {
  snow_bowl: SNOW_FORTS,
  frozen_lake: [
    {id: 'lake-c1', position: [-4.5, 0, 0], size: [1.6, 1.8, 4.8], rotationY: 0, isIce: true},
    {id: 'lake-c2', position: [4.5, 0, 0], size: [1.6, 1.8, 4.8], rotationY: 0, isIce: true},
    {id: 'lake-nw', position: [-11.5, 0, -10.5], size: [3.2, 1.7, 1.5], rotationY: Math.PI / 4, isIce: true},
    {id: 'lake-ne', position: [11.5, 0, -10.5], size: [3.2, 1.7, 1.5], rotationY: -Math.PI / 4, isIce: true},
    {id: 'lake-sw', position: [-11.5, 0, 10.5], size: [3.2, 1.7, 1.5], rotationY: -Math.PI / 4, isIce: true},
    {id: 'lake-se', position: [11.5, 0, 10.5], size: [3.2, 1.7, 1.5], rotationY: Math.PI / 4, isIce: true},
  ],
  frost_fortress: [
    {id: 'cit-n', position: [0, 0, -5.5], size: [5.0, 1.8, 1.6], rotationY: 0, isIce: false},
    {id: 'cit-s', position: [0, 0, 5.5], size: [5.0, 1.8, 1.6], rotationY: 0, isIce: false},
    {id: 'cit-w', position: [-6.5, 0, 0], size: [1.6, 1.75, 4.6], rotationY: 0, isIce: true},
    {id: 'cit-e', position: [6.5, 0, 0], size: [1.6, 1.75, 4.6], rotationY: 0, isIce: true},
    {id: 'bast-nw', position: [-12.5, 0, -11.0], size: [3.8, 1.6, 1.6], rotationY: Math.PI / 4, isIce: false},
    {id: 'bast-ne', position: [12.5, 0, -11.0], size: [3.8, 1.6, 1.6], rotationY: -Math.PI / 4, isIce: false},
    {id: 'bast-sw', position: [-12.5, 0, 11.0], size: [3.8, 1.6, 1.6], rotationY: -Math.PI / 4, isIce: false},
    {id: 'bast-se', position: [12.5, 0, 11.0], size: [3.8, 1.6, 1.6], rotationY: Math.PI / 4, isIce: false},
  ],
  aurora_night: [
    {id: 'aur-n', position: [0, 0, -7.2], size: [3.8, 1.9, 1.5], rotationY: 0, isIce: true},
    {id: 'aur-s', position: [0, 0, 7.2], size: [3.8, 1.9, 1.5], rotationY: 0, isIce: true},
    {id: 'aur-w', position: [-7.2, 0, 0], size: [1.5, 1.9, 3.8], rotationY: 0, isIce: true},
    {id: 'aur-e', position: [7.2, 0, 0], size: [1.5, 1.9, 3.8], rotationY: 0, isIce: true},
    {id: 'aur-nw', position: [-12.5, 0, -12.5], size: [2.8, 1.7, 1.5], rotationY: Math.PI / 4, isIce: true},
    {id: 'aur-ne', position: [12.5, 0, -12.5], size: [2.8, 1.7, 1.5], rotationY: -Math.PI / 4, isIce: true},
    {id: 'aur-sw', position: [-12.5, 0, 12.5], size: [2.8, 1.7, 1.5], rotationY: -Math.PI / 4, isIce: true},
    {id: 'aur-se', position: [12.5, 0, 12.5], size: [2.8, 1.7, 1.5], rotationY: Math.PI / 4, isIce: true},
  ],
  alpine_village: [
    {id: 'vil-1', position: [-6.5, 0, -6.5], size: [4.2, 1.75, 2.0], rotationY: 0, isIce: false},
    {id: 'vil-2', position: [6.5, 0, -6.5], size: [4.2, 1.75, 2.0], rotationY: 0, isIce: false},
    {id: 'vil-3', position: [-6.5, 0, 6.5], size: [4.2, 1.75, 2.0], rotationY: 0, isIce: false},
    {id: 'vil-4', position: [6.5, 0, 6.5], size: [4.2, 1.75, 2.0], rotationY: 0, isIce: false},
    {id: 'vil-w', position: [-14.0, 0, 0], size: [2.0, 1.6, 4.4], rotationY: 0, isIce: false},
    {id: 'vil-e', position: [14.0, 0, 0], size: [2.0, 1.6, 4.4], rotationY: 0, isIce: false},
  ],
  glacier_maze: [
    {id: 'mz-1', position: [0, 0, -4.2], size: [6.2, 1.85, 1.4], rotationY: 0, isIce: true},
    {id: 'mz-2', position: [0, 0, 4.2], size: [6.2, 1.85, 1.4], rotationY: 0, isIce: true},
    {id: 'mz-3', position: [-9.2, 0, -4.5], size: [1.4, 1.85, 5.2], rotationY: 0, isIce: true},
    {id: 'mz-4', position: [9.2, 0, 4.5], size: [1.4, 1.85, 5.2], rotationY: 0, isIce: true},
    {id: 'mz-5', position: [-9.2, 0, 7.5], size: [4.6, 1.75, 1.4], rotationY: 0, isIce: true},
    {id: 'mz-6', position: [9.2, 0, -7.5], size: [4.6, 1.75, 1.4], rotationY: 0, isIce: true},
    {id: 'mz-7', position: [0, 0, -12.5], size: [4.8, 1.75, 1.4], rotationY: 0, isIce: true},
    {id: 'mz-8', position: [0, 0, 12.5], size: [4.8, 1.75, 1.4], rotationY: 0, isIce: true},
  ],
};

export function getArenaForts(arenaId: ArenaId): readonly SnowFortDef[] {
  return ARENA_FORTS[arenaId] ?? SNOW_FORTS;
}

/** Arena power-up pedestal locations. */
export const PICKUP_DEFS: readonly PickupDef[] = [
  {id: 'pk-center', kind: 'cocoa', position: [0, 0, 0]},
  {id: 'pk-n', kind: 'cocoa', position: [0, 0, -17]},
  {id: 'pk-s', kind: 'cocoa', position: [0, 0, 17]},
];

/** Deterministic outer bowl terrain height in world (x, z) coordinates. */
function getOuterTerrainY(worldX: number, worldZ: number, arenaRadius: number): number {
  const dist = Math.hypot(worldX, worldZ);
  let y = -0.14;
  if (dist > arenaRadius + 1.2) {
    const rimT = Math.min(1, (dist - (arenaRadius + 1.2)) / 18);
    const bowlRaise = Math.sin(rimT * Math.PI * 0.65) * 6.2;
    const ridgeNoise =
      Math.sin(worldX * 0.17) * Math.cos(worldZ * 0.17) * 1.15;
    y += bowlRaise + Math.max(0, ridgeNoise) * rimT;
    if (dist > 48) {
      const skirt = (dist - 48) / 22;
      y -= skirt * skirt * 5.0;
    }
  }
  return y;
}

/* =========================================================================
   PROCEDURAL FLOOR TEXTURES — UNIQUE FOR EACH OF THE 6 ARENAS
   ========================================================================= */

function createArenaFloorTexture(arenaId: ArenaId): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const rng = createSeededRandom(
    arenaId === 'snow_bowl'
      ? 202612
      : arenaId === 'alpine_village'
        ? 304511
        : arenaId === 'frozen_lake'
          ? 409921
          : arenaId === 'frost_fortress'
            ? 501133
            : arenaId === 'aurora_night'
              ? 607744
              : 708855,
  );

  if (arenaId === 'alpine_village') {
    // --- SNOWY STREET: 4-Way City Asphalt Road Intersection + Crosswalks + Sidewalks ---
    // Concrete sidewalk base for the 4 corners
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, size, size);

    // Sidewalk paving slab grid
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 3;
    for (let g = 0; g <= size; g += 48) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    // Main N-S and E-W Asphalt Roads
    const roadHalf = size * 0.21;
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx - roadHalf, 0, roadHalf * 2, size);
    ctx.fillRect(0, cy - roadHalf, size, roadHalf * 2);

    // Asphalt grain speckle
    for (let i = 0; i < 16000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const inRoad =
        Math.abs(x - cx) < roadHalf || Math.abs(y - cy) < roadHalf;
      if (!inRoad) continue;
      ctx.fillStyle =
        rng() < 0.5 ? 'rgba(15, 23, 42, 0.35)' : 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(x, y, 2.5, 2.5);
    }

    // Crisp concrete curbs along road edges
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 10;
    const drawCurb = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    drawCurb(cx - roadHalf, 0, cx - roadHalf, cy - roadHalf);
    drawCurb(cx + roadHalf, 0, cx + roadHalf, cy - roadHalf);
    drawCurb(cx - roadHalf, cy + roadHalf, cx - roadHalf, size);
    drawCurb(cx + roadHalf, cy + roadHalf, cx + roadHalf, size);
    drawCurb(0, cy - roadHalf, cx - roadHalf, cy - roadHalf);
    drawCurb(0, cy + roadHalf, cx - roadHalf, cy + roadHalf);
    drawCurb(cx + roadHalf, cy - roadHalf, size, cy - roadHalf);
    drawCurb(cx + roadHalf, cy + roadHalf, size, cy + roadHalf);

    // Double yellow center road lines (stop before crosswalks)
    const cwStart = roadHalf + 18;
    const cwEnd = roadHalf + 88;
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    for (const off of [-6, 6]) {
      // North & South roads
      ctx.beginPath();
      ctx.moveTo(cx + off, 0);
      ctx.lineTo(cx + off, cy - cwEnd);
      ctx.moveTo(cx + off, cy + cwEnd);
      ctx.lineTo(cx + off, size);
      ctx.stroke();
      // West & East roads
      ctx.beginPath();
      ctx.moveTo(0, cy + off);
      ctx.lineTo(cx - cwEnd, cy + off);
      ctx.moveTo(cx + cwEnd, cy + off);
      ctx.lineTo(size, cy + off);
      ctx.stroke();
    }

    // White dashed lane markings
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.8)';
    ctx.lineWidth = 5;
    ctx.setLineDash([28, 22]);
    for (const off of [-roadHalf * 0.5, roadHalf * 0.5]) {
      ctx.beginPath();
      ctx.moveTo(cx + off, 0);
      ctx.lineTo(cx + off, cy - cwEnd);
      ctx.moveTo(cx + off, cy + cwEnd);
      ctx.lineTo(cx + off, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, cy + off);
      ctx.lineTo(cx - cwEnd, cy + off);
      ctx.moveTo(cx + cwEnd, cy + off);
      ctx.lineTo(size, cy + off);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Bold White Zebra Crosswalks on all 4 intersection approaches
    ctx.fillStyle = '#f1f5f9';
    const stripeCount = 7;
    const span = roadHalf * 1.82;
    const step = span / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      const pos = -span / 2 + s * step + step * 0.18;
      const w = step * 0.56;
      // North & South crosswalks
      ctx.fillRect(cx + pos, cy - cwEnd, w, cwEnd - cwStart);
      ctx.fillRect(cx + pos, cy + cwStart, w, cwEnd - cwStart);
      // West & East crosswalks
      ctx.fillRect(cx - cwEnd, cy + pos, cwEnd - cwStart, w);
      ctx.fillRect(cx + cwStart, cy + pos, cwEnd - cwStart, w);
    }

    // Center iron manhole cover
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Soft winter snowdrifts along the sidewalks & curbs
    for (let i = 0; i < 65; i++) {
      const sx = rng() * size;
      const sy = rng() * size;
      const inCenter =
        Math.abs(sx - cx) < roadHalf * 0.72 &&
        Math.abs(sy - cy) < roadHalf * 0.72;
      if (inCenter) continue;
      const rad = 18 + rng() * 34;
      const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
      grad.addColorStop(0, 'rgba(241, 245, 249, 0.78)');
      grad.addColorStop(1, 'rgba(241, 245, 249, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (arenaId === 'frozen_lake') {
    // --- ICE RINK: Pro Glossy Hockey Rink with Red/Blue Lines & Face-off Circles ---
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(0, 0, size, size);

    // Subtle icy depth gradient & skate scratch lines
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
    grad.addColorStop(0, '#e0f2fe');
    grad.addColorStop(0.65, '#bae6fd');
    grad.addColorStop(1, '#7dd3fc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 240; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 18 + rng() * 50;
      const ang = rng() * Math.PI;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Center Red Line
    ctx.fillStyle = 'rgba(220, 38, 38, 0.72)';
    ctx.fillRect(0, cy - 8, size, 16);

    // Two Blue Zone Lines
    ctx.fillStyle = 'rgba(37, 99, 235, 0.72)';
    ctx.fillRect(0, cy - size * 0.2, size, 12);
    ctx.fillRect(0, cy + size * 0.2 - 12, size, 12);

    // Center Face-off Circle
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.75)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();

    // 4 Red Face-off Circles
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.68)';
    ctx.lineWidth = 6;
    const spots = [
      [cx - size * 0.2, cy - size * 0.31],
      [cx + size * 0.2, cy - size * 0.31],
      [cx - size * 0.2, cy + size * 0.31],
      [cx + size * 0.2, cy + size * 0.31],
    ];
    for (const [fx, fy] of spots) {
      ctx.beginPath();
      ctx.arc(fx, fy, size * 0.085, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.8)';
      ctx.beginPath();
      ctx.arc(fx, fy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (arenaId === 'frost_fortress') {
    // --- CASTLE YARD: Warm Medieval Cobblestone Courtyard + Royal Stone Compass ---
    ctx.fillStyle = '#78716c';
    ctx.fillRect(0, 0, size, size);

    // Stone brick / cobblestone grid
    const brickH = 32;
    const brickW = 56;
    for (let row = 0; row < size / brickH; row++) {
      const offset = (row % 2) * (brickW / 2);
      for (let col = -1; col < size / brickW + 1; col++) {
        const shade = 115 + Math.floor(rng() * 38);
        const warm = Math.floor(rng() * 14);
        ctx.fillStyle = `rgb(${shade + warm}, ${shade + Math.floor(warm * 0.5)}, ${shade - 4})`;
        ctx.fillRect(
          col * brickW + offset + 3,
          row * brickH + 3,
          brickW - 6,
          brickH - 6,
        );
      }
    }

    // Royal Courtyard Center Ring & Cross
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.17, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, size);
    ctx.moveTo(0, cy);
    ctx.lineTo(size, cy);
    ctx.stroke();

    // Dusted snow patches in stone crevices
    for (let i = 0; i < 55; i++) {
      const sx = rng() * size;
      const sy = rng() * size;
      const rad = 22 + rng() * 44;
      const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
      grad.addColorStop(0, 'rgba(241, 245, 249, 0.55)');
      grad.addColorStop(1, 'rgba(241, 245, 249, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (arenaId === 'aurora_night') {
    // --- NEON NIGHT: Dark Midnight Slate + Glowing Cyan/Emerald Cyber Grid ---
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Subtle dark panel tiles
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let g = 0; g <= size; g += step) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    // Glowing Concentric Neon Hexagons
    for (const [rad, col, lw] of [
      [size * 0.14, '#34d399', 8],
      [size * 0.29, '#22d3ee', 6],
      [size * 0.43, '#818cf8', 7],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const ang = (k * Math.PI) / 3;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Radial neon circuit spokes
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 4;
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * size * 0.14, cy + Math.sin(ang) * size * 0.14);
      ctx.lineTo(cx + Math.cos(ang) * size * 0.43, cy + Math.sin(ang) * size * 0.43);
      ctx.stroke();
    }
  } else if (arenaId === 'glacier_maze') {
    // --- FROST PORT: Industrial Concrete Dockyard + Yellow/Black Hazard Stripes ---
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, size, size);

    // Concrete deck expansion joints
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
    ctx.lineWidth = 4;
    for (let g = 0; g <= size; g += 128) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    // Concrete grit & frost speckle
    for (let i = 0; i < 14000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.fillStyle =
        rng() < 0.5 ? 'rgba(51, 65, 85, 0.25)' : 'rgba(226, 232, 240, 0.22)';
      ctx.fillRect(x, y, 3, 3);
    }

    // Painted Yellow Shipping Lanes
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 10;
    ctx.setLineDash([32, 20]);
    ctx.strokeRect(size * 0.14, size * 0.14, size * 0.72, size * 0.72);
    ctx.setLineDash([]);

    // Yellow/Black Hazard Border around Dock Perimeter
    const border = 34;
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, size, border);
    ctx.fillRect(0, size - border, size, border);
    ctx.fillRect(0, 0, border, size);
    ctx.fillRect(size - border, 0, border, size);

    ctx.fillStyle = '#1e293b';
    for (let d = -size; d < size * 2; d += 48) {
      ctx.fillRect(d, 0, 22, border);
      ctx.fillRect(d, size - border, 22, border);
      ctx.fillRect(0, d, border, 22);
      ctx.fillRect(size - border, d, border, 22);
    }

    // Frosted snow patches on concrete
    for (let i = 0; i < 40; i++) {
      const sx = rng() * size;
      const sy = rng() * size;
      const rad = 25 + rng() * 45;
      const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
      grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // --- SNOW BOWL: Classic Glacial Alpine Snow Stadium ---
    ctx.fillStyle = '#a8cbe8';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 20000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1.5 + rng() * 3;
      const roll = rng();
      ctx.fillStyle =
        roll < 0.35 ? '#c6dff4' : roll < 0.72 ? '#91b9dd' : '#7ba6cf';
      ctx.fillRect(x, y, r, r);
    }

    ctx.strokeStyle = 'rgba(3, 105, 161, 0.38)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.16, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(29, 78, 216, 0.35)';
    ctx.lineWidth = 9;
    ctx.setLineDash([28, 18]);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(30, 64, 175, 0.22)';
    ctx.lineWidth = 5;
    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * size * 0.16, cy + Math.sin(ang) * size * 0.16);
      ctx.lineTo(cx + Math.cos(ang) * size * 0.46, cy + Math.sin(ang) * size * 0.46);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.48)';
    ctx.lineWidth = 9;
    for (let k = 0; k < 6; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(0, 68);
      ctx.moveTo(-15, -42);
      ctx.lineTo(0, -55);
      ctx.lineTo(15, -42);
      ctx.stroke();
    }
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Seamless repeating asphalt avenue texture for Snowy Street extending roads. */
function createExtendingRoadTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = createSeededRandom(314159);

  // Sidewalk edges (outer 12% on left & right)
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, w, h);

  // Asphalt road surface (middle 76%)
  const curbL = w * 0.12;
  const roadW = w * 0.76;
  ctx.fillStyle = '#334155';
  ctx.fillRect(curbL, 0, roadW, h);

  // Asphalt grain
  for (let i = 0; i < 4000; i++) {
    const x = curbL + rng() * roadW;
    const y = rng() * h;
    ctx.fillStyle =
      rng() < 0.5 ? 'rgba(15, 23, 42, 0.35)' : 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(x, y, 2.5, 2.5);
  }

  // Crisp concrete curbs
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(curbL - 6, 0, 12, h);
  ctx.fillRect(curbL + roadW - 6, 0, 12, h);

  // Double yellow center lines
  ctx.fillStyle = '#facc15';
  ctx.fillRect(w / 2 - 10, 0, 6, h);
  ctx.fillRect(w / 2 + 4, 0, 6, h);

  // White dashed lane dividers
  ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
  for (let y = 16; y < h; y += 96) {
    ctx.fillRect(curbL + roadW * 0.25 - 3, y, 6, 48);
    ctx.fillRect(curbL + roadW * 0.75 - 3, y, 6, 48);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = 4;
  return tex;
}

/** Atmospheric horizon cylinder fade matching sky/fog color. */
function HazeWall({
  radius = 68,
  height = 24,
  color = '#8ec5f5',
}: {
  radius?: number;
  height?: number;
  color?: string;
}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const gr = ctx.createLinearGradient(0, 256, 0, 0);
    const col = new THREE.Color(color);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    gr.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, 0)`);
    gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 16, 256);
    return new THREE.CanvasTexture(c);
  }, [color]);

  return (
    <mesh position={[0, height * 0.38, 0]}>
      <cylinderGeometry args={[radius, radius, height, 48, 1, true]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Atmospheric sky dome with Rayleigh gradient, sun/moon halo, drifting clouds & stars. */
function AtmosphericSkyDome({
  arenaId,
  paused,
}: {
  arenaId: ArenaId;
  paused: boolean;
}) {
  const mat = useMemo(() => createSkyDomeMaterial(arenaId), [arenaId]);
  useEffect(() => {
    return () => {
      mat.dispose();
    };
  }, [mat]);

  useFrame((_, delta) => {
    if (paused) return;
    mat.uniforms.uTime.value += Math.min(delta, 0.05);
  });

  return (
    <mesh material={mat} frustumCulled={false}>
      <sphereGeometry args={[210, 32, 20]} />
    </mesh>
  );
}

/** Drifting wind-driven winter snowfall instanced particles with tumbling rotation. */
const SNOW_COUNT = 440;
const _snowDummy = new THREE.Object3D();

function SnowfallParticles({paused}: {paused: boolean}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const flakes = useMemo(() => {
    const rng = createSeededRandom(9941);
    return Array.from({length: SNOW_COUNT}, () => ({
      x: (rng() - 0.5) * 76,
      y: rng() * 22 + 0.5,
      z: (rng() - 0.5) * 76,
      speed: 1.4 + rng() * 2.4,
      drift: rng() * Math.PI * 2,
      windFactor: 0.6 + rng() * 0.9,
      spinX: (rng() - 0.5) * 3.0,
      spinZ: (rng() - 0.5) * 3.0,
      scale: 0.045 + rng() * 0.085,
    }));
  }, []);

  useFrame(({clock}, delta) => {
    const mesh = meshRef.current;
    if (!mesh || paused) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();
    // Subtle swirling winter wind gust
    const windX = (0.7 + Math.sin(t * 0.35) * 0.55) * dt;
    const windZ = (0.35 + Math.cos(t * 0.28) * 0.4) * dt;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const f = flakes[i];
      f.y -= f.speed * dt;
      f.x += windX * f.windFactor;
      f.z += windZ * f.windFactor;
      if (f.y < 0.08) {
        f.y = 21.5;
      }
      if (f.x > 38) f.x = -38;
      if (f.z > 38) f.z = -38;
      _snowDummy.position.set(
        f.x + Math.sin(t * 1.1 + f.drift) * 0.7,
        f.y,
        f.z + Math.cos(t * 0.85 + f.drift) * 0.7,
      );
      _snowDummy.rotation.set(t * f.spinX, f.drift, t * f.spinZ);
      _snowDummy.scale.set(f.scale, f.scale * 0.45, f.scale);
      _snowDummy.updateMatrix();
      mesh.setMatrixAt(i, _snowDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, SNOW_COUNT]}
      frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#f0f9ff" transparent opacity={0.72} depthWrite={false} />
    </instancedMesh>
  );
}

/* =========================================================================
   THEME-SPECIFIC COVER OBSTACLES (ALL SHARE EXACT COLLIDER FOOTPRINTS)
   ========================================================================= */

/** Snow Bowl: Sculpted Translucent Glacial Ice Wall fort. */
function CartoonIceWallFort({fort}: {fort: SnowFortDef}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;

  const shards = [
    {x: -length * 0.34, z: 0.06, r: 0.48, h: height * 0.84, tilt: 0.08, tint: '#38bdf8'},
    {x: -length * 0.14, z: -0.05, r: 0.58, h: height * 1.06, tilt: -0.05, tint: '#7dd3fc'},
    {x: length * 0.04, z: 0.04, r: 0.62, h: height * 1.15, tilt: 0.04, tint: '#0ea5e9'},
    {x: length * 0.22, z: -0.04, r: 0.54, h: height * 0.98, tilt: -0.07, tint: '#bae6fd'},
    {x: length * 0.38, z: 0.05, r: 0.44, h: height * 0.78, tilt: 0.09, tint: '#38bdf8'},
  ];

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* Packed snowdrift base */}
      <mesh position={[0, 0.15, 0]} scale={[length * 0.54, 0.32, depth * 0.7]} receiveShadow castShadow>
        <dodecahedronGeometry args={[1, 2]} />
        <meshStandardMaterial color="#e2eef8" roughness={0.88} />
      </mesh>
      {shards.map((s, idx) => (
        <group key={idx} position={[s.x, 0.12, s.z]} rotation={[0, idx * 0.7, s.tilt]}>
          <mesh position={[0, s.h * 0.48, 0]} scale={[1, 1, (depth * 0.46) / s.r]} castShadow receiveShadow>
            <coneGeometry args={[s.r, s.h, 6]} />
            <meshPhysicalMaterial
              color={s.tint}
              roughness={0.14}
              metalness={0.08}
              clearcoat={1}
              clearcoatRoughness={0.08}
              transparent
              opacity={0.9}
              flatShading
            />
          </mesh>
          <mesh position={[0, s.h * 0.74, 0]} scale={[0.62, 0.48, (depth * 0.3) / s.r]}>
            <coneGeometry args={[s.r, s.h * 0.7, 6]} />
            <meshPhysicalMaterial
              color="#e0f2fe"
              roughness={0.12}
              metalness={0.05}
              clearcoat={1}
              transparent
              opacity={0.82}
              flatShading
            />
          </mesh>
        </group>
      ))}
    </RigidBody>
  );
}

/** Snow Bowl: Sculpted Alpine Snowdrift Mound cover formation. */
function CartoonSnowMountainFort({fort}: {fort: SnowFortDef}) {
  const length = fort.size[0];
  const depth = fort.size[2];
  const height = fort.size[1];

  const peaks = [
    {x: -length * 0.28, z: 0.08, r: 0.92, h: height * 0.88, color: '#d8e9f8'},
    {x: 0.0, z: -0.04, r: 1.15, h: height * 1.12, color: '#edf5fc'},
    {x: length * 0.28, z: 0.06, r: 0.88, h: height * 0.85, color: '#cfe3f5'},
  ];

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, fort.rotationY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      <mesh position={[0, 0.22, 0]} scale={[length * 0.52, 0.4, depth * 0.66]} receiveShadow castShadow>
        <icosahedronGeometry args={[1, 2]} />
        <meshStandardMaterial color="#bdd6ec" roughness={0.9} />
      </mesh>
      {peaks.map((p, idx) => (
        <group key={idx} position={[p.x, 0, p.z]} rotation={[0, idx * 0.9, 0]}>
          <mesh position={[0, p.h * 0.44, 0]} scale={[p.r, p.h * 0.58, depth * 0.54]} castShadow receiveShadow>
            <dodecahedronGeometry args={[1, 2]} />
            <meshStandardMaterial color={p.color} roughness={0.85} />
          </mesh>
          <mesh position={[0, p.h * 0.78, 0]} scale={[p.r * 0.64, p.h * 0.36, depth * 0.36]} castShadow>
            <dodecahedronGeometry args={[1, 2]} />
            <meshStandardMaterial color="#f8fbff" roughness={0.78} />
          </mesh>
        </group>
      ))}
    </RigidBody>
  );
}

/** Snowy Street: Parked Snow-Dusted Car / Taxi OR Road Construction Barrier. */
const CAR_COLORS = ['#ef4444', '#facc15', '#3b82f6', '#10b981'];

function StreetFort({fort, index}: {fort: SnowFortDef; index: number}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;
  const isRoadBarrier = index >= 4; // West & East side forts are roadblocks

  if (isRoadBarrier) {
    return (
      <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
        <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
        {/* Concrete Jersey Barrier Base */}
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[length * 0.96, 1.04, depth * 0.62]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.9} />
        </mesh>
        {/* Hazard Yellow/Black Top Rail */}
        <mesh position={[0, 1.25, 0]} castShadow>
          <boxGeometry args={[length * 0.92, 0.38, depth * 0.36]} />
          <meshStandardMaterial color="#facc15" roughness={0.5} />
        </mesh>
        {[-1.3, 0, 1.3].map((cx, ci) => (
          <mesh key={ci} position={[cx, 1.26, 0]}>
            <boxGeometry args={[0.45, 0.4, depth * 0.39]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
        ))}
        {/* Orange Traffic Cones at ends */}
        {[-length * 0.44, length * 0.44].map((cx, ci) => (
          <group key={ci} position={[cx, 0, depth * 0.34]}>
            <mesh position={[0, 0.36, 0]} castShadow>
              <coneGeometry args={[0.24, 0.72, 8]} />
              <meshStandardMaterial color="#f97316" roughness={0.55} />
            </mesh>
            <mesh position={[0, 0.42, 0]}>
              <cylinderGeometry args={[0.14, 0.17, 0.14, 8]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
          </group>
        ))}
      </RigidBody>
    );
  }

  const carColor = CAR_COLORS[index % CAR_COLORS.length];
  const isTaxi = index === 1;

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* Lower Car Chassis with metallic clearcoat paint */}
      <mesh position={[0, 0.68, 0]} castShadow receiveShadow>
        <boxGeometry args={[length * 0.94, 0.76, depth * 0.88]} />
        <meshPhysicalMaterial
          color={carColor}
          roughness={0.25}
          metalness={0.35}
          clearcoat={0.9}
          clearcoatRoughness={0.1}
        />
      </mesh>
      {/* Upper Cabin */}
      <mesh position={[-0.15, 1.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[length * 0.54, 0.62, depth * 0.78]} />
        <meshPhysicalMaterial
          color={carColor}
          roughness={0.25}
          metalness={0.3}
          clearcoat={0.9}
          clearcoatRoughness={0.1}
        />
      </mesh>
      {/* Reflective Tinted Windshield & Side Windows */}
      <mesh position={[-0.15, 1.32, 0]}>
        <boxGeometry args={[length * 0.56, 0.46, depth * 0.72]} />
        <meshPhysicalMaterial
          color="#0f172a"
          roughness={0.08}
          metalness={0.7}
          clearcoat={1}
        />
      </mesh>
      <mesh position={[-0.15, 1.32, 0]}>
        <boxGeometry args={[length * 0.46, 0.46, depth * 0.8]} />
        <meshPhysicalMaterial
          color="#0f172a"
          roughness={0.08}
          metalness={0.7}
          clearcoat={1}
        />
      </mesh>
      {/* Snow Blanket on Car Roof & Hood */}
      <mesh position={[-0.15, 1.66, 0]} castShadow>
        <boxGeometry args={[length * 0.5, 0.12, depth * 0.74]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.9} />
      </mesh>
      <mesh position={[length * 0.28, 1.09, 0]}>
        <boxGeometry args={[length * 0.3, 0.08, depth * 0.8]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.9} />
      </mesh>
      {/* Taxi Roof Sign */}
      {isTaxi && (
        <mesh position={[-0.15, 1.82, 0]}>
          <boxGeometry args={[0.55, 0.2, 0.32]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.1} />
        </mesh>
      )}
      {/* 4 Wheels with Alloy Hubcaps */}
      {[
        [-length * 0.3, 0.32, depth * 0.44],
        [length * 0.3, 0.32, depth * 0.44],
        [-length * 0.3, 0.32, -depth * 0.44],
        [length * 0.3, 0.32, -depth * 0.44],
      ].map(([wx, wy, wz], wi) => (
        <group key={wi} position={[wx, wy, wz]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.22, 16]} />
            <meshStandardMaterial color="#0f172a" roughness={0.88} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.17, 0.17, 0.24, 12]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.75} />
          </mesh>
        </group>
      ))}
      {/* Glowing Headlights & Red Taillights */}
      {[-depth * 0.3, depth * 0.3].map((lz, li) => (
        <React.Fragment key={li}>
          <mesh position={[length * 0.48, 0.68, lz]}>
            <boxGeometry args={[0.08, 0.2, 0.3]} />
            <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={1.2} />
          </mesh>
          <mesh position={[-length * 0.48, 0.68, lz]}>
            <boxGeometry args={[0.08, 0.2, 0.3]} />
            <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.9} />
          </mesh>
        </React.Fragment>
      ))}
    </RigidBody>
  );
}

/** Castle Yard: Medieval Stone Battlement Wall with Crenellations & Snow Cap. */
function CastleBattlementFort({fort}: {fort: SnowFortDef}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;
  const merlonCount = Math.max(3, Math.floor(length / 1.1));

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* Main Stone Wall */}
      <mesh position={[0, height * 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[length, height * 0.84, depth * 0.88]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.92} flatShading />
      </mesh>
      {/* Darker Stone Trim Base */}
      <mesh position={[0, 0.18, 0]} receiveShadow>
        <boxGeometry args={[length + 0.16, 0.36, depth]} />
        <meshStandardMaterial color="#64748b" roughness={0.95} />
      </mesh>
      {/* Stone Crenellations (Merlons) + Snow Caps */}
      {Array.from({length: merlonCount}).map((_, mi) => {
        const mx = -length * 0.4 + (mi / Math.max(1, merlonCount - 1)) * length * 0.8;
        return (
          <group key={mi} position={[mx, height * 0.94, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.62, 0.44, depth * 0.92]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <boxGeometry args={[0.64, 0.08, depth * 0.94]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.85} />
            </mesh>
          </group>
        );
      })}
    </RigidBody>
  );
}

/** Frost Port: Bold Corrugated Shipping Container with Snow Cap. */
const CONTAINER_COLORS = ['#dc2626', '#2563eb', '#ea580c', '#0d9488', '#d97706', '#16a34a', '#7c3aed', '#0284c7'];

function ShippingContainerFort({fort, index}: {fort: SnowFortDef; index: number}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;
  const col = CONTAINER_COLORS[index % CONTAINER_COLORS.length];
  const ribCount = Math.max(4, Math.floor(length / 0.65));

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* Container Steel Box */}
      <mesh position={[0, height * 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[length, height, depth]} />
        <meshStandardMaterial color={col} roughness={0.55} metalness={0.3} />
      </mesh>
      {/* Corrugated Vertical Steel Ribs */}
      {Array.from({length: ribCount}).map((_, ri) => {
        const rx = -length * 0.44 + (ri / Math.max(1, ribCount - 1)) * length * 0.88;
        return (
          <mesh key={ri} position={[rx, height * 0.5, 0]}>
            <boxGeometry args={[0.14, height * 0.92, depth + 0.08]} />
            <meshStandardMaterial color={col} roughness={0.48} metalness={0.38} />
          </mesh>
        );
      })}
      {/* Snow Layer Piled on Top of Container */}
      <mesh position={[0, height + 0.06, 0]} receiveShadow>
        <boxGeometry args={[length * 0.96, 0.12, depth * 0.92]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
      </mesh>
    </RigidBody>
  );
}

/** Neon Night: Obsidian & Glowing Cyber-Neon Barrier. */
function NeonMonolithFort({fort, index}: {fort: SnowFortDef; index: number}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;
  const neon = index % 2 === 0 ? '#22d3ee' : '#34d399';

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* Dark Obsidian Monolith */}
      <mesh position={[0, height * 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[length, height * 0.96, depth * 0.84]} />
        <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.55} />
      </mesh>
      {/* Top Glowing Neon Strip */}
      <mesh position={[0, height * 0.98, 0]}>
        <boxGeometry args={[length + 0.06, 0.12, depth * 0.88]} />
        <meshStandardMaterial color={neon} emissive={neon} emissiveIntensity={1.4} />
      </mesh>
      {/* Mid Neon Accent Line */}
      <mesh position={[0, height * 0.48, 0]}>
        <boxGeometry args={[length + 0.04, 0.1, depth * 0.88]} />
        <meshStandardMaterial color={neon} emissive={neon} emissiveIntensity={1.1} />
      </mesh>
    </RigidBody>
  );
}

/** Ice Rink: Pro Hockey Dasher Board / Frosted Rink Barrier. */
function HockeyBarrierFort({fort}: {fort: SnowFortDef}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;

  return (
    <RigidBody type="fixed" position={fort.position} rotation={[0, rotY, 0]} colliders={false}>
      <CuboidCollider args={[length / 2, height / 2, depth / 2]} position={[0, height / 2, 0]} />
      {/* White Rink Board */}
      <mesh position={[0, height * 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[length, height * 0.7, depth * 0.75]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
      {/* Yellow Kickplate */}
      <mesh position={[0, 0.14, 0]}>
        <boxGeometry args={[length + 0.04, 0.28, depth * 0.78]} />
        <meshStandardMaterial color="#facc15" roughness={0.4} />
      </mesh>
      {/* Red Top Rail */}
      <mesh position={[0, height * 0.72, 0]}>
        <boxGeometry args={[length + 0.06, 0.14, depth * 0.82]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
      {/* Translucent Physical Plexiglass Shield + Stanchion Posts */}
      <mesh position={[0, height * 0.95, 0]}>
        <boxGeometry args={[length * 0.96, height * 0.38, 0.1]} />
        <meshPhysicalMaterial
          color="#e0f2fe"
          transparent
          opacity={0.34}
          roughness={0.06}
          metalness={0.1}
          clearcoat={1}
          clearcoatRoughness={0.05}
        />
      </mesh>
      {[-length * 0.45, 0, length * 0.45].map((px, pi) => (
        <mesh key={pi} position={[px, height * 0.95, 0]}>
          <boxGeometry args={[0.07, height * 0.4, 0.14]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.65} />
        </mesh>
      ))}
    </RigidBody>
  );
}

/* =========================================================================
   THEME-SPECIFIC PERIMETER & LANDMARK SCENERY
   ========================================================================= */

function ArenaThemedProps({
  arenaId,
  arenaRadius,
  paused,
}: {
  arenaId: ArenaId;
  arenaRadius: number;
  paused: boolean;
}) {
  const crystalSpinRef = useRef<THREE.Group>(null);
  const auroraRef = useRef<THREE.Group>(null);
  const bannerRefs = useRef<Array<THREE.Mesh | null>>([]);
  const torchRefs = useRef<Array<THREE.Mesh | null>>([]);
  const iceFloeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const smokeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const trafficRedRef = useRef<THREE.MeshStandardMaterial>(null);
  const trafficYellowRef = useRef<THREE.MeshStandardMaterial>(null);
  const trafficGreenRef = useRef<THREE.MeshStandardMaterial>(null);

  const extendingRoadTex = useMemo(
    () => (arenaId === 'alpine_village' ? createExtendingRoadTexture() : null),
    [arenaId],
  );
  const oceanMat = useMemo(
    () => (arenaId === 'glacier_maze' ? createArcticOceanMaterial() : null),
    [arenaId],
  );
  const auroraMat = useMemo(
    () => (arenaId === 'aurora_night' ? createAuroraRibbonMaterial() : null),
    [arenaId],
  );
  const glowTex = useMemo(() => createSoftGlowTexture(), []);

  useEffect(() => {
    return () => {
      extendingRoadTex?.dispose();
      oceanMat?.dispose();
      auroraMat?.dispose();
      glowTex.dispose();
    };
  }, [extendingRoadTex, oceanMat, auroraMat, glowTex]);

  useFrame(({clock}, delta) => {
    if (paused) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    if (oceanMat) {
      oceanMat.uniforms.uTime.value = t;
    }
    if (auroraMat) {
      auroraMat.uniforms.uTime.value = t;
    }
    if (crystalSpinRef.current) {
      crystalSpinRef.current.rotation.y += dt * 0.9;
      crystalSpinRef.current.position.y = 1.6 + Math.sin(t * 2.5) * 0.22;
    }
    if (auroraRef.current) {
      auroraRef.current.rotation.y = Math.sin(t * 0.18) * 0.18;
      auroraRef.current.position.y = 15 + Math.sin(t * 0.65) * 0.6;
    }
    for (let i = 0; i < bannerRefs.current.length; i++) {
      const b = bannerRefs.current[i];
      if (b) {
        b.rotation.y = Math.sin(t * 3.4 + i * 1.3) * 0.28;
        b.rotation.z = Math.cos(t * 2.6 + i) * 0.06;
      }
    }
    // Flickering medieval castle torches
    for (let i = 0; i < torchRefs.current.length; i++) {
      const f = torchRefs.current[i];
      if (f) {
        const flick = 0.88 + Math.sin(t * 14 + i * 2.3) * 0.14 + Math.cos(t * 23 + i) * 0.08;
        f.scale.set(flick, flick * 1.25, flick);
      }
    }
    // Gently bobbing arctic ice floes
    for (let i = 0; i < iceFloeRefs.current.length; i++) {
      const floe = iceFloeRefs.current[i];
      if (floe) {
        floe.position.y = -0.54 + Math.sin(t * 1.2 + i * 1.4) * 0.07;
        floe.rotation.z = Math.sin(t * 0.9 + i * 1.9) * 0.025;
      }
    }
    // Rising chimney smoke puffs on Ice Rink Ski Lodge
    for (let i = 0; i < smokeRefs.current.length; i++) {
      const sm = smokeRefs.current[i];
      if (sm) {
        const phase = (t * 0.32 + i * 0.25) % 1;
        sm.position.set(
          3.4 + Math.sin(t * 0.8 + i) * 0.55 * phase,
          7.6 + phase * 5.2,
          -(arenaRadius + 8) + Math.cos(t * 0.6 + i) * 0.4 * phase,
        );
        const sc = 0.45 + phase * 1.45;
        sm.scale.setScalar(sc);
        const m = sm.material as THREE.MeshStandardMaterial;
        if (m) m.opacity = Math.sin(phase * Math.PI) * 0.42;
      }
    }
    // Animated city traffic lights on Snowy Street
    if (trafficRedRef.current && trafficYellowRef.current && trafficGreenRef.current) {
      const cycle = t % 9;
      trafficGreenRef.current.emissiveIntensity = cycle < 4.5 ? 2.1 : 0.15;
      trafficYellowRef.current.emissiveIntensity = cycle >= 4.5 && cycle < 6.0 ? 2.0 : 0.12;
      trafficRedRef.current.emissiveIntensity = cycle >= 6.0 ? 2.2 : 0.15;
    }
  });

  // 1. SNOWY STREET (City Buildings, Traffic Lights, Street Lamps, Seamlessly Extending Roads)
  if (arenaId === 'alpine_village') {
    const floorSpan = arenaRadius * 2.12; // 50.88
    const halfFloor = floorSpan / 2; // 25.44
    // Road width on main intersection is 0.42 * floorSpan = 21.37; extending texture has asphalt in middle 76%
    const extRoadTotalW = (floorSpan * 0.42) / 0.76; // ~28.12 (includes sidewalks on both sides)
    const extRoadLen = 84;
    const extCenter = halfFloor + extRoadLen / 2 - 0.1;

    // Buildings cleanly positioned behind the curbs on all 4 blocks + lining the extending avenues
    const buildings: Array<{x: number; z: number; w: number; h: number; d: number; color: string; awning?: string}> = [
      // NW Block & Extending North/West Avenues
      {x: -22, z: -22, w: 9, h: 11, d: 9, color: '#b45309', awning: '#dc2626'},
      {x: -35, z: -21, w: 9, h: 15, d: 9, color: '#475569'},
      {x: -48, z: -21, w: 9, h: 12, d: 9, color: '#1e40af', awning: '#f59e0b'},
      {x: -21, z: -35, w: 9, h: 9, d: 9, color: '#7c2d12', awning: '#16a34a'},
      {x: -21, z: -48, w: 9, h: 14, d: 9, color: '#334155'},
      // NE Block & Extending North/East Avenues
      {x: 22, z: -22, w: 9, h: 13, d: 9, color: '#1e3a8a', awning: '#f59e0b'},
      {x: 35, z: -21, w: 9, h: 10, d: 9, color: '#991b1b'},
      {x: 48, z: -21, w: 9, h: 16, d: 9, color: '#065f46'},
      {x: 21, z: -35, w: 9, h: 16, d: 9, color: '#334155'},
      {x: 21, z: -48, w: 9, h: 11, d: 9, color: '#9a3412', awning: '#ef4444'},
      // SW Block & Extending South/West Avenues
      {x: -22, z: 22, w: 9, h: 12, d: 9, color: '#065f46', awning: '#ef4444'},
      {x: -35, z: 21, w: 9, h: 14, d: 9, color: '#64748b'},
      {x: -48, z: 21, w: 9, h: 11, d: 9, color: '#92400e'},
      {x: -21, z: 35, w: 9, h: 10, d: 9, color: '#92400e'},
      {x: -21, z: 48, w: 9, h: 15, d: 9, color: '#475569'},
      // SE Block & Extending South/East Avenues
      {x: 22, z: 22, w: 9, h: 10, d: 9, color: '#6d28d9', awning: '#0ea5e9'},
      {x: 35, z: 21, w: 9, h: 16, d: 9, color: '#334155'},
      {x: 48, z: 21, w: 9, h: 13, d: 9, color: '#b45309'},
      {x: 21, z: 35, w: 9, h: 12, d: 9, color: '#9a3412'},
      {x: 21, z: 48, w: 9, h: 14, d: 9, color: '#1e3a8a'},
    ];

    return (
      <group>
        {/* Flat Snowy Urban Sidewalk Ground Extending Beyond Arena */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]} receiveShadow>
          <planeGeometry args={[220, 220]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.95} />
        </mesh>

        {/* 4 Seamlessly Extending Asphalt Avenues (North, South, East, West) with Curbs & Lane Markings */}
        {extendingRoadTex && (
          <>
            {/* North Avenue */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -extCenter]} receiveShadow>
              <planeGeometry args={[extRoadTotalW, extRoadLen]} />
              <meshStandardMaterial map={extendingRoadTex} roughness={0.9} />
            </mesh>
            {/* South Avenue */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, extCenter]} receiveShadow>
              <planeGeometry args={[extRoadTotalW, extRoadLen]} />
              <meshStandardMaterial map={extendingRoadTex} roughness={0.9} />
            </mesh>
            {/* West Avenue */}
            <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[-extCenter, -0.02, 0]} receiveShadow>
              <planeGeometry args={[extRoadTotalW, extRoadLen]} />
              <meshStandardMaterial map={extendingRoadTex} roughness={0.9} />
            </mesh>
            {/* East Avenue */}
            <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[extCenter, -0.02, 0]} receiveShadow>
              <planeGeometry args={[extRoadTotalW, extRoadLen]} />
              <meshStandardMaterial map={extendingRoadTex} roughness={0.9} />
            </mesh>
          </>
        )}

        {/* City Apartment & Storefront Buildings */}
        {buildings.map((b, i) => (
          <group key={i} position={[b.x, 0, b.z]}>
            <mesh position={[0, b.h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[b.w, b.h, b.d]} />
              <meshStandardMaterial color={b.color} roughness={0.85} />
            </mesh>
            {/* Snow-covered Flat Roof */}
            <mesh position={[0, b.h + 0.18, 0]}>
              <boxGeometry args={[b.w + 0.3, 0.36, b.d + 0.3]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.9} />
            </mesh>
            {/* Glowing Warm Apartment Windows (2 rows) */}
            {[b.h * 0.38, b.h * 0.68].map((wy, wi) => (
              <React.Fragment key={wi}>
                <mesh position={[0, wy, b.d / 2 + 0.06]}>
                  <boxGeometry args={[b.w * 0.65, 1.3, 0.08]} />
                  <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={0.9} />
                </mesh>
                <mesh position={[0, wy, -b.d / 2 - 0.06]}>
                  <boxGeometry args={[b.w * 0.65, 1.3, 0.08]} />
                  <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={0.9} />
                </mesh>
                <mesh position={[b.w / 2 + 0.06, wy, 0]}>
                  <boxGeometry args={[0.08, 1.3, b.d * 0.65]} />
                  <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={0.9} />
                </mesh>
                <mesh position={[-b.w / 2 - 0.06, wy, 0]}>
                  <boxGeometry args={[0.08, 1.3, b.d * 0.65]} />
                  <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={0.9} />
                </mesh>
              </React.Fragment>
            ))}
            {/* Colorful Shop Awning */}
            {b.awning && (
              <mesh position={[0, 2.8, b.z < 0 ? b.d / 2 + 0.6 : -b.d / 2 - 0.6]}>
                <boxGeometry args={[b.w * 0.8, 0.45, 1.2]} />
                <meshStandardMaterial color={b.awning} roughness={0.6} />
              </mesh>
            )}
          </group>
        ))}

        {/* 4 Corner Traffic Lights */}
        {[
          [-12.5, 0, -12.5, Math.PI / 4],
          [12.5, 0, -12.5, -Math.PI / 4],
          [-12.5, 0, 12.5, (3 * Math.PI) / 4],
          [12.5, 0, 12.5, (-3 * Math.PI) / 4],
        ].map(([tx, ty, tz, rot], i) => (
          <group key={i} position={[tx, ty, tz]} rotation={[0, rot, 0]}>
            <mesh position={[0, 2.7, 0]} castShadow>
              <cylinderGeometry args={[0.11, 0.14, 5.4, 8]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
            </mesh>
            <mesh position={[0, 4.9, 0.8]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.08, 0.08, 1.8, 8]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
            </mesh>
            {/* Traffic Signal Housing */}
            <mesh position={[0, 4.7, 1.35]} castShadow>
              <boxGeometry args={[0.45, 1.25, 0.45]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
            <mesh position={[0, 5.05, 1.59]}>
              <sphereGeometry args={[0.13, 8, 8]} />
              <meshStandardMaterial
                ref={i === 0 ? trafficRedRef : undefined}
                color="#ef4444"
                emissive="#ef4444"
                emissiveIntensity={1.6}
              />
            </mesh>
            <mesh position={[0, 4.7, 1.59]}>
              <sphereGeometry args={[0.13, 8, 8]} />
              <meshStandardMaterial
                ref={i === 0 ? trafficYellowRef : undefined}
                color="#facc15"
                emissive="#eab308"
                emissiveIntensity={0.4}
              />
            </mesh>
            <mesh position={[0, 4.35, 1.59]}>
              <sphereGeometry args={[0.13, 8, 8]} />
              <meshStandardMaterial
                ref={i === 0 ? trafficGreenRef : undefined}
                color="#22c55e"
                emissive="#22c55e"
                emissiveIntensity={1.6}
              />
            </mesh>
          </group>
        ))}

        {/* Warm Vintage Street Lamps lining the Sidewalk Curbs along All 4 Avenues */}
        {[
          // East-West Avenue curbs
          [-20, 0, -11.8],
          [-32, 0, -11.8],
          [-44, 0, -11.8],
          [20, 0, -11.8],
          [32, 0, -11.8],
          [44, 0, -11.8],
          [-20, 0, 11.8],
          [-32, 0, 11.8],
          [-44, 0, 11.8],
          [20, 0, 11.8],
          [32, 0, 11.8],
          [44, 0, 11.8],
          // North-South Avenue curbs
          [-11.8, 0, -20],
          [-11.8, 0, -32],
          [-11.8, 0, -44],
          [11.8, 0, -20],
          [11.8, 0, -32],
          [11.8, 0, -44],
          [-11.8, 0, 20],
          [-11.8, 0, 32],
          [-11.8, 0, 44],
          [11.8, 0, 20],
          [11.8, 0, 32],
          [11.8, 0, 44],
        ].map(([lx, ly, lz], i) => (
          <group key={i} position={[lx, ly, lz]}>
            <mesh position={[0, 2.2, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.1, 4.4, 8]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
            <mesh position={[0, 4.5, 0]}>
              <sphereGeometry args={[0.28, 10, 10]} />
              <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.8} />
            </mesh>
            <sprite position={[0, 4.5, 0]} scale={[2.4, 2.4, 1]}>
              <spriteMaterial
                map={glowTex}
                color="#fde68a"
                transparent
                opacity={0.52}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
          </group>
        ))}
      </group>
    );
  }

  // 2. CASTLE YARD (Stone Curtain Walls, 4 Corner Watchtowers, Waving Banners, Torches)
  if (arenaId === 'frost_fortress') {
    const wallR = arenaRadius + 1.4;
    return (
      <group>
        {/* Octagonal Stone Castle Curtain Wall */}
        {Array.from({length: 8}).map((_, i) => {
          const ang = (i * Math.PI * 2) / 8;
          const wx = Math.sin(ang) * wallR;
          const wz = Math.cos(ang) * wallR;
          const segLen = 2 * wallR * Math.tan(Math.PI / 8) + 0.6;
          return (
            <group key={i} position={[wx, 0, wz]} rotation={[0, ang, 0]}>
              <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[segLen, 4.4, 1.5]} />
                <meshStandardMaterial color="#94a3b8" roughness={0.9} flatShading />
              </mesh>
              <mesh position={[0, 4.5, 0]}>
                <boxGeometry args={[segLen, 0.25, 1.7]} />
                <meshStandardMaterial color="#f1f5f9" roughness={0.85} />
              </mesh>
              {/* Flickering Glowing Wall Torch */}
              <mesh
                ref={(el) => {
                  torchRefs.current[i] = el;
                }}
                position={[0, 3.25, -0.9]}>
                <coneGeometry args={[0.24, 0.52, 8]} />
                <meshStandardMaterial color="#fde047" emissive="#f97316" emissiveIntensity={2.1} />
              </mesh>
              <sprite position={[0, 3.35, -0.95]} scale={[2.2, 2.2, 1]}>
                <spriteMaterial
                  map={glowTex}
                  color="#fb923c"
                  transparent
                  opacity={0.55}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </sprite>
            </group>
          );
        })}

        {/* 4 Corner Castle Watchtowers with Waving Crimson Banners */}
        {[
          [-17.5, 0, -17.5],
          [17.5, 0, -17.5],
          [-17.5, 0, 17.5],
          [17.5, 0, 17.5],
        ].map(([tx, ty, tz], i) => (
          <group key={i} position={[tx, ty, tz]}>
            <mesh position={[0, 4.0, 0]} castShadow>
              <cylinderGeometry args={[2.1, 2.4, 8.0, 8]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.85} flatShading />
            </mesh>
            <mesh position={[0, 9.2, 0]} castShadow>
              <coneGeometry args={[2.7, 3.0, 8]} />
              <meshStandardMaterial color="#1d4ed8" roughness={0.5} />
            </mesh>
            <mesh
              ref={(el) => {
                bannerRefs.current[i] = el;
              }}
              position={[0.8, 10.6, 0]}>
              <boxGeometry args={[1.6, 0.75, 0.08]} />
              <meshStandardMaterial color="#ef4444" emissive="#b91c1c" emissiveIntensity={0.35} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  // 3. NEON NIGHT (Aurora Borealis, Glowing Crystal Obelisks, Neon Perimeter Rails)
  if (arenaId === 'aurora_night') {
    const railR = arenaRadius + 1.0;
    return (
      <group>
        {/* Overhead Shimmering GLSL Northern Lights (Aurora Borealis) Curtains */}
        <group ref={auroraRef} position={[0, 15, 0]}>
          {auroraMat &&
            [-9, 0, 9].map((zOff, i) => (
              <mesh
                key={i}
                position={[0, i * 1.8, zOff]}
                rotation={[0.15, i * 0.45, 0]}
                material={auroraMat}>
                <cylinderGeometry
                  args={[22 + i * 3.5, 22 + i * 3.5, 8.5, 48, 1, true, 0, Math.PI * 1.35]}
                />
              </mesh>
            ))}
        </group>

        {/* 6 Glowing Crystal Obelisks & Neon Energy Rails at Hexagon Vertices */}
        {Array.from({length: 6}).map((_, i) => {
          const ang = (i * Math.PI * 2) / 6;
          const nextAng = ((i + 1) * Math.PI * 2) / 6;
          const midAng = (ang + nextAng) / 2;
          const edgeLen = railR;
          return (
            <React.Fragment key={i}>
              <group position={[Math.cos(ang) * railR, 0, Math.sin(ang) * railR]}>
                <mesh position={[0, 1.5, 0]} castShadow>
                  <cylinderGeometry args={[0.5, 0.8, 3.0, 6]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.6} />
                </mesh>
                <mesh position={[0, 3.8, 0]} castShadow>
                  <octahedronGeometry args={[1.15, 0]} />
                  <meshStandardMaterial
                    color="#34d399"
                    emissive="#10b981"
                    emissiveIntensity={1.5}
                    roughness={0.18}
                  />
                </mesh>
              </group>
              {/* Glowing Energy Barrier Rail */}
              <mesh
                position={[
                  Math.cos(midAng) * railR * 0.866,
                  1.1,
                  Math.sin(midAng) * railR * 0.866,
                ]}
                rotation={[0, -midAng + Math.PI / 2, 0]}>
                <boxGeometry args={[edgeLen, 0.18, 0.18]} />
                <meshStandardMaterial
                  color="#22d3ee"
                  emissive="#06b6d4"
                  emissiveIntensity={1.4}
                />
              </mesh>
            </React.Fragment>
          );
        })}
      </group>
    );
  }

  // 4. ICE RINK (Pro Hockey Rink Perimeter Dasher Boards + Ski Lodge + Spinning Crystal)
  if (arenaId === 'frozen_lake') {
    const segs = 32;
    const r = arenaRadius + 0.9;
    const segLen = 2 * r * Math.tan(Math.PI / segs) + 0.1;
    return (
      <group>
        {/* Circular Pro Hockey Rink Dasher Boards + Clear Plexiglass */}
        {Array.from({length: segs}).map((_, i) => {
          const ang = (i / segs) * Math.PI * 2;
          return (
            <group
              key={i}
              position={[Math.sin(ang) * r, 0, Math.cos(ang) * r]}
              rotation={[0, ang, 0]}>
              <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
                <boxGeometry args={[segLen, 1.3, 0.35]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.16, -0.05]}>
                <boxGeometry args={[segLen, 0.28, 0.32]} />
                <meshStandardMaterial color="#facc15" roughness={0.4} />
              </mesh>
              <mesh position={[0, 1.34, 0]}>
                <boxGeometry args={[segLen, 0.14, 0.42]} />
                <meshStandardMaterial color="#dc2626" roughness={0.4} />
              </mesh>
              <mesh position={[0, 2.05, 0]}>
                <boxGeometry args={[segLen, 1.3, 0.08]} />
                <meshStandardMaterial color="#e0f2fe" transparent opacity={0.28} roughness={0.1} />
              </mesh>
            </group>
          );
        })}

        {/* Floating Spinning Glacier Crystal Monument at Center */}
        <group ref={crystalSpinRef} position={[0, 1.6, 0]}>
          <mesh castShadow>
            <octahedronGeometry args={[0.9, 0]} />
            <meshStandardMaterial
              color="#7dd3fc"
              emissive="#0284c7"
              emissiveIntensity={0.95}
              metalness={0.4}
              roughness={0.12}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.65, 0.08, 8, 32]} />
            <meshStandardMaterial color="#e0f2fe" emissive="#38bdf8" emissiveIntensity={0.8} />
          </mesh>
        </group>

        {/* Cozy Lakeside Timber Ski Lodge */}
        <group position={[0, 0, -(arenaRadius + 8)]}>
          <mesh position={[0, 2.6, 0]} castShadow>
            <boxGeometry args={[12, 5.2, 6]} />
            <meshStandardMaterial color="#78350f" roughness={0.85} />
          </mesh>
          <mesh position={[0, 6.4, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[8.8, 3.6, 4]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.8} />
          </mesh>
          <mesh position={[0, 2.6, 3.06]}>
            <boxGeometry args={[6.5, 2.2, 0.1]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.3} />
          </mesh>
          {/* Stone Chimney */}
          <mesh position={[3.4, 6.2, 0]} castShadow>
            <boxGeometry args={[1.2, 3.2, 1.2]} />
            <meshStandardMaterial color="#64748b" roughness={0.92} />
          </mesh>
        </group>
        {/* Rising Chimney Smoke Puffs */}
        {[0, 1, 2, 3].map((si) => (
          <mesh
            key={`smoke-${si}`}
            ref={(el) => {
              smokeRefs.current[si] = el;
            }}
            position={[3.4, 8 + si, -(arenaRadius + 8)]}>
            <dodecahedronGeometry args={[0.55, 1]} />
            <meshStandardMaterial
              color="#e2e8f0"
              transparent
              opacity={0.35}
              roughness={1}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  // 5. FROST PORT (Dark Icy Ocean Water, Ice Floes, Harbor Gantry Cranes, Steel Pier Bollards)
  if (arenaId === 'glacier_maze') {
    const dockSize = arenaRadius * 2.12;
    const bollardOff = arenaRadius * 0.96;
    return (
      <group>
        {/* Animated GLSL Freezing Arctic Ocean Water Surrounding the Pier */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.65, 0]}
          material={oceanMat ?? undefined}>
          <planeGeometry args={[220, 220]} />
          {!oceanMat && (
            <meshStandardMaterial color="#0c4a6e" roughness={0.22} metalness={0.35} />
          )}
        </mesh>

        {/* Concrete Pier Apron Side Walls dipping into the Ocean (top at y = -0.08 to prevent z-fighting) */}
        <mesh position={[0, -0.58, 0]} receiveShadow>
          <boxGeometry args={[dockSize + 1.2, 1.0, dockSize + 1.2]} />
          <meshStandardMaterial color="#334155" roughness={0.9} />
        </mesh>

        {/* Gently Bobbing Floating Ice Floes in the Harbor Water */}
        {[
          [-32, -0.55, -14, 4.5, 3.2],
          [33, -0.55, 10, 5.2, 3.8],
          [-16, -0.55, 34, 6.0, 3.5],
          [20, -0.55, -33, 4.8, 4.0],
          [38, -0.55, -22, 3.8, 3.0],
          [-36, -0.55, 24, 4.2, 3.4],
        ].map(([ix, iy, iz, sx], i) => (
          <mesh
            key={i}
            ref={(el) => {
              iceFloeRefs.current[i] = el;
            }}
            position={[ix, iy, iz]}
            rotation={[0, i * 0.8, 0]}
            receiveShadow>
            <cylinderGeometry args={[sx, sx * 1.1, 0.34, 7]} />
            <meshPhysicalMaterial
              color="#e0f2fe"
              roughness={0.55}
              clearcoat={0.5}
              clearcoatRoughness={0.25}
            />
          </mesh>
        ))}

        {/* 2 Tall Orange/Yellow Industrial Harbor Gantry Cranes */}
        {[
          [0, 0, -16.5],
          [0, 0, 16.5],
        ].map(([cx, cy, cz], i) => (
          <group key={i} position={[cx, cy, cz]}>
            <mesh position={[-13.5, 4.5, 0]} castShadow>
              <boxGeometry args={[0.9, 9.0, 0.9]} />
              <meshStandardMaterial color="#ea580c" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[13.5, 4.5, 0]} castShadow>
              <boxGeometry args={[0.9, 9.0, 0.9]} />
              <meshStandardMaterial color="#ea580c" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Overhead Crane Boom */}
            <mesh position={[0, 8.8, 0]} castShadow>
              <boxGeometry args={[30, 1.1, 1.2]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.4} />
            </mesh>
            {/* Hanging Crane Trolley */}
            <mesh position={[i === 0 ? -3.5 : 3.5, 7.8, 0]}>
              <boxGeometry args={[2.2, 0.9, 1.4]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Yellow Iron Mooring Bollards along Pier Perimeter */}
        {[
          [-bollardOff, 0, -bollardOff],
          [bollardOff, 0, -bollardOff],
          [-bollardOff, 0, bollardOff],
          [bollardOff, 0, bollardOff],
          [0, 0, -bollardOff],
          [0, 0, bollardOff],
          [-bollardOff, 0, 0],
          [bollardOff, 0, 0],
        ].map(([bx, by, bz], i) => (
          <group key={i} position={[bx, by, bz]}>
            <mesh position={[0, 0.55, 0]} castShadow>
              <cylinderGeometry args={[0.28, 0.36, 1.1, 10]} />
              <meshStandardMaterial color="#eab308" roughness={0.4} metalness={0.5} />
            </mesh>
            <mesh position={[0, 1.05, 0]}>
              <cylinderGeometry args={[0.4, 0.4, 0.16, 10]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  // 6. SNOW BOWL (Default: 4 Detailed Snowmen Spectators with Hats, Scarves, Coal Eyes & Twig Arms)
  return (
    <group>
      {[
        [-16.5, 0, -16.5, Math.PI / 4, '#dc2626'],
        [16.5, 0, -16.5, -Math.PI / 4, '#2563eb'],
        [-16.5, 0, 16.5, (3 * Math.PI) / 4, '#16a34a'],
        [16.5, 0, 16.5, (-3 * Math.PI) / 4, '#ea580c'],
      ].map(([sx, sy, sz, rot, scarfCol], i) => (
        <group
          key={i}
          position={[sx as number, sy as number, sz as number]}
          rotation={[0, rot as number, 0]}>
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <sphereGeometry args={[0.62, 16, 14]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.3, 0]} castShadow receiveShadow>
            <sphereGeometry args={[0.45, 16, 14]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.88, 0]} castShadow receiveShadow>
            <sphereGeometry args={[0.3, 16, 14]} />
            <meshStandardMaterial color="#ffffff" roughness={0.85} />
          </mesh>
          {/* Carrot Nose */}
          <mesh position={[0, 1.88, 0.34]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.065, 0.28, 8]} />
            <meshStandardMaterial color="#f97316" roughness={0.6} />
          </mesh>
          {/* Coal Eyes & Buttons */}
          {[-0.1, 0.1].map((ex, ei) => (
            <mesh key={ei} position={[ex, 1.96, 0.26]}>
              <sphereGeometry args={[0.036, 8, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.4} />
            </mesh>
          ))}
          {[1.44, 1.28, 1.12].map((by, bi) => (
            <mesh key={bi} position={[0, by, 0.43]}>
              <sphereGeometry args={[0.04, 8, 8]} />
              <meshStandardMaterial color="#1e293b" roughness={0.6} />
            </mesh>
          ))}
          {/* Cozy Winter Scarf */}
          <mesh position={[0, 1.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.27, 0.065, 8, 16]} />
            <meshStandardMaterial color={scarfCol as string} roughness={0.85} />
          </mesh>
          {/* Classic Top Hat */}
          <mesh position={[0, 2.16, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.05, 14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 2.34, 0]} castShadow>
            <cylinderGeometry args={[0.21, 0.23, 0.34, 14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} />
          </mesh>
          {/* Twig Arms */}
          <mesh position={[-0.56, 1.38, 0]} rotation={[0, 0, 0.65]} castShadow>
            <cylinderGeometry args={[0.025, 0.035, 0.65, 6]} />
            <meshStandardMaterial color="#5c4033" roughness={0.95} />
          </mesh>
          <mesh position={[0.56, 1.38, 0]} rotation={[0, 0, -0.65]} castShadow>
            <cylinderGeometry args={[0.025, 0.035, 0.65, 6]} />
            <meshStandardMaterial color="#5c4033" roughness={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* =========================================================================
   MAIN ENVIRONMENT COMPONENT
   ========================================================================= */

export function SnowBowlEnvironment({
  paused,
  arenaId = 'snow_bowl',
}: {
  paused: boolean;
  arenaId?: ArenaId;
}) {
  const arenaMeta = getArenaMeta(arenaId);
  const arenaRadius = arenaMeta.radius || getConfig('arenaRadius');
  const activeForts = getArenaForts(arenaId);
  const floorTexture = useMemo(() => createArenaFloorTexture(arenaId), [arenaId]);
  const pbrMaps = useMemo(() => createArenaPbrMaps(arenaId), [arenaId]);
  const floodGlowTex = useMemo(() => createSoftGlowTexture(), []);

  useEffect(() => {
    return () => {
      floorTexture.dispose();
      pbrMaps.bumpMap.dispose();
      pbrMaps.roughnessMap.dispose();
      floodGlowTex.dispose();
    };
  }, [floorTexture, pbrMaps, floodGlowTex]);

  const showAlpineOuterHills =
    arenaId === 'snow_bowl' ||
    arenaId === 'frozen_lake' ||
    arenaId === 'frost_fortress' ||
    arenaId === 'aurora_night';
  const showSnowRimProps = arenaId === 'snow_bowl';
  const showPineTrees = arenaId === 'snow_bowl' || arenaId === 'frozen_lake';
  const showFloodlights = arenaId === 'snow_bowl' || arenaId === 'frozen_lake';

  // Outer undulated hills geometry (used for alpine/lake/castle/night maps)
  const outerBowlGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(140, 140, 56, 56);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const worldX = pos.getX(i);
      const worldZ = -pos.getY(i);
      const y = getOuterTerrainY(worldX, worldZ, arenaRadius);
      pos.setZ(i, y);
    }
    geom.computeVertexNormals();
    return geom;
  }, [arenaRadius]);

  // Scenery props & invisible physics boundary colliders
  const rimScenery = useMemo(() => {
    const rng = createSeededRandom(8812);
    const pines: Array<{pos: [number, number, number]; scale: number; yaw: number; tint: string}> = [];
    const rimMountains: Array<{pos: [number, number, number]; rotY: number; scaleX: number; scaleY: number; scaleZ: number; hasIce: boolean}> = [];
    const colliderSegs: Array<{pos: [number, number, number]; rotY: number; len: number}> = [];
    const rimIceWalls: Array<{pos: [number, number, number]; rotY: number; yawJitter: number; scale: number; tint: string}> = [];

    // Seamless invisible physics wall ring
    const segCount = 24;
    const wallR = arenaRadius + 0.55;
    const segLen = 2 * wallR * Math.tan(Math.PI / segCount) + 0.3;
    for (let i = 0; i < segCount; i++) {
      const angle = (i / segCount) * Math.PI * 2;
      colliderSegs.push({
        pos: [Math.sin(angle) * wallR, 0, Math.cos(angle) * wallR],
        rotY: angle,
        len: segLen,
      });
    }

    const iceTints = ['#48b2e3', '#5ec2ef', '#389dd1', '#75cff7'];
    const rimCount = 36;
    for (let i = 0; i < rimCount; i++) {
      const angle = (i / rimCount) * Math.PI * 2;
      const r = arenaRadius + 1.05 + (i % 2 === 0 ? 0.15 : 0.45);
      const wx = Math.sin(angle) * r;
      const wz = Math.cos(angle) * r;

      if (i % 2 === 0) {
        rimIceWalls.push({
          pos: [wx, -0.1, wz],
          rotY: angle,
          yawJitter: (rng() - 0.5) * 0.28,
          scale: 1.05 + rng() * 0.35,
          tint: iceTints[i % iceTints.length],
        });
      } else {
        rimMountains.push({
          pos: [wx, -0.18, wz],
          rotY: angle + rng() * 0.5,
          scaleX: 2.3 + rng() * 0.7,
          scaleY: 1.5 + rng() * 0.85,
          scaleZ: 1.8 + rng() * 0.5,
          hasIce: rng() > 0.45,
        });
      }
    }

    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const r = arenaRadius + 7.5 + rng() * 10;
      const wx = Math.sin(angle) * r;
      const wz = Math.cos(angle) * r;
      const wy = getOuterTerrainY(wx, wz, arenaRadius) - 0.5;
      rimMountains.push({
        pos: [wx, wy, wz],
        rotY: rng() * Math.PI * 2,
        scaleX: 3.4 + rng() * 1.8,
        scaleY: 2.6 + rng() * 2.1,
        scaleZ: 3.2 + rng() * 1.6,
        hasIce: false,
      });
    }

    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.12;
      const r = arenaRadius + 5.2 + rng() * 13;
      const wx = Math.sin(angle) * r;
      const wz = Math.cos(angle) * r;
      const wy = getOuterTerrainY(wx, wz, arenaRadius) - 0.25;
      pines.push({
        pos: [wx, wy, wz],
        scale: 0.85 + rng() * 0.6,
        yaw: rng() * Math.PI * 2,
        tint: rng() > 0.5 ? '#166534' : '#14532d',
      });
    }

    return {pines, rimMountains, colliderSegs, rimIceWalls};
  }, [arenaRadius]);

  const towerPositions: Array<[number, number, number]> = useMemo(() => {
    const r = arenaRadius + 3.6;
    const coords: Array<[number, number]> = [
      [-r * 0.72, -r * 0.72],
      [r * 0.72, -r * 0.72],
      [-r * 0.72, r * 0.72],
      [r * 0.72, r * 0.72],
    ];
    return coords.map(([wx, wz]) => [
      wx,
      Math.max(0, getOuterTerrainY(wx, wz, arenaRadius) - 0.2),
      wz,
    ]);
  }, [arenaRadius]);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const foliageMidRef = useRef<THREE.InstancedMesh>(null);
  const snowCapRef = useRef<THREE.InstancedMesh>(null);
  const pineGroupRef = useRef<THREE.Group>(null);

  // Distant horizon alpine mountain ring for realistic depth
  const distantPeaks = useMemo(() => {
    const rng = createSeededRandom(44201);
    return Array.from({length: 22}, (_, i) => {
      const ang = (i / 22) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const dist = 78 + rng() * 24;
      const h = 18 + rng() * 22;
      const rad = 14 + rng() * 14;
      return {
        x: Math.sin(ang) * dist,
        z: Math.cos(ang) * dist,
        h,
        rad,
        rotY: rng() * Math.PI * 2,
      };
    });
  }, []);

  useEffect(() => {
    if (!showPineTrees) return;
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    rimScenery.pines.forEach((p, i) => {
      if (trunkRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 1.0 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale, p.scale, p.scale);
        d.updateMatrix();
        trunkRef.current.setMatrixAt(i, d.matrix);
      }
      if (foliageRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 2.4 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale * 1.15, p.scale * 0.85, p.scale * 1.15);
        d.updateMatrix();
        foliageRef.current.setMatrixAt(i, d.matrix);
        col.set(p.tint);
        foliageRef.current.setColorAt(i, col);
      }
      if (foliageMidRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 3.55 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw + 0.5, 0);
        d.scale.set(p.scale * 0.86, p.scale * 0.78, p.scale * 0.86);
        d.updateMatrix();
        foliageMidRef.current.setMatrixAt(i, d.matrix);
        col.set(p.tint).offsetHSL(0, 0.02, 0.04);
        foliageMidRef.current.setColorAt(i, col);
      }
      if (snowCapRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 4.55 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale * 0.62, p.scale * 0.62, p.scale * 0.62);
        d.updateMatrix();
        snowCapRef.current.setMatrixAt(i, d.matrix);
      }
    });
    if (trunkRef.current) trunkRef.current.instanceMatrix.needsUpdate = true;
    if (foliageRef.current) {
      foliageRef.current.instanceMatrix.needsUpdate = true;
      if (foliageRef.current.instanceColor) {
        foliageRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (foliageMidRef.current) {
      foliageMidRef.current.instanceMatrix.needsUpdate = true;
      if (foliageMidRef.current.instanceColor) {
        foliageMidRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (snowCapRef.current) snowCapRef.current.instanceMatrix.needsUpdate = true;
  }, [rimScenery.pines, showPineTrees]);

  // Subtle ambient breeze sway on pine forest
  useFrame(({clock}) => {
    if (paused || !pineGroupRef.current) return;
    const t = clock.getElapsedTime();
    pineGroupRef.current.rotation.z = Math.sin(t * 0.85) * 0.004;
    pineGroupRef.current.rotation.x = Math.cos(t * 0.65) * 0.003;
  });

  const pennantColors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981'];

  // For square maps (Snowy Street & Frost Port), render a crisp square PlaneGeometry so road/dock UVs align 1:1
  const isSquareMap = arenaMeta.sides === 4;
  const useGlossyPhysicalFloor =
    arenaId === 'frozen_lake' || arenaId === 'aurora_night';

  return (
    <group>
      {/* Procedural GLSL Atmospheric Sky Dome (clouds, sun/moon halo, stars) */}
      <AtmosphericSkyDome arenaId={arenaId} paused={paused} />

      {/* Flat physical ground slab (>= 0.5 thick) for stable Rapier stepping */}
      <RigidBody type="fixed" name="snow-floor" friction={arenaMeta.slippery ? 0.25 : 0.8} colliders={false}>
        <CuboidCollider args={[arenaRadius + 4, 0.5, arenaRadius + 4]} position={[0, -0.5, 0]} />
        {isSquareMap ? (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
            <planeGeometry args={[arenaRadius * 2.12, arenaRadius * 2.12]} />
            <meshStandardMaterial
              map={floorTexture}
              bumpMap={pbrMaps.bumpMap}
              bumpScale={pbrMaps.bumpScale}
              roughnessMap={pbrMaps.roughnessMap}
              color={arenaMeta.floorTint}
              roughness={1.0}
              metalness={arenaMeta.floorMetalness}
            />
          </mesh>
        ) : (
          <mesh
            rotation={[-Math.PI / 2, 0, arenaMeta.shapeRotation]}
            position={[0, 0, 0]}
            receiveShadow>
            <circleGeometry args={[arenaRadius + 1.6, arenaMeta.sides]} />
            {useGlossyPhysicalFloor ? (
              <meshPhysicalMaterial
                map={floorTexture}
                bumpMap={pbrMaps.bumpMap}
                bumpScale={pbrMaps.bumpScale}
                roughnessMap={pbrMaps.roughnessMap}
                color={arenaMeta.floorTint}
                roughness={0.85}
                metalness={arenaMeta.floorMetalness}
                clearcoat={arenaId === 'frozen_lake' ? 0.92 : 0.72}
                clearcoatRoughness={arenaId === 'frozen_lake' ? 0.1 : 0.18}
              />
            ) : (
              <meshStandardMaterial
                map={floorTexture}
                bumpMap={pbrMaps.bumpMap}
                bumpScale={pbrMaps.bumpScale}
                roughnessMap={pbrMaps.roughnessMap}
                color={arenaMeta.floorTint}
                roughness={1.0}
                metalness={arenaMeta.floorMetalness}
              />
            )}
          </mesh>
        )}
      </RigidBody>

      {/* Theme-Specific Animated Landmarks, Buildings, Cranes, Towers, Ocean & Props */}
      <ArenaThemedProps arenaId={arenaId} arenaRadius={arenaRadius} paused={paused} />

      {/* Undulated Outer Terrain Hills + Distant Snow-Capped Alpine Peaks */}
      {showAlpineOuterHills && (
        <>
          <mesh
            geometry={outerBowlGeometry}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow>
            <meshStandardMaterial color={arenaMeta.outerColor} roughness={0.94} />
          </mesh>
          <group>
            {distantPeaks.map((pk, idx) => (
              <group key={`dist-pk-${idx}`} position={[pk.x, -2.5, pk.z]} rotation={[0, pk.rotY, 0]}>
                <mesh position={[0, pk.h * 0.5, 0]}>
                  <coneGeometry args={[pk.rad, pk.h, 7]} />
                  <meshStandardMaterial
                    color={arenaId === 'aurora_night' ? '#0f172a' : arenaId === 'frost_fortress' ? '#6b5b7b' : '#6f94b8'}
                    roughness={0.95}
                    flatShading
                  />
                </mesh>
                <mesh position={[0, pk.h * 0.82, 0]}>
                  <coneGeometry args={[pk.rad * 0.42, pk.h * 0.42, 7]} />
                  <meshStandardMaterial
                    color={arenaId === 'aurora_night' ? '#334155' : arenaId === 'frost_fortress' ? '#f5d0d8' : '#e8f3fc'}
                    roughness={0.85}
                    flatShading
                  />
                </mesh>
              </group>
            ))}
          </group>
        </>
      )}

      {/* Seamless Physics Boundary Colliders */}
      {rimScenery.colliderSegs.map((seg, idx) => (
        <RigidBody
          key={`wall-col-${idx}`}
          type="fixed"
          position={seg.pos}
          rotation={[0, seg.rotY, 0]}
          colliders={false}>
          <CuboidCollider args={[seg.len * 0.5, 2.5, 0.7]} position={[0, 1.8, 0]} />
        </RigidBody>
      ))}

      {/* Snow Bowl Rim Ice Walls & Snow Mountains (Only on Snow Bowl) */}
      {showSnowRimProps &&
        rimScenery.rimIceWalls.map((ice, idx) => (
          <group
            key={`rim-ice-${idx}`}
            position={ice.pos}
            rotation={[0, ice.rotY + ice.yawJitter, 0]}
            scale={ice.scale}>
            <mesh position={[0, 0.25, 0]} scale={[2.2, 0.45, 1.15]} receiveShadow>
              <dodecahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color="#a8c9e6" roughness={0.92} flatShading />
            </mesh>
            <mesh position={[-0.95, 0.9, 0.08]} rotation={[0.06, 0.3, 0.14]} scale={[0.85, 1, 0.72]} castShadow receiveShadow>
              <coneGeometry args={[0.82, 2.0, 6]} />
              <meshStandardMaterial color={ice.tint} roughness={0.28} metalness={0.14} flatShading />
            </mesh>
            <mesh position={[0, 1.25, -0.05]} rotation={[-0.04, 0.1, 0]} scale={[1.0, 1, 0.78]} castShadow receiveShadow>
              <coneGeometry args={[0.98, 2.65, 6]} />
              <meshStandardMaterial color="#7dd3fc" roughness={0.24} metalness={0.12} flatShading />
            </mesh>
            <mesh position={[0.98, 0.88, 0.05]} rotation={[0.05, -0.25, -0.15]} scale={[0.82, 1, 0.72]} castShadow receiveShadow>
              <coneGeometry args={[0.8, 1.95, 6]} />
              <meshStandardMaterial color={ice.tint} roughness={0.28} metalness={0.14} flatShading />
            </mesh>
          </group>
        ))}

      {showSnowRimProps &&
        rimScenery.rimMountains.map((mt, idx) => (
          <group key={`snow-mt-${idx}`} position={mt.pos} rotation={[0, mt.rotY, 0]}>
            <mesh position={[0, mt.scaleY * 0.42, 0]} scale={[mt.scaleX, mt.scaleY * 0.65, mt.scaleZ]} castShadow receiveShadow>
              <coneGeometry args={[1, 1.65, 7]} />
              <meshStandardMaterial color="#87aecf" roughness={0.94} flatShading />
            </mesh>
            <mesh position={[0, mt.scaleY * 0.78, 0]} scale={[mt.scaleX * 0.56, mt.scaleY * 0.44, mt.scaleZ * 0.56]} castShadow>
              <coneGeometry args={[1, 1.5, 7]} />
              <meshStandardMaterial color="#cde2f5" roughness={0.86} flatShading />
            </mesh>
            <mesh position={[mt.scaleX * 0.45, mt.scaleY * 0.24, mt.scaleZ * 0.2]} scale={[mt.scaleX * 0.55, mt.scaleY * 0.42, mt.scaleZ * 0.55]} receiveShadow>
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial color="#a6c8e4" roughness={0.92} flatShading />
            </mesh>
            {mt.hasIce && (
              <mesh position={[-mt.scaleX * 0.38, mt.scaleY * 0.45, -mt.scaleZ * 0.15]} rotation={[0.08, 0.4, 0.18]} castShadow>
                <coneGeometry args={[0.55, 1.45, 5]} />
                <meshStandardMaterial color="#5bb7e8" roughness={0.28} metalness={0.12} flatShading />
              </mesh>
            )}
          </group>
        ))}

      {/* Theme-Specific Interior Cover Obstacles */}
      {activeForts.map((fort, idx) => {
        if (arenaId === 'alpine_village') {
          return <StreetFort key={fort.id} fort={fort} index={idx} />;
        }
        if (arenaId === 'frost_fortress') {
          return <CastleBattlementFort key={fort.id} fort={fort} />;
        }
        if (arenaId === 'glacier_maze') {
          return <ShippingContainerFort key={fort.id} fort={fort} index={idx} />;
        }
        if (arenaId === 'aurora_night') {
          return <NeonMonolithFort key={fort.id} fort={fort} index={idx} />;
        }
        if (arenaId === 'frozen_lake') {
          return <HockeyBarrierFort key={fort.id} fort={fort} />;
        }
        return fort.isIce ? (
          <CartoonIceWallFort key={fort.id} fort={fort} />
        ) : (
          <CartoonSnowMountainFort key={fort.id} fort={fort} />
        );
      })}

      {/* Stadium Floodlight Towers (Only on Snow Bowl & Ice Rink) */}
      {showFloodlights &&
        towerPositions.map((pos, idx) => (
          <group key={`tower-${idx}`} position={pos}>
            <mesh position={[0, 4.5, 0]} castShadow>
              <cylinderGeometry args={[0.22, 0.36, 9, 8]} />
              <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.4} />
            </mesh>
            <mesh position={[0, 9.1, 0]}>
              <boxGeometry args={[2.2, 0.8, 0.6]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} />
            </mesh>
            <mesh position={[0, 9.1, 0.32]}>
              <boxGeometry args={[1.9, 0.55, 0.1]} />
              <meshBasicMaterial color="#fef08a" />
            </mesh>
            <sprite position={[0, 9.1, 0.55]} scale={[4.8, 3.2, 1]}>
              <spriteMaterial
                map={floodGlowTex}
                color="#fef9c3"
                transparent
                opacity={0.48}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
            <mesh position={[0, 7.2, 0]}>
              <boxGeometry args={[1.4, 0.7, 0.08]} />
              <meshStandardMaterial color={pennantColors[idx % pennantColors.length]} roughness={0.6} />
            </mesh>
          </group>
        ))}

      {/* Instanced 3-Tiered Swaying Snowy Alpine Pine Trees (Only on Snow Bowl & Ice Rink) */}
      {showPineTrees && (
        <group ref={pineGroupRef}>
          <instancedMesh
            ref={trunkRef}
            args={[undefined, undefined, rimScenery.pines.length]}
            castShadow>
            <cylinderGeometry args={[0.16, 0.28, 2.2, 7]} />
            <meshStandardMaterial color="#4a3228" roughness={0.95} />
          </instancedMesh>
          <instancedMesh
            ref={foliageRef}
            args={[undefined, undefined, rimScenery.pines.length]}
            castShadow
            receiveShadow>
            <coneGeometry args={[1.6, 2.8, 7]} />
            <meshStandardMaterial roughness={0.86} flatShading />
          </instancedMesh>
          <instancedMesh
            ref={foliageMidRef}
            args={[undefined, undefined, rimScenery.pines.length]}
            castShadow
            receiveShadow>
            <coneGeometry args={[1.38, 2.5, 7]} />
            <meshStandardMaterial roughness={0.84} flatShading />
          </instancedMesh>
          <instancedMesh
            ref={snowCapRef}
            args={[undefined, undefined, rimScenery.pines.length]}
            castShadow>
            <coneGeometry args={[1.25, 2.1, 7]} />
            <meshStandardMaterial color="#e6f2fc" roughness={0.82} flatShading />
          </instancedMesh>
        </group>
      )}

      {/* Atmospheric Horizon Haze (Matches Each Map's Sky Color!) & Drifting Snowflakes */}
      <HazeWall radius={66} height={22} color={arenaMeta.skyColor} />
      <SnowfallParticles paused={paused} />
    </group>
  );
}
