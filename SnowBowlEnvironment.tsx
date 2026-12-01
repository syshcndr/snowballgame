import {useFrame} from '@react-three/fiber';
import {CuboidCollider, RigidBody} from '@react-three/rapier';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {getConfig} from './constants';
import type {PickupDef, SnowFortDef} from './types';
import {createSeededRandom} from './utils';

/** Strategic snow-mountain & ice-wall cover formations inside the Snow Bowl. */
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

function createSnowBowlTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Cool glacial alpine snow base (prevents whiteout glare under stadium lighting)
  ctx.fillStyle = '#a8cbe8';
  ctx.fillRect(0, 0, size, size);

  const rng = createSeededRandom(202612);
  // Textured snow drift speckles & cool ice grain for strong depth contrast
  for (let i = 0; i < 20000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.5 + rng() * 3;
    const roll = rng();
    ctx.fillStyle =
      roll < 0.35 ? '#c6dff4' : roll < 0.72 ? '#91b9dd' : '#7ba6cf';
    ctx.fillRect(x, y, r, r);
  }

  // Stadium Snow Bowl concentric markings & radial sector lines
  const cx = size / 2;
  const cy = size / 2;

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

  // Center snowflake emblem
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

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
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

/** Drifting winter snowfall instanced particles. */
const SNOW_COUNT = 220;
const _snowDummy = new THREE.Object3D();

function SnowfallParticles({paused}: {paused: boolean}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const flakes = useMemo(() => {
    const rng = createSeededRandom(9941);
    return Array.from({length: SNOW_COUNT}, () => ({
      x: (rng() - 0.5) * 64,
      y: rng() * 18 + 1,
      z: (rng() - 0.5) * 64,
      speed: 1.6 + rng() * 2.2,
      drift: rng() * Math.PI * 2,
      scale: 0.06 + rng() * 0.08,
    }));
  }, []);

  useFrame(({clock}, delta) => {
    const mesh = meshRef.current;
    if (!mesh || paused) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();
    for (let i = 0; i < SNOW_COUNT; i++) {
      const f = flakes[i];
      f.y -= f.speed * dt;
      if (f.y < 0.1) {
        f.y = 18;
      }
      _snowDummy.position.set(
        f.x + Math.sin(t * 0.9 + f.drift) * 0.8,
        f.y,
        f.z + Math.cos(t * 0.7 + f.drift) * 0.8,
      );
      _snowDummy.scale.setScalar(f.scale);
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
      <icosahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#e0f2fe" transparent opacity={0.62} />
    </instancedMesh>
  );
}

/** Cartoonish sculpted Ice Wall fort (faceted crystal ice shards + snowdrift base). */
function CartoonIceWallFort({fort}: {fort: SnowFortDef}) {
  const longAxisX = fort.size[0] >= fort.size[2];
  const length = longAxisX ? fort.size[0] : fort.size[2];
  const depth = longAxisX ? fort.size[2] : fort.size[0];
  const height = fort.size[1];
  const rotY = longAxisX ? fort.rotationY : fort.rotationY + Math.PI / 2;

  const shards = [
    {x: -length * 0.34, z: 0.06, r: 0.48, h: height * 0.84, tilt: 0.08, tint: '#4cb5e6'},
    {x: -length * 0.14, z: -0.05, r: 0.58, h: height * 1.06, tilt: -0.05, tint: '#67c8f5'},
    {x: length * 0.04, z: 0.04, r: 0.62, h: height * 1.15, tilt: 0.04, tint: '#3aa2d6'},
    {x: length * 0.22, z: -0.04, r: 0.54, h: height * 0.98, tilt: -0.07, tint: '#7bd3fa'},
    {x: length * 0.38, z: 0.05, r: 0.44, h: height * 0.78, tilt: 0.09, tint: '#54bde8'},
  ];

  return (
    <RigidBody
      type="fixed"
      position={fort.position}
      rotation={[0, rotY, 0]}
      colliders={false}>
      <CuboidCollider
        args={[length / 2, height / 2, depth / 2]}
        position={[0, height / 2, 0]}
      />
      {/* Soft snowdrift cushion around the base of the ice wall */}
      <mesh position={[0, 0.14, 0]} scale={[length * 0.52, 0.3, depth * 0.65]} receiveShadow castShadow>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#b9d6ee" roughness={0.92} flatShading />
      </mesh>
      {/* Clustered faceted glacial ice crystals */}
      {shards.map((s, idx) => (
        <group
          key={idx}
          position={[s.x, 0.12, s.z]}
          rotation={[0, idx * 0.7, s.tilt]}>
          <mesh
            position={[0, s.h * 0.48, 0]}
            scale={[1, 1, (depth * 0.46) / s.r]}
            castShadow
            receiveShadow>
            <coneGeometry args={[s.r, s.h, 6]} />
            <meshStandardMaterial
              color={s.tint}
              roughness={0.28}
              metalness={0.14}
              flatShading
            />
          </mesh>
          {/* Bright frosted ice highlight cap */}
          <mesh
            position={[0, s.h * 0.74, 0]}
            scale={[0.62, 0.48, (depth * 0.3) / s.r]}>
            <coneGeometry args={[s.r, s.h * 0.7, 6]} />
            <meshStandardMaterial
              color="#bae6fd"
              roughness={0.22}
              metalness={0.1}
              flatShading
            />
          </mesh>
        </group>
      ))}
    </RigidBody>
  );
}

/** Cartoonish Small Snow Mountain cover formation (multi-peak sculpted snow mounds). */
function CartoonSnowMountainFort({fort}: {fort: SnowFortDef}) {
  const length = fort.size[0];
  const depth = fort.size[2];
  const height = fort.size[1];

  const peaks = [
    {x: -length * 0.28, z: 0.08, r: 0.92, h: height * 0.88, color: '#9ec1df'},
    {x: 0.0, z: -0.04, r: 1.15, h: height * 1.14, color: '#b4d2ec'},
    {x: length * 0.28, z: 0.06, r: 0.88, h: height * 0.85, color: '#96bbda'},
  ];

  return (
    <RigidBody
      type="fixed"
      position={fort.position}
      rotation={[0, fort.rotationY, 0]}
      colliders={false}>
      <CuboidCollider
        args={[length / 2, height / 2, depth / 2]}
        position={[0, height / 2, 0]}
      />
      {/* Sculpted low-poly snowdrift base */}
      <mesh position={[0, 0.22, 0]} scale={[length * 0.5, 0.38, depth * 0.62]} receiveShadow castShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#87aecf" roughness={0.94} flatShading />
      </mesh>
      {/* Layered small snow mountain peaks */}
      {peaks.map((p, idx) => (
        <group key={idx} position={[p.x, 0, p.z]} rotation={[0, idx * 0.9, 0]}>
          <mesh
            position={[0, p.h * 0.45, 0]}
            scale={[p.r, p.h * 0.6, depth * 0.52]}
            castShadow
            receiveShadow>
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={p.color} roughness={0.88} flatShading />
          </mesh>
          {/* Crisp snow cap ridge */}
          <mesh
            position={[0, p.h * 0.8, 0]}
            scale={[p.r * 0.62, p.h * 0.38, depth * 0.34]}
            castShadow>
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#cfe4f7" roughness={0.82} flatShading />
          </mesh>
        </group>
      ))}
    </RigidBody>
  );
}

export function SnowBowlEnvironment({paused}: {paused: boolean}) {
  const arenaRadius = getConfig('arenaRadius');
  const skyColor = getConfig('backgroundColor');
  const snowTexture = useMemo(() => createSnowBowlTexture(), []);

  // Outer snow bowl undulated hills geometry (visual only outside flat play floor)
  const outerBowlGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(140, 140, 56, 56);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const worldX = pos.getX(i);
      // Plane is rotated -90 deg around X, so local +Y maps to world -Z
      const worldZ = -pos.getY(i);
      const y = getOuterTerrainY(worldX, worldZ, arenaRadius);
      pos.setZ(i, y);
    }
    geom.computeVertexNormals();
    return geom;
  }, [arenaRadius]);

  // Scenery props around the Snow Bowl rim (non-intersecting ice walls + snow mountains + pines)
  const rimScenery = useMemo(() => {
    const rng = createSeededRandom(8812);
    const pines: Array<{pos: [number, number, number]; scale: number; yaw: number; tint: string}> = [];
    const rimMountains: Array<{pos: [number, number, number]; rotY: number; scaleX: number; scaleY: number; scaleZ: number; hasIce: boolean}> = [];
    const colliderSegs: Array<{pos: [number, number, number]; rotY: number; len: number}> = [];
    const rimIceWalls: Array<{pos: [number, number, number]; rotY: number; yawJitter: number; scale: number; tint: string}> = [];

    // Seamless invisible physics wall ring (no visual boxes -> zero z-fighting!)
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

    // Ring of alternating cartoonish Ice Walls and Small Snow Mountains right along the arena boundary
    const iceTints = ['#48b2e3', '#5ec2ef', '#389dd1', '#75cff7'];
    const rimCount = 36;
    for (let i = 0; i < rimCount; i++) {
      const angle = (i / rimCount) * Math.PI * 2;
      const r = arenaRadius + 1.05 + (i % 2 === 0 ? 0.15 : 0.45);
      const wx = Math.sin(angle) * r;
      const wz = Math.cos(angle) * r;

      if (i % 2 === 0) {
        // Cartoonish Ice Wall formation (spaced so shards never coplanar-overlap!)
        rimIceWalls.push({
          pos: [wx, -0.1, wz],
          rotY: angle,
          yawJitter: (rng() - 0.5) * 0.28,
          scale: 1.05 + rng() * 0.35,
          tint: iceTints[i % iceTints.length],
        });
      } else {
        // Small Snow Mountain mound nestled between ice walls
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

    // Outer ring of larger snowy peaks for cozy mountain horizon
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

    // Pine trees firmly seated on the exact terrain height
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

  // Stadium floodlight towers at 4 corners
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

  // Instanced pine trees & snow caps for lean draw calls
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const snowCapRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    rimScenery.pines.forEach((p, i) => {
      if (trunkRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 1.1 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale, p.scale, p.scale);
        d.updateMatrix();
        trunkRef.current.setMatrixAt(i, d.matrix);
      }
      if (foliageRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 3.0 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale, p.scale, p.scale);
        d.updateMatrix();
        foliageRef.current.setMatrixAt(i, d.matrix);
        col.set(p.tint);
        foliageRef.current.setColorAt(i, col);
      }
      if (snowCapRef.current) {
        d.position.set(p.pos[0], p.pos[1] + 4.25 * p.scale, p.pos[2]);
        d.rotation.set(0, p.yaw, 0);
        d.scale.set(p.scale * 0.72, p.scale * 0.65, p.scale * 0.72);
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
    if (snowCapRef.current) snowCapRef.current.instanceMatrix.needsUpdate = true;
  }, [rimScenery.pines]);

  const pennantColors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981'];

  return (
    <group>
      {/* Flat physical ground slab (>= 0.5 thick) for stable Rapier stepping */}
      <RigidBody type="fixed" name="snow-floor" friction={0.8} colliders={false}>
        <CuboidCollider args={[arenaRadius + 4, 0.5, arenaRadius + 4]} position={[0, -0.5, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <circleGeometry args={[arenaRadius + 1.6, 64]} />
          <meshStandardMaterial map={snowTexture} roughness={0.85} metalness={0.02} />
        </mesh>
      </RigidBody>

      {/* Undulated outer Snow Bowl slopes & horizon skirt */}
      <mesh
        geometry={outerBowlGeometry}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow>
        <meshStandardMaterial color="#8fb6d8" roughness={0.95} />
      </mesh>

      {/* Seamless Physics Boundary Colliders (no intersecting visual box faces) */}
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

      {/* Cartoonish Faceted Ice Walls ringing the Snow Bowl boundary */}
      {rimScenery.rimIceWalls.map((ice, idx) => (
        <group
          key={`rim-ice-${idx}`}
          position={ice.pos}
          rotation={[0, ice.rotY + ice.yawJitter, 0]}
          scale={ice.scale}>
          {/* Snowdrift cushion at ice base */}
          <mesh position={[0, 0.25, 0]} scale={[2.2, 0.45, 1.15]} receiveShadow>
            <dodecahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color="#a8c9e6" roughness={0.92} flatShading />
          </mesh>
          {/* Left crystal prism */}
          <mesh position={[-0.95, 0.9, 0.08]} rotation={[0.06, 0.3, 0.14]} scale={[0.85, 1, 0.72]} castShadow receiveShadow>
            <coneGeometry args={[0.82, 2.0, 6]} />
            <meshStandardMaterial color={ice.tint} roughness={0.28} metalness={0.14} flatShading />
          </mesh>
          {/* Center tall ice spire */}
          <mesh position={[0, 1.25, -0.05]} rotation={[-0.04, 0.1, 0]} scale={[1.0, 1, 0.78]} castShadow receiveShadow>
            <coneGeometry args={[0.98, 2.65, 6]} />
            <meshStandardMaterial color="#7dd3fc" roughness={0.24} metalness={0.12} flatShading />
          </mesh>
          {/* Right crystal prism */}
          <mesh position={[0.98, 0.88, 0.05]} rotation={[0.05, -0.25, -0.15]} scale={[0.82, 1, 0.72]} castShadow receiveShadow>
            <coneGeometry args={[0.8, 1.95, 6]} />
            <meshStandardMaterial color={ice.tint} roughness={0.28} metalness={0.14} flatShading />
          </mesh>
        </group>
      ))}

      {/* Small Mountains of Snow ringing the boundary and outer horizon */}
      {rimScenery.rimMountains.map((mt, idx) => (
        <group
          key={`snow-mt-${idx}`}
          position={mt.pos}
          rotation={[0, mt.rotY, 0]}>
          {/* Lower snow mountain body */}
          <mesh
            position={[0, mt.scaleY * 0.42, 0]}
            scale={[mt.scaleX, mt.scaleY * 0.65, mt.scaleZ]}
            castShadow
            receiveShadow>
            <coneGeometry args={[1, 1.65, 7]} />
            <meshStandardMaterial color="#87aecf" roughness={0.94} flatShading />
          </mesh>
          {/* Soft snow cap peak */}
          <mesh
            position={[0, mt.scaleY * 0.78, 0]}
            scale={[mt.scaleX * 0.56, mt.scaleY * 0.44, mt.scaleZ * 0.56]}
            castShadow>
            <coneGeometry args={[1, 1.5, 7]} />
            <meshStandardMaterial color="#cde2f5" roughness={0.86} flatShading />
          </mesh>
          {/* Secondary shoulder mound */}
          <mesh
            position={[mt.scaleX * 0.45, mt.scaleY * 0.24, mt.scaleZ * 0.2]}
            scale={[mt.scaleX * 0.55, mt.scaleY * 0.42, mt.scaleZ * 0.55]}
            receiveShadow>
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#a6c8e4" roughness={0.92} flatShading />
          </mesh>
          {mt.hasIce && (
            <mesh
              position={[-mt.scaleX * 0.38, mt.scaleY * 0.45, -mt.scaleZ * 0.15]}
              rotation={[0.08, 0.4, 0.18]}
              castShadow>
              <coneGeometry args={[0.55, 1.45, 5]} />
              <meshStandardMaterial color="#5bb7e8" roughness={0.28} metalness={0.12} flatShading />
            </mesh>
          )}
        </group>
      ))}

      {/* Interior Cover Formations: Cartoonish Ice Walls & Small Mountains of Snow */}
      {SNOW_FORTS.map((fort) =>
        fort.isIce ? (
          <CartoonIceWallFort key={fort.id} fort={fort} />
        ) : (
          <CartoonSnowMountainFort key={fort.id} fort={fort} />
        ),
      )}

      {/* Stadium Floodlight Towers with warm glowing lamps & banners */}
      {towerPositions.map((pos, idx) => (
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
          {/* Pennant flag */}
          <mesh position={[0, 7.2, 0]}>
            <boxGeometry args={[1.4, 0.7, 0.08]} />
            <meshStandardMaterial color={pennantColors[idx % pennantColors.length]} roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Instanced Snowy Alpine Pine Trees */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, rimScenery.pines.length]}
        castShadow>
        <cylinderGeometry args={[0.16, 0.28, 2.2, 6]} />
        <meshStandardMaterial color="#5c4033" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={foliageRef}
        args={[undefined, undefined, rimScenery.pines.length]}
        castShadow>
        <coneGeometry args={[1.55, 3.6, 6]} />
        <meshStandardMaterial roughness={0.85} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={snowCapRef}
        args={[undefined, undefined, rimScenery.pines.length]}
        castShadow>
        <coneGeometry args={[1.25, 2.1, 6]} />
        <meshStandardMaterial color="#cde2f5" roughness={0.85} flatShading />
      </instancedMesh>

      {/* Atmospheric Horizon Haze & Drifting Snowflakes */}
      <HazeWall radius={66} height={22} color={skyColor} />
      <SnowfallParticles paused={paused} />
    </group>
  );
}
