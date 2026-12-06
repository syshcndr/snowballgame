import {Environment, Html, Lightformer} from '@react-three/drei';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer, Vignette} from '@react-three/postprocessing';
import {
  CapsuleCollider,
  Physics,
  type RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  type CharacterAnimTelemetry,
  HumanoidCharacter,
} from './components/HumanoidCharacter';
import {getConfig, THEME} from './constants';
import {InputSnapshot, useInput} from './input';
import {
  type ArenaId,
  getArenaForts,
  getArenaMeta,
  PICKUP_DEFS,
  SNOW_FORTS,
  SnowBowlEnvironment,
} from './SnowBowlEnvironment';
import {shapeStick, type TouchState} from './TouchControls';
import type {CompetitorStanding, KillFeedItem, MatchHudSnapshot} from './types';
import {gameAudio, isBodyAlive, toVec3} from './utils';
import {GameState} from './utils/helper';
import type {GiftPowerKind, MultiplayerClient} from './utils/multiplayerClient';
import type {HatStyle} from './utils/progression';

const MAX_SNOWBALLS = 120;
const MAX_PARTICLES = 420;
const THROW_ANIM_DURATION = 0.34;
const PLAYER_EYE_HEIGHT = 1.05;
const CAMERA_POS_DAMP = 5.2;
const CAMERA_LOOK_DAMP = 7.5;
const MOVE_ACCEL_DAMP = 11;
const JOYSTICK_DEADZONE = 0.05;
const MOVE_EPSILON_SQ = 1e-4;
const PLAYER_TURN_RATE = 8.5;

// Pre-allocated GC-free scratch objects
const _moveDir = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.05, 15.5);
const _aimDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0);
const _planeHit = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _instDummy = new THREE.Object3D();
const _shadowDummy = new THREE.Object3D();
const _partDummy = new THREE.Object3D();
const _snowColor = new THREE.Color('#ffffff');
const _partWhite = new THREE.Color('#f8fafc');
const _partIce = new THREE.Color('#7dd3fc');
const _trailColor = new THREE.Color('#ffffff');

const MAX_ARENA_SLOTS = 16;

// Bit-reversed opposite-pair ordering so 2P, 4P, 8P, and 16P always spawn maximally spread & opposite
const SPAWN_RING_ORDER = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
const SPAWN_CORNERS: ReadonlyArray<[number, number, number]> = SPAWN_RING_ORDER.map(
  (step) => {
    const ang = (step / MAX_ARENA_SLOTS) * Math.PI * 2;
    return [
      +(Math.sin(ang) * 15.5).toFixed(2),
      0,
      +(Math.cos(ang) * 15.5).toFixed(2),
    ] as [number, number, number];
  },
);

interface FighterRuntime {
  id: string;
  name: string;
  isPlayer: boolean;
  active: boolean;
  color: string;
  pantsColor: string;
  skinColor: string;
  personality: 'player' | 'rusher' | 'strafer' | 'hunter';
  pos: THREE.Vector3;
  velX: number;
  velZ: number;
  rotY: number;
  hp: number;
  maxHp: number;
  score: number;
  hits: number;
  knockdowns: number;
  isLeader: boolean;
  rank: number;
  throwCooldown: number;
  ammo: number;
  ammoRecharge: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  jumpCooldown: number;
  shieldTimer: number;
  speedTimer: number;
  tripleTimer: number;
  megaTimer: number;
  streak: number;
  hat: HatStyle;
  actionTimer: number;
  grounded: boolean;
  prevGrounded: boolean;
  prevRotY: number;
  smoothTurnRate: number;
  hitRecoil: number;
  landImpact: number;
  stepDustAccum: number;
  strafeSign: number;
  aiThinkTimer: number;
  spawnIndex: number;
  bodyRef: RapierRigidBody | null;
  groupRef: THREE.Group | null;
  crownRef: THREE.Group | null;
  shieldMeshRef: THREE.Mesh | null;
  animTelemetryRef: MutableRefObject<CharacterAnimTelemetry> | null;
  hpBarEl: HTMLDivElement | null;
  rankEl: HTMLSpanElement | null;
  nameEl: HTMLSpanElement | null;
  labelWrapEl: HTMLDivElement | null;
}

interface SnowballSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ownerId: string;
  life: number;
  isMega?: boolean;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  colorType: 0 | 1;
}

interface PickupRuntime {
  id: string;
  kind: GiftPowerKind;
  x: number;
  y: number;
  z: number;
  cooldown: number;
  rootRef: THREE.Group | null;
  groupRef: THREE.Group | null;
  parachuteRef: THREE.Group | null;
  ringRef: THREE.Mesh | null;
  boxMatRef: THREE.MeshStandardMaterial | null;
  canopyMatRef: THREE.MeshStandardMaterial | null;
  ringMatRef: THREE.MeshBasicMaterial | null;
}

const KO_PUN_TEMPLATES: readonly string[] = [
  '{A} put {T} on ice! 🧊',
  '{A} snowed {T} under! ❄️',
  '{A} froze {T} solid! ⛄',
  '{A} gave {T} the cold shoulder! 🥶',
  '{A} buried {T} in a blizzard! 🌨️',
  '{A} chilled {T} out! ❄️',
  '{A} iced {T} cold! 🧊',
];

function formatKoPun(attacker: string, target: string, streak: number): string {
  const tpl =
    KO_PUN_TEMPLATES[Math.floor(Math.random() * KO_PUN_TEMPLATES.length)];
  const base = tpl.replace('{A}', attacker).replace('{T}', target);
  return streak >= 2 ? `${base} (${streak}x!)` : base;
}

const GIFT_THEME: Record<
  GiftPowerKind,
  {label: string; boxColor: string; canopyColor: string; ringColor: string}
> = {
  health: {
    label: 'HEALTH + SPEED BOOST!',
    boxColor: '#dc2626',
    canopyColor: '#ef4444',
    ringColor: '#f59e0b',
  },
  triple: {
    label: 'TRIPLE-SHOT! (10s)',
    boxColor: '#0284c7',
    canopyColor: '#06b6d4',
    ringColor: '#38bdf8',
  },
  mega: {
    label: 'MEGA SNOWBALL! (10s)',
    boxColor: '#7c3aed',
    canopyColor: '#9333ea',
    ringColor: '#c084fc',
  },
  shield: {
    label: 'FROST SHIELD! (7s)',
    boxColor: '#0d9488',
    canopyColor: '#14b8a6',
    ringColor: '#5eead4',
  },
};
const GIFT_KINDS_LIST: readonly GiftPowerKind[] = [
  'health',
  'triple',
  'mega',
  'shield',
];

const DROP_START_Y = 18;
const DROP_GROUND_Y = 0.85;
const DROP_FALL_SPEED = (DROP_START_Y - DROP_GROUND_Y) / 8;
const DROP_INTERVAL_SEC = 15;
const DROP_SLOT_IDS = ['drop-0'] as const;
const STORM_START_SEC = 60;
const STORM_MIN_RADIUS = 8.5;
const MAX_AMMO = 5;
const AMMO_RECHARGE_SEC = 1.1;

interface FighterViewProps {
  fighterId: string;
  name: string;
  isPlayer: boolean;
  color: string;
  pantsColor: string;
  skinColor: string;
  hatStyle: HatStyle;
  initialPos: [number, number, number];
  animState: 'idle' | 'walk' | 'run' | 'action';
  showLabels: boolean;
  isCompactMobile: boolean;
  onMountRefs: (
    id: string,
    body: RapierRigidBody | null,
    group: THREE.Group | null,
    crown: THREE.Group | null,
    shield: THREE.Mesh | null,
    animTelemetryRef: MutableRefObject<CharacterAnimTelemetry>,
  ) => void;
  onMountHpBar: (id: string, hpBar: HTMLDivElement | null) => void;
  onMountRankEl: (id: string, rankEl: HTMLSpanElement | null) => void;
  onMountNameEl: (id: string, nameEl: HTMLSpanElement | null) => void;
  onMountLabelWrapEl: (id: string, wrapEl: HTMLDivElement | null) => void;
}

const FighterRigView = React.memo(function FighterRigView({
  fighterId,
  name,
  isPlayer,
  color,
  pantsColor,
  skinColor,
  hatStyle,
  initialPos,
  animState,
  showLabels,
  isCompactMobile,
  onMountRefs,
  onMountHpBar,
  onMountRankEl,
  onMountNameEl,
  onMountLabelWrapEl,
}: FighterViewProps) {
  const bodyRef = useRef<RapierRigidBody>(null);
  const groupRef = useRef<THREE.Group>(null);
  const crownRef = useRef<THREE.Group>(null);
  const shieldRef = useRef<THREE.Mesh>(null);
  const animTelemetryRef = useRef<CharacterAnimTelemetry>({
    speed: 0,
    vy: 0,
    grounded: true,
    turnRate: 0,
    throwProgress: 0,
    dashing: false,
    hitRecoil: 0,
    landImpact: 0,
    hasAmmo: true,
  });

  useEffect(() => {
    onMountRefs(
      fighterId,
      bodyRef.current,
      groupRef.current,
      crownRef.current,
      shieldRef.current,
      animTelemetryRef,
    );
  }, [fighterId, onMountRefs]);

  const setHpBarEl = useCallback(
    (el: HTMLDivElement | null) => {
      onMountHpBar(fighterId, el);
    },
    [fighterId, onMountHpBar],
  );

  const setRankEl = useCallback(
    (el: HTMLSpanElement | null) => {
      onMountRankEl(fighterId, el);
    },
    [fighterId, onMountRankEl],
  );

  const setNameEl = useCallback(
    (el: HTMLSpanElement | null) => {
      onMountNameEl(fighterId, el);
    },
    [fighterId, onMountNameEl],
  );

  const setLabelWrapEl = useCallback(
    (el: HTMLDivElement | null) => {
      onMountLabelWrapEl(fighterId, el);
    },
    [fighterId, onMountLabelWrapEl],
  );

  return (
    <RigidBody
      ref={bodyRef}
      colliders={false}
      mass={1}
      type="dynamic"
      position={initialPos}
      linearDamping={0}
      lockRotations>
      <CapsuleCollider args={[0.36, 0.42]} position={[0, 0.78, 0]} friction={0} />
      <group ref={groupRef}>
        <HumanoidCharacter
          state={animState}
          skinColor={skinColor}
          clothesColor={color}
          pantsColor={pantsColor}
          hatStyle={hatStyle}
          animTelemetryRef={animTelemetryRef}
        />

        {/* Glowing #1 Leadership Crown */}
        <group ref={crownRef} position={[0, 1.98, 0]} visible={false}>
          <mesh castShadow>
            <cylinderGeometry args={[0.24, 0.17, 0.18, 6]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#f59e0b"
              emissiveIntensity={0.85}
              metalness={0.6}
              roughness={0.2}
            />
          </mesh>
          <mesh position={[0, 0.15, 0]}>
            <octahedronGeometry args={[0.1, 0]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#fbbf24"
              emissiveIntensity={1.2}
            />
          </mesh>
        </group>

        {/* Respawn Invulnerability Shimmer Bubble */}
        <mesh ref={shieldRef} position={[0, 0.88, 0]} visible={false}>
          <sphereGeometry args={[0.92, 16, 12]} />
          <meshStandardMaterial
            color="#38bdf8"
            transparent
            opacity={0.28}
            roughness={0.15}
            depthWrite={false}
          />
        </mesh>

        {/* World-Space Name + Rank + HP Bar (smaller for local player on mobile; rivals unchanged) */}
        {showLabels && (
          <Html
            position={[0, isPlayer && isCompactMobile ? 2.22 : 2.48, 0]}
            center
            zIndexRange={[10, 0]}
            distanceFactor={isPlayer && isCompactMobile ? 10.5 : 17}>
            <div
              ref={setLabelWrapEl}
              className={`pointer-events-none select-none flex flex-col items-center whitespace-nowrap ${
                isPlayer && isCompactMobile ? 'gap-0.5' : 'gap-1'
              }`}>
              <div
                className={`flex items-center rounded-full bg-slate-950/85 border border-white/40 font-extrabold text-white shadow-md ${
                  isPlayer && isCompactMobile
                    ? 'gap-1 px-1.5 py-0.5 text-[9px]'
                    : 'gap-1.5 px-2.5 py-0.5 text-xs'
                }`}>
                <span ref={setRankEl} className="text-amber-300">
                  #1
                </span>
                <span ref={setNameEl}>{isPlayer ? 'YOU' : name}</span>
              </div>
              <div
                className={`rounded-full bg-slate-950/95 overflow-hidden border border-white/40 shadow ${
                  isPlayer && isCompactMobile ? 'w-12 h-1.5' : 'w-20 h-2.5'
                }`}>
                <div
                  ref={setHpBarEl}
                  className="h-full transition-all duration-100"
                  style={{width: '100%', backgroundColor: isPlayer ? '#38bdf8' : color}}
                />
              </div>
            </div>
          </Html>
        )}
      </group>
    </RigidBody>
  );
});

/** Check if a snowball hits any Snow Fort cover box in the active arena. */
function hitsSnowFort(
  x: number,
  y: number,
  z: number,
  arenaId: ArenaId = 'snow_bowl',
): boolean {
  const forts = getArenaForts(arenaId);
  for (let i = 0; i < forts.length; i++) {
    const f = forts[i];
    if (y > f.size[1] + 0.18 || y < 0) continue;
    const dx = x - f.position[0];
    const dz = z - f.position[2];
    const cos = Math.cos(-f.rotationY);
    const sin = Math.sin(-f.rotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (
      Math.abs(lx) <= f.size[0] * 0.5 + 0.18 &&
      Math.abs(lz) <= f.size[2] * 0.5 + 0.18
    ) {
      return true;
    }
  }
  return false;
}

interface SceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  gameStateRef: MutableRefObject<GameState>;
  competitorCount: number;
  isGameMenuOpen: boolean;
  isHowToPlayOpen: boolean;
  assistOn: boolean;
  onHudUpdate: (hud: MatchHudSnapshot) => void;
  multiplayerClient?: MultiplayerClient | null;
  localSlotIndex?: number;
  playerDisplayName?: string;
  playerOutfit?: {color: string; pantsColor: string; hat: HatStyle};
  matchDurationSec?: number;
  arenaId?: ArenaId;
  playerTrailColor?: string;
  onPlayerKo?: (streak: number) => void;
  onPlayerHit?: (isKo: boolean, damage: number) => void;
}

const ONLINE_SLOT_PALETTE = [
  {name: 'Yeti', color: '#2563eb', pantsColor: '#1e3a8a', skinColor: '#fcd5b5'},
  {name: 'Blaze', color: '#dc2626', pantsColor: '#7f1d1d', skinColor: '#f8d0b0'},
  {name: 'Frosty', color: '#16a34a', pantsColor: '#14532d', skinColor: '#f5c7a3'},
  {name: 'Sunny', color: '#ea580c', pantsColor: '#7c2d12', skinColor: '#e8b48c'},
  {name: 'Glacier', color: '#0891b2', pantsColor: '#164e63', skinColor: '#f8d0b0'},
  {name: 'Berry', color: '#9333ea', pantsColor: '#581c87', skinColor: '#fcd5b5'},
  {name: 'Mint', color: '#059669', pantsColor: '#064e3b', skinColor: '#f5c7a3'},
  {name: 'Ember', color: '#e11d48', pantsColor: '#881337', skinColor: '#e8b48c'},
  {name: 'Aurora', color: '#7c3aed', pantsColor: '#4c1d95', skinColor: '#fcd5b5'},
  {name: 'Polar', color: '#0284c7', pantsColor: '#0c4a6e', skinColor: '#f8d0b0'},
  {name: 'Cocoa', color: '#b45309', pantsColor: '#78350f', skinColor: '#d99e73'},
  {name: 'Tundra', color: '#4f46e5', pantsColor: '#312e81', skinColor: '#f5c7a3'},
  {name: 'Flurry', color: '#db2777', pantsColor: '#831843', skinColor: '#fcd5b5'},
  {name: 'Icicle', color: '#0d9488', pantsColor: '#134e4a', skinColor: '#f8d0b0'},
  {name: 'Blizzard', color: '#ca8a04', pantsColor: '#713f12', skinColor: '#e8b48c'},
  {name: 'Summit', color: '#1d4ed8', pantsColor: '#1e3a8a', skinColor: '#f5c7a3'},
] as const;

function Scene({
  gameState,
  setGameState,
  inputRef,
  touchRef,
  gameStateRef,
  competitorCount,
  isGameMenuOpen,
  isHowToPlayOpen,
  assistOn,
  onHudUpdate,
  multiplayerClient,
  localSlotIndex = 0,
  playerDisplayName = 'You',
  playerOutfit,
  matchDurationSec,
  arenaId = 'snow_bowl',
  playerTrailColor,
  onPlayerKo,
  onPlayerHit,
}: SceneProps) {
  const {camera, scene, size} = useThree();
  const arenaMeta = getArenaMeta(arenaId);

  useEffect(() => {
    scene.background = new THREE.Color(arenaMeta.skyColor);
  }, [scene, arenaMeta.skyColor]);
  const isOnline = Boolean(multiplayerClient);
  const isPaused = isOnline
    ? gameState.status !== 'PLAYING'
    : gameState.status !== 'PLAYING' || isGameMenuOpen || isHowToPlayOpen;
  const isInputBlocked = isGameMenuOpen || isHowToPlayOpen;
  const killFeedRef = useRef<KillFeedItem[]>([]);
  const killFeedSeqRef = useRef(1);
  const stormRingRef = useRef<THREE.Mesh>(null);
  const stormRadiusRef = useRef(getConfig('arenaRadius'));
  const stormAnnouncedRef = useRef(false);

  // Custom GLSL swirling blizzard frost wall shader
  const stormShaderMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: {value: 0},
          uColorInner: {value: new THREE.Color('#38bdf8')},
          uColorFrost: {value: new THREE.Color('#e0f2fe')},
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColorInner;
          uniform vec3 uColorFrost;
          varying vec2 vUv;

          void main() {
            float y = clamp(vUv.y, 0.0, 1.0);
            // Swirling blizzard streaks around cylinder
            float swirl1 = sin(vUv.x * 38.0 + uTime * 2.4 + sin(y * 8.0 + uTime)) * 0.5 + 0.5;
            float swirl2 = sin(vUv.x * 74.0 - uTime * 3.8 + y * 14.0) * 0.5 + 0.5;
            float snowDrift = smoothstep(0.45, 0.95, swirl1 * 0.65 + swirl2 * 0.35);

            // Bright icy rim near ground, soft fade toward top (clamped > 0 to avoid GLSL pow NaN)
            float invY = max(0.0001, 1.0 - y);
            float baseGlow = invY * invY;
            float topFade = smoothstep(1.0, 0.15, y);

            vec3 col = clamp(mix(uColorInner, uColorFrost, snowDrift * 0.65 + baseGlow * 0.5), 0.0, 1.0);
            float alpha = clamp((0.16 + snowDrift * 0.24 + baseGlow * 0.42) * topFade, 0.0, 0.85);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      stormShaderMat.dispose();
    };
  }, [stormShaderMat]);

  const pushKillFeed = useCallback(
    (text: string, tone: KillFeedItem['tone']) => {
      const next = [
        {id: killFeedSeqRef.current++, text, tone},
        ...killFeedRef.current,
      ].slice(0, 4);
      killFeedRef.current = next;
    },
    [],
  );

  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  const arenaRadius = arenaMeta.radius || getConfig('arenaRadius');
  const maxHealth = getConfig('maxHealth');
  const matchDuration = matchDurationSec ?? getConfig('matchDurationSec');
  const stormTriggerSec = Math.min(STORM_START_SEC, Math.floor(matchDuration * 0.4));

  // Discrete animation state per competitor (only flips when idle/walk/run/action changes)
  const [animStates, setAnimStates] = useState<
    Record<string, 'idle' | 'walk' | 'run' | 'action'>
  >({});

  // Build competitor specs for the active match count (2 up to 16)
  const fighterConfigs = useMemo(() => {
    const pColor = playerOutfit?.color || THEME.playerColor;
    const pPants = playerOutfit?.pantsColor || THEME.playerPants;
    const pHat: HatStyle = playerOutfit?.hat || 'beanie';
    const botHats: HatStyle[] = ['santa', 'visor', 'tophat', 'beanie'];
    if (isOnline) {
      const snapFighters = multiplayerClient?.latestSnapshot?.fighters ?? [];
      const slotCount = Math.max(
        2,
        Math.min(
          MAX_ARENA_SLOTS,
          snapFighters.length ||
            multiplayerClient?.session?.maxPlayers ||
            competitorCount ||
            MAX_ARENA_SLOTS,
        ),
      );
      return ONLINE_SLOT_PALETTE.slice(0, slotCount).map((pal, idx) => {
        const isLocal = idx === localSlotIndex;
        const sf = snapFighters[idx];
        return {
          id: `slot-${idx}`,
          name: isLocal ? playerDisplayName || 'You' : sf?.name || pal.name,
          isPlayer: isLocal,
          color: isLocal ? pColor : sf?.color || pal.color,
          pantsColor: isLocal ? pPants : sf?.pantsColor || pal.pantsColor,
          skinColor: sf?.skinColor || pal.skinColor,
          hat: (isLocal
            ? pHat
            : (sf?.hat as HatStyle) || botHats[idx % botHats.length]) as HatStyle,
          personality: (isLocal ? 'player' : 'rusher') as
            | 'player'
            | 'rusher'
            | 'strafer'
            | 'hunter',
          spawnIndex: idx,
        };
      });
    }
    const list: Array<{
      id: string;
      name: string;
      isPlayer: boolean;
      color: string;
      pantsColor: string;
      skinColor: string;
      hat: HatStyle;
      personality: 'player' | 'rusher' | 'strafer' | 'hunter';
      spawnIndex: number;
    }> = [
      {
        id: 'player',
        name: 'You',
        isPlayer: true,
        color: pColor,
        pantsColor: pPants,
        skinColor: '#fcd5b5',
        hat: pHat,
        personality: 'player',
        spawnIndex: 0,
      },
    ];
    const botsToAdd = Math.max(1, Math.min(MAX_ARENA_SLOTS - 1, competitorCount - 1));
    const personalities: Array<'rusher' | 'strafer' | 'hunter'> = [
      'rusher',
      'strafer',
      'hunter',
    ];
    for (let i = 0; i < botsToAdd; i++) {
      const pal = ONLINE_SLOT_PALETTE[(i + 1) % ONLINE_SLOT_PALETTE.length];
      list.push({
        id: `bot-${i + 1}`,
        name: pal.name,
        isPlayer: false,
        color: pal.color,
        pantsColor: pal.pantsColor,
        skinColor: pal.skinColor,
        hat: botHats[i % botHats.length],
        personality: personalities[i % personalities.length],
        spawnIndex: i + 1,
      });
    }
    return list;
  }, [
    competitorCount,
    isOnline,
    localSlotIndex,
    multiplayerClient,
    playerDisplayName,
    playerOutfit,
  ]);

  // Mutable simulation state (never stored in React state!)
  const fightersRef = useRef<FighterRuntime[]>([]);
  if (fightersRef.current.length !== fighterConfigs.length) {
    fightersRef.current = fighterConfigs.map((cfg) => {
      const sp = SPAWN_CORNERS[cfg.spawnIndex];
      return {
        ...cfg,
        active:
          !isOnline || cfg.isPlayer || !multiplayerClient?.session?.isPrivate,
        pos: new THREE.Vector3(sp[0], sp[1], sp[2]),
        velX: 0,
        velZ: 0,
        rotY: Math.atan2(-sp[0], -sp[2]) + Math.PI,
        hp: maxHealth,
        maxHp: maxHealth,
        score: 0,
        hits: 0,
        knockdowns: 0,
        isLeader: cfg.isPlayer,
        rank: cfg.spawnIndex + 1,
        throwCooldown: 0,
        ammo: MAX_AMMO,
        ammoRecharge: 0,
        dashTimer: 0,
        dashCooldown: 0,
        dashDirX: 0,
        dashDirZ: -1,
        jumpCooldown: 0,
        shieldTimer: 0,
        speedTimer: 0,
        tripleTimer: 0,
        megaTimer: 0,
        streak: 0,
        actionTimer: 0,
        grounded: true,
        prevGrounded: true,
        prevRotY: Math.atan2(-sp[0], -sp[2]) + Math.PI,
        smoothTurnRate: 0,
        hitRecoil: 0,
        landImpact: 0,
        stepDustAccum: 0,
        strafeSign: cfg.spawnIndex % 2 === 0 ? 1 : -1,
        aiThinkTimer: 0.25 * cfg.spawnIndex,
        bodyRef: null,
        groupRef: null,
        crownRef: null,
        shieldMeshRef: null,
        animTelemetryRef: null,
        hpBarEl: null,
        rankEl: null,
        nameEl: null,
        labelWrapEl: null,
      };
    });
  }

  // Snowball pool + shadow pool + particle pool
  const snowballsRef = useRef<SnowballSlot[]>(
    Array.from({length: MAX_SNOWBALLS}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: '',
      life: 0,
    })),
  );
  const particlesRef = useRef<ParticleSlot[]>(
    Array.from({length: MAX_PARTICLES}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.4,
      scale: 0.1,
      colorType: 0,
    })),
  );

  const pickRandomDropSpot = useCallback(() => {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 2.5 + Math.random() * Math.max(4, arenaRadius - 5.5);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!hitsSnowFort(x, 0.8, z, arenaId)) {
        return {x, z};
      }
    }
    return {x: 0, z: 0};
  }, [arenaRadius, arenaId]);

  const enemyArrowRef = useRef<THREE.Group>(null);
  const pickupsRef = useRef<PickupRuntime[]>(
    DROP_SLOT_IDS.map((id, idx) => {
      const angle = (idx * Math.PI * 2) / 3 + 0.6;
      const radius = 6 + idx * 3.5;
      return {
        id,
        kind: GIFT_KINDS_LIST[idx % GIFT_KINDS_LIST.length],
        x: Math.cos(angle) * radius,
        y: DROP_START_Y,
        z: Math.sin(angle) * radius,
        cooldown: DROP_INTERVAL_SEC,
        rootRef: null,
        groupRef: null,
        parachuteRef: null,
        ringRef: null,
        boxMatRef: null,
        canopyMatRef: null,
        ringMatRef: null,
      };
    }),
  );

  const snowballInstRef = useRef<THREE.InstancedMesh>(null);
  const shadowInstRef = useRef<THREE.InstancedMesh>(null);
  const particleInstRef = useRef<THREE.InstancedMesh>(null);

  const matchClockRef = useRef({
    timeLeft: matchDuration,
    launchTimer: 1.6,
    bannerText: '3',
    bannerTimer: 0,
    leaderId: 'player',
    hudSyncAccum: 0,
    shakeTimer: 0,
    shakeMag: 0,
    finished: false,
    prevJumpKey: false,
    prevDashKey: false,
    prevTap: false,
    prevThrowKey: false,
    lastPlayerScore: 0,
  });

  const syncFighterDom = useCallback((f: FighterRuntime) => {
    const ratio = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));
    if (f.hpBarEl) {
      f.hpBarEl.style.width = `${ratio * 100}%`;
      if (f.isPlayer) {
        f.hpBarEl.style.backgroundColor =
          ratio <= 0.3 ? '#ef4444' : ratio <= 0.6 ? '#f59e0b' : '#38bdf8';
      }
    }
    if (f.rankEl) {
      f.rankEl.textContent = `#${f.rank}`;
    }
    if (f.nameEl) {
      f.nameEl.textContent = f.isPlayer ? 'YOU' : f.name;
    }
    if (f.labelWrapEl) {
      f.labelWrapEl.style.display = f.active ? 'flex' : 'none';
    }
  }, []);

  const handleMountFighterRefs = useCallback(
    (
      id: string,
      body: RapierRigidBody | null,
      group: THREE.Group | null,
      crown: THREE.Group | null,
      shield: THREE.Mesh | null,
      animTelemetryRef: MutableRefObject<CharacterAnimTelemetry>,
    ) => {
      const f = fightersRef.current.find((item) => item.id === id);
      if (f) {
        f.bodyRef = body;
        f.groupRef = group;
        f.crownRef = crown;
        f.shieldMeshRef = shield;
        f.animTelemetryRef = animTelemetryRef;
      }
    },
    [],
  );

  const handleMountHpBar = useCallback(
    (id: string, hpBar: HTMLDivElement | null) => {
      const f = fightersRef.current.find((item) => item.id === id);
      if (f) {
        f.hpBarEl = hpBar;
        if (hpBar) syncFighterDom(f);
      }
    },
    [syncFighterDom],
  );

  const handleMountRankEl = useCallback(
    (id: string, rankEl: HTMLSpanElement | null) => {
      const f = fightersRef.current.find((item) => item.id === id);
      if (f) {
        f.rankEl = rankEl;
        if (rankEl) syncFighterDom(f);
      }
    },
    [syncFighterDom],
  );

  const handleMountNameEl = useCallback(
    (id: string, nameEl: HTMLSpanElement | null) => {
      const f = fightersRef.current.find((item) => item.id === id);
      if (f) {
        f.nameEl = nameEl;
        if (nameEl) syncFighterDom(f);
      }
    },
    [syncFighterDom],
  );

  const handleMountLabelWrapEl = useCallback(
    (id: string, labelWrapEl: HTMLDivElement | null) => {
      const f = fightersRef.current.find((item) => item.id === id);
      if (f) {
        f.labelWrapEl = labelWrapEl;
        if (labelWrapEl) syncFighterDom(f);
      }
    },
    [syncFighterDom],
  );

  const emitHudSnapshot = useCallback(
    (forceBanner?: string | null) => {
      const fighters = fightersRef.current;
      const activeFighters = fighters.filter((f) => f.active);
      const sorted = [...activeFighters].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.knockdowns !== a.knockdowns) return b.knockdowns - a.knockdowns;
        return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
      });
      fighters.forEach((f) => {
        if (!f.active) f.isLeader = false;
      });
      sorted.forEach((f, idx) => {
        f.rank = idx + 1;
        f.isLeader = idx === 0;
        if (f.rankEl) {
          f.rankEl.textContent = `#${f.rank}`;
        }
      });
      const leader = sorted[0];
      const clk = matchClockRef.current;
      if (leader && leader.id !== clk.leaderId) {
        if (leader.isPlayer && clk.launchTimer <= 0) {
          gameAudio.playLevelUpStinger();
          clk.bannerText = 'YOU TOOK THE LEAD!';
          clk.bannerTimer = 2.0;
        }
        clk.leaderId = leader.id;
      }

      const player = fighters.find((f) => f.isPlayer) ?? fighters[0];
      const standings: CompetitorStanding[] = sorted.map((f) => ({
        id: f.id,
        name: f.isPlayer ? (isOnline ? playerDisplayName || 'You' : 'You') : f.name,
        isPlayer: f.isPlayer,
        color: f.color,
        pantsColor: f.pantsColor,
        score: f.score,
        hits: f.hits,
        knockdowns: f.knockdowns,
        hp: Math.max(0, Math.round(f.hp)),
        maxHp: f.maxHp,
        isLeader: f.isLeader,
        rank: f.rank,
        hasSpeed: f.speedTimer > 0,
      }));

      onHudUpdate({
        timeLeft: Math.max(0, clk.timeLeft),
        standings,
        playerHp: Math.max(0, Math.round(player?.hp ?? 100)),
        playerMaxHp: player?.maxHp ?? 100,
        playerSpeedLeft: player?.speedTimer ?? 0,
        playerTripleLeft: player?.tripleTimer ?? 0,
        playerMegaLeft: player?.megaTimer ?? 0,
        playerStreak: player?.streak ?? 0,
        playerAmmo: player?.ammo ?? MAX_AMMO,
        playerMaxAmmo: MAX_AMMO,
        playerAmmoProgress: player
          ? Math.max(0, Math.min(1, player.ammoRecharge / AMMO_RECHARGE_SEC))
          : 0,
        stormActive:
          clk.timeLeft <= stormTriggerSec &&
          stormRadiusRef.current < arenaRadius - 0.4,
        inFrostStorm:
          clk.timeLeft <= stormTriggerSec &&
          stormRadiusRef.current < arenaRadius - 0.4 &&
          Boolean(player) &&
          Math.hypot(player.pos.x, player.pos.z) > stormRadiusRef.current,
        dashReadyRatio: player
          ? 1 - Math.min(1, Math.max(0, player.dashCooldown / 1.8))
          : 1,
        leaderId: leader?.id ?? 'player',
        killFeed: killFeedRef.current,
        bannerText:
          forceBanner !== undefined
            ? forceBanner
            : clk.launchTimer > 0
              ? clk.bannerText
              : clk.bannerTimer > 0
                ? clk.bannerText
                : isOnline &&
                    multiplayerClient?.session?.isPrivate &&
                    activeFighters.length < 2
                  ? 'WAITING FOR FRIENDS — SHARE INVITE LINK'
                  : null,
      });
    },
    [onHudUpdate],
  );

  // Camera yaw oriented from the player's spawn corner toward the arena center
  const spawnCorner = SPAWN_CORNERS[isOnline ? localSlotIndex : 0] ?? SPAWN_CORNERS[0];
  const camYaw = Math.atan2(spawnCorner[0], spawnCorner[2]);
  const camCos = Math.cos(camYaw);
  const camSin = Math.sin(camYaw);

  // Initial HUD push & camera start position
  useEffect(() => {
    const camX = getConfig('cameraX');
    const camZ = getConfig('cameraZ');
    const offX = camX * camCos + camZ * camSin;
    const offZ = -camX * camSin + camZ * camCos;
    camera.position.set(
      spawnCorner[0] + offX,
      getConfig('cameraY'),
      spawnCorner[2] + offZ,
    );
    _camCurrentLook.set(spawnCorner[0], PLAYER_EYE_HEIGHT, spawnCorner[2]);
    camera.lookAt(_camCurrentLook);
    emitHudSnapshot();
  }, [camera, emitHudSnapshot, spawnCorner, camCos, camSin]);

  const spawnParticles = (
    x: number,
    y: number,
    z: number,
    count: number,
    colorType: 0 | 1,
    speed = 5,
  ) => {
    const pool = particlesRef.current;
    let spawned = 0;
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const p = pool[i];
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = Math.max(0.15, y);
      p.z = z;
      const a = Math.random() * Math.PI * 2;
      const up = 1.5 + Math.random() * speed;
      const rad = (0.3 + Math.random() * 0.8) * speed;
      p.vx = Math.cos(a) * rad;
      p.vy = up;
      p.vz = Math.sin(a) * rad;
      p.maxLife = 0.35 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.scale = 0.08 + Math.random() * 0.1;
      p.colorType = colorType;
      spawned++;
    }
  };

  const spawnSnowball = (
    owner: FighterRuntime,
    dirX: number,
    dirZ: number,
    spreadOffsetRad = 0,
    isMega = false,
  ) => {
    const pool = snowballsRef.current;
    let slot: SnowballSlot | null = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        slot = pool[i];
        break;
      }
    }
    if (!slot) return;

    const cos = Math.cos(spreadOffsetRad);
    const sin = Math.sin(spreadOffsetRad);
    const rx = dirX * cos - dirZ * sin;
    const rz = dirX * sin + dirZ * cos;

    const spd = getConfig('snowballSpeed') * (isMega ? 0.92 : 1);
    slot.active = true;
    slot.ownerId = owner.id;
    slot.isMega = isMega;
    slot.x = owner.pos.x + rx * 0.75;
    slot.y = owner.pos.y + 0.82;
    slot.z = owner.pos.z + rz * 0.75;
    slot.vx = rx * spd;
    slot.vy = 2.4;
    slot.vz = rz * spd;
    slot.life = 1.8;
  };

  const stateSendAccumRef = useRef(0);

  const spawnNetworkSnowball = (
    ownerId: string,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    isMega = false,
  ) => {
    const pool = snowballsRef.current;
    let slot: SnowballSlot | null = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        slot = pool[i];
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.ownerId = ownerId;
    slot.isMega = isMega;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = 2.2;
  };

  const triggerThrow = (fighter: FighterRuntime, dirX: number, dirZ: number) => {
    let rawLen = Math.hypot(dirX, dirZ);
    let tx = dirX;
    let tz = dirZ;
    if (rawLen < 1e-4) {
      tx = -Math.sin(fighter.rotY);
      tz = -Math.cos(fighter.rotY);
      rawLen = Math.hypot(tx, tz) || 1;
    }
    const nx = tx / rawLen;
    const nz = tz / rawLen;
    fighter.rotY = Math.atan2(nx, nz) + Math.PI;
    fighter.throwCooldown = Math.max(0.32, getConfig('throwCooldown'));
    fighter.ammo = Math.max(0, fighter.ammo - 1);
    fighter.actionTimer = THROW_ANIM_DURATION;

    if (isOnline && multiplayerClient) {
      multiplayerClient.sendThrow({
        ox: fighter.pos.x + nx * 0.75,
        oy: fighter.pos.y + 0.95,
        oz: fighter.pos.z + nz * 0.75,
        dx: nx,
        dy: 0.12,
        dz: nz,
      });
    } else {
      const isMega = fighter.megaTimer > 0;
      if (fighter.tripleTimer > 0) {
        spawnSnowball(fighter, nx, nz, -0.2, isMega);
        spawnSnowball(fighter, nx, nz, 0, isMega);
        spawnSnowball(fighter, nx, nz, 0.2, isMega);
      } else {
        spawnSnowball(fighter, nx, nz, 0, isMega);
      }
    }
    if (fighter.isPlayer) {
      gameAudio.playMeleePunch();
    }
  };

  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();
    const clk = matchClockRef.current;
    const fighters = fightersRef.current;
    const player = fighters.find((f) => f.isPlayer) ?? fighters[0];
    if (!player) return;

    // Live 3D orbiting showcase camera while on the START title screen
    if (gameState.status === 'START') {
      const orbitAngle = elapsed * 0.22;
      camera.position.set(
        Math.sin(orbitAngle) * 23,
        12.5 + Math.sin(elapsed * 0.4) * 1.2,
        Math.cos(orbitAngle) * 23,
      );
      camera.lookAt(0, 1.2, 0);
      return;
    }

    let netScoreChanged = false;
    if (isOnline && multiplayerClient) {
      // Drain authoritative server events even if round just ended
      if (multiplayerClient.pendingEvents.length > 0) {
        const events = multiplayerClient.pendingEvents.splice(0);
        for (let e = 0; e < events.length; e++) {
          const ev = events[e];
          if (ev.type === 'snowball_spawn') {
            const owner = fighters[ev.ownerSlot];
            if (owner) {
              owner.actionTimer = THROW_ANIM_DURATION;
              spawnNetworkSnowball(
                owner.id,
                ev.x,
                ev.y,
                ev.z,
                ev.vx,
                ev.vy,
                ev.vz,
                Boolean(ev.isMega),
              );
            }
          } else if (ev.type === 'hit') {
            spawnParticles(ev.x, ev.y, ev.z, ev.isMega ? 24 : 14, 1, ev.isMega ? 7.5 : 5.5);
            const attacker = fighters[ev.attackerSlot];
            const target = fighters[ev.targetSlot];
            if (attacker?.isPlayer) {
              gameAudio.playCoinPickup();
              onPlayerHit?.(Boolean(ev.knockedOut), ev.damage ?? (ev.isMega ? 45 : 25));
              clk.shakeTimer = ev.isMega ? 0.2 : 0.12;
              clk.shakeMag = ev.isMega ? 0.24 : 0.12;
            }
            if (target) {
              target.hitRecoil = ev.isMega ? 1.0 : 0.72;
            }
            if (target?.isPlayer) {
              gameAudio.playErrorBuzz();
              clk.shakeTimer = ev.isMega ? 0.26 : 0.18;
              clk.shakeMag = ev.isMega ? 0.32 : 0.22;
              // Physical knockback recoil on local player
              if (!ev.knockedOut && target.bodyRef && isBodyAlive(target.bodyRef)) {
                target.velX += ev.kbX ?? 0;
                target.velZ += ev.kbZ ?? 0;
              }
            }
            if (ev.knockedOut && target) {
              const aLabel = attacker?.isPlayer
                ? 'You'
                : ev.attackerName || attacker?.name || 'Rival';
              const tLabel = target.isPlayer
                ? 'You'
                : ev.targetName || target.name;
              const streak = ev.streak ?? 1;
              pushKillFeed(
                formatKoPun(aLabel, tLabel, streak),
                streak >= 2 ? 'streak' : 'ko',
              );
              if (attacker?.isPlayer) {
                gameAudio.playPowerupChime();
                onPlayerKo?.(streak);
                const streakLabel =
                  streak >= 4
                    ? 'UNSTOPPABLE! '
                    : streak === 3
                      ? 'TRIPLE KO! '
                      : streak === 2
                        ? 'DOUBLE KO! '
                        : '';
                clk.bannerText = `${streakLabel}${formatKoPun('YOU', target.name.toUpperCase(), 1)} +${ev.koPoints}`;
                clk.bannerTimer = 2.0;
              }
              const sp = SPAWN_CORNERS[target.spawnIndex];
              if (target.isPlayer && target.bodyRef && isBodyAlive(target.bodyRef)) {
                target.bodyRef.setTranslation({x: sp[0], y: 0.4, z: sp[2]}, true);
                target.bodyRef.setLinvel({x: 0, y: 0, z: 0}, true);
              }
              target.pos.set(sp[0], 0.4, sp[2]);
              spawnParticles(sp[0], 1.1, sp[2], 18, 1, 5);
              netScoreChanged = true;
            }
          } else if (ev.type === 'pickup') {
            spawnParticles(ev.x, 0.9, ev.z, 16, 1, 5.2);
            const taker = fighters[ev.slotIndex];
            const kind: GiftPowerKind = ev.kind || 'health';
            const theme = GIFT_THEME[kind] ?? GIFT_THEME.health;
            const who = taker?.isPlayer
              ? 'YOU'
              : (ev.playerName || taker?.name || 'RIVAL').toUpperCase();
            if (taker?.isPlayer) {
              gameAudio.playPowerupChime();
            }
            clk.bannerText = `🎁 ${who} GRABBED ${theme.label}`;
            clk.bannerTimer = 2.2;
          } else if (ev.type === 'round_over') {
            clk.finished = true;
            for (const sf of ev.fighters) {
              const f = fighters[sf.slotIndex];
              if (f) {
                f.name = sf.name;
                f.score = sf.score;
                f.hits = sf.hits;
                f.knockdowns = sf.knockdowns;
                f.hp = sf.hp;
              }
            }
            emitHudSnapshot(null);
            const sorted = [...fighters].sort((a, b) => {
              if (b.score !== a.score) return b.score - a.score;
              if (b.knockdowns !== a.knockdowns) return b.knockdowns - a.knockdowns;
              return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
            });
            const playerWon = sorted[0]?.isPlayer ?? false;
            setGameState((prev) => ({
              ...prev,
              score: player.score,
              timer: 0,
              status: playerWon ? 'VICTORY' : 'GAME_OVER',
            }));
            return;
          } else if (ev.type === 'round_started') {
            clk.finished = false;
            clk.timeLeft = ev.timeLeft;
            clk.launchTimer = ev.launchTimer;
            for (const sb of snowballsRef.current) sb.active = false;
            for (const f of fighters) {
              const sp = SPAWN_CORNERS[f.spawnIndex];
              f.score = 0;
              f.hits = 0;
              f.knockdowns = 0;
              f.hp = f.maxHp;
              f.shieldTimer = 0;
              f.speedTimer = 0;
              f.pos.set(sp[0], 0.2, sp[2]);
              if (f.bodyRef && isBodyAlive(f.bodyRef)) {
                f.bodyRef.setTranslation({x: sp[0], y: 0.2, z: sp[2]}, true);
                f.bodyRef.setLinvel({x: 0, y: 0, z: 0}, true);
              }
            }
            setGameState((prev) => ({
              ...prev,
              score: 0,
              timer: ev.timeLeft,
              status: 'PLAYING',
            }));
          }
        }
      }

      const snap = multiplayerClient.latestSnapshot;
      if (snap) {
        clk.timeLeft = snap.timeLeft;
        clk.launchTimer = snap.launchTimer;
        if (typeof snap.stormRadius === 'number') {
          stormRadiusRef.current = snap.stormRadius;
        }
        for (const spk of snap.pickups) {
          const pk = pickupsRef.current.find((p) => p.id === spk.id);
          if (pk) {
            if (spk.kind) pk.kind = spk.kind;
            pk.x = spk.x;
            pk.y = spk.y;
            pk.z = spk.z;
            pk.cooldown = spk.cooldown;
          }
        }
        for (const sf of snap.fighters) {
          const f = fighters[sf.slotIndex];
          if (!f) continue;
          f.active = sf.active !== false;
          f.name = sf.name;
          f.hp = sf.hp;
          f.maxHp = sf.maxHp;
          f.score = sf.score;
          f.hits = sf.hits;
          f.knockdowns = sf.knockdowns;
          f.streak = sf.streak ?? 0;
          f.shieldTimer = sf.shieldTimer;
          f.speedTimer = sf.speedTimer;
          f.tripleTimer = sf.tripleTimer ?? 0;
          f.megaTimer = sf.megaTimer ?? 0;
          if (typeof sf.ammo === 'number') f.ammo = sf.ammo;
          if (typeof sf.ammoProgress === 'number') {
            f.ammoRecharge = sf.ammoProgress * AMMO_RECHARGE_SEC;
          }
          if (!f.isPlayer) {
            f.actionTimer = Math.max(f.actionTimer, sf.actionTimer);
            f.velX = sf.vx;
            f.velZ = sf.vz;
          }
        }
      }
    }

    if (isPaused || clk.finished) return;

    const input = inputRef.current;
    const touch = touchRef.current;

    // 1. Mobile & portrait camera FOV adaptation (closer, clearer framing)
    const aspect = size.width / Math.max(1, size.height);
    const baseFov = getConfig('fov');
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = aspect < 1 ? Math.min(64, baseFov + 6) : baseFov;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }

    // 2. Launch countdown gap ("3 · 2 · 1 · GO!")
    if (clk.launchTimer > 0) {
      clk.launchTimer -= dt;
      const stepLabel =
        clk.launchTimer > 1.1 ? '3' : clk.launchTimer > 0.55 ? '2' : clk.launchTimer > 0 ? '1' : 'GO!';
      clk.bannerText = stepLabel;

      // Early release if player actively steers/throws after 0.5s
      const playerInputActive =
        input.actions.up ||
        input.actions.down ||
        input.actions.left ||
        input.actions.right ||
        touch.stickActive ||
        (touch.taps.throw ?? 0) > 0;
      if (clk.launchTimer < 1.1 && playerInputActive) {
        clk.launchTimer = 0;
        clk.bannerText = 'GO!';
        clk.bannerTimer = 0.8;
        gameAudio.playConfirmSelect();
      } else if (clk.launchTimer <= 0) {
        clk.launchTimer = 0;
        clk.bannerText = 'GO!';
        clk.bannerTimer = 0.8;
        gameAudio.playConfirmSelect();
      }

      // Still sync camera cleanly onto player during countdown
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        if (f.bodyRef && isBodyAlive(f.bodyRef)) {
          const t = f.bodyRef.translation();
          f.pos.set(t.x, t.y, t.z);
          f.bodyRef.setLinvel({x: 0, y: f.bodyRef.linvel().y, z: 0}, true);
        }
        if (f.groupRef) f.groupRef.rotation.y = f.rotY;
      }

      const distPull =
        aspect < 1 ? 1.28 : size.width < 820 ? 1.18 : 1;
      const cX = getConfig('cameraX');
      const cZ = getConfig('cameraZ') * distPull;
      _camDesired.set(
        player.pos.x + (cX * camCos + cZ * camSin),
        player.pos.y + getConfig('cameraY') * distPull,
        player.pos.z + (-cX * camSin + cZ * camCos),
      );
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, CAMERA_POS_DAMP, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, CAMERA_POS_DAMP, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, CAMERA_POS_DAMP, dt);
      _camLookAt.copy(player.pos);
      _camLookAt.y += PLAYER_EYE_HEIGHT;
      _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camLookAt.x, CAMERA_LOOK_DAMP, dt);
      _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camLookAt.y, CAMERA_LOOK_DAMP, dt);
      _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camLookAt.z, CAMERA_LOOK_DAMP, dt);
      camera.lookAt(_camCurrentLook);

      clk.hudSyncAccum += dt;
      if (clk.hudSyncAccum >= 0.1) {
        clk.hudSyncAccum = 0;
        emitHudSnapshot();
      }
      return;
    }

    // 3. Match countdown timer & Blizzard Storm ring (final 40% / up to 60s)
    if (!isOnline) {
      clk.timeLeft = Math.max(0, clk.timeLeft - dt);
      if (clk.timeLeft <= stormTriggerSec) {
        const st = 1 - Math.max(0, clk.timeLeft) / Math.max(1, stormTriggerSec);
        stormRadiusRef.current =
          arenaRadius - (arenaRadius - STORM_MIN_RADIUS) * st;
      } else {
        stormRadiusRef.current = arenaRadius;
      }
    }
    const stormActive =
      clk.timeLeft <= stormTriggerSec &&
      stormRadiusRef.current < arenaRadius - 0.4;
    if (stormActive && !stormAnnouncedRef.current) {
      stormAnnouncedRef.current = true;
      clk.bannerText = '❄️ BLIZZARD CIRCLE CLOSING IN! STAY INSIDE!';
      clk.bannerTimer = 3.0;
    }
    if (stormRingRef.current) {
      stormRingRef.current.visible = stormActive;
      if (stormActive) {
        stormShaderMat.uniforms.uTime.value = elapsed;
        stormRingRef.current.scale.set(
          stormRadiusRef.current,
          1,
          stormRadiusRef.current,
        );
      }
    }
    if (clk.bannerTimer > 0) {
      clk.bannerTimer = Math.max(0, clk.bannerTimer - dt);
    }
    if (!isOnline && clk.timeLeft <= 0 && !clk.finished) {
      clk.finished = true;
      emitHudSnapshot(null);
      const sorted = [...fighters].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.knockdowns !== a.knockdowns) return b.knockdowns - a.knockdowns;
        return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
      });
      const playerWon = sorted[0]?.isPlayer ?? false;
      setGameState((prev) => ({
        ...prev,
        score: player.score,
        timer: 0,
        status: playerWon ? 'VICTORY' : 'GAME_OVER',
      }));
      return;
    }

    const baseSpeed = getConfig('playerSpeed');
    const jumpVel = getConfig('jumpSpeed');
    const dashSpd = getConfig('dashSpeed');
    const koPts = getConfig('koBonusPoints');
    const dmg = getConfig('snowballDamage');
    const extraAssist = assistOnRef.current;

    // 4. Update all competitors (Player + AI)
    const nextAnimState: Record<string, 'idle' | 'walk' | 'run' | 'action'> = {};
    let animChanged = false;

    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      const body = f.bodyRef;
      const group = f.groupRef;
      if (!body || !group || !isBodyAlive(body)) continue;

      if (!f.active) {
        group.visible = false;
        if (f.crownRef) f.crownRef.visible = false;
        if (f.shieldMeshRef) f.shieldMeshRef.visible = false;
        body.setTranslation({x: 0, y: -50, z: 0}, true);
        body.setLinvel({x: 0, y: 0, z: 0}, true);
        syncFighterDom(f);
        continue;
      }
      group.visible = true;

      const t = body.translation();
      f.pos.set(t.x, t.y, t.z);
      const curVel = body.linvel();
      let nextVelY = curVel.y;
      const onFloor = f.pos.y <= 0.22 && Math.abs(curVel.y) < 1.2;
      const onFort =
        f.pos.y > 0.22 &&
        Math.abs(curVel.y) < 0.45 &&
        hitsSnowFort(f.pos.x, f.pos.y - 0.14, f.pos.z, arenaId);
      f.grounded = onFloor || onFort;

      // Tick cooldowns, snowball ammo recharge & buffs
      f.throwCooldown = Math.max(0, f.throwCooldown - dt);
      if (!isOnline || f.isPlayer) {
        if (f.ammo < MAX_AMMO) {
          f.ammoRecharge += dt;
          while (f.ammoRecharge >= AMMO_RECHARGE_SEC && f.ammo < MAX_AMMO) {
            f.ammoRecharge -= AMMO_RECHARGE_SEC;
            f.ammo += 1;
          }
          if (f.ammo >= MAX_AMMO) f.ammoRecharge = 0;
        } else {
          f.ammoRecharge = 0;
        }
      }
      f.dashTimer = Math.max(0, f.dashTimer - dt);
      f.dashCooldown = Math.max(0, f.dashCooldown - dt);
      f.jumpCooldown = Math.max(0, f.jumpCooldown - dt);
      f.shieldTimer = Math.max(0, f.shieldTimer - dt);
      f.speedTimer = Math.max(0, f.speedTimer - dt);
      f.tripleTimer = Math.max(0, f.tripleTimer - dt);
      f.megaTimer = Math.max(0, f.megaTimer - dt);
      f.actionTimer = Math.max(0, f.actionTimer - dt);
      f.hitRecoil = Math.max(0, f.hitRecoil - dt * 3.4);
      f.landImpact = Math.max(0, f.landImpact - dt * 4.5);

      // Detect landing impact for realistic knee compression & snow puff
      if (!f.prevGrounded && f.grounded && curVel.y <= 0.5) {
        f.landImpact = 1.0;
        spawnParticles(f.pos.x, f.pos.y + 0.12, f.pos.z, 6, 0, 2.4);
      }
      f.prevGrounded = f.grounded;

      if (!isOnline && stormActive && f.shieldTimer <= 0) {
        if (Math.hypot(f.pos.x, f.pos.z) > stormRadiusRef.current) {
          f.hp = Math.max(0, f.hp - 8 * dt);
          if (f.hp <= 0) {
            const sp = SPAWN_CORNERS[f.spawnIndex];
            f.hp = f.maxHp;
            f.streak = 0;
            f.shieldTimer = 2.2;
            body.setTranslation({x: sp[0], y: 0.4, z: sp[2]}, true);
            body.setLinvel({x: 0, y: 0, z: 0}, true);
            f.pos.set(sp[0], 0.4, sp[2]);
          }
        }
      }

      // Update floating visual indicators imperatively
      if (f.crownRef) {
        f.crownRef.visible = f.isLeader;
        if (f.isLeader) {
          f.crownRef.rotation.y += dt * 2.2;
          f.crownRef.position.y = 1.98 + Math.sin(elapsed * 4) * 0.06;
        }
      }
      if (f.shieldMeshRef) {
        f.shieldMeshRef.visible = f.shieldTimer > 0;
        if (f.shieldTimer > 0) {
          f.shieldMeshRef.rotation.y += dt * 3;
        }
      }
      syncFighterDom(f);

      const speedMult = (f.speedTimer > 0 ? 1.35 : 1.0) * (f.isPlayer ? 1.0 : extraAssist ? 0.88 : 1.0);
      let isMoving = false;

      if (f.isPlayer) {
        // --- PLAYER INPUT (Keyboard + Touch merged) ---
        _moveDir.set(0, 0, 0);
        if (!isInputBlocked) {
          if (input.actions.left) _moveDir.x -= 1;
          if (input.actions.right) _moveDir.x += 1;
          if (input.actions.up) _moveDir.z -= 1;
          if (input.actions.down) _moveDir.z += 1;
        }

        if (!isInputBlocked && touch.stickActive && Math.hypot(touch.stickX, touch.stickY) > JOYSTICK_DEADZONE) {
          const shaped = shapeStick(
            touch.stickX,
            touch.stickY,
            getConfig('touchDeadZone'),
            getConfig('touchSteerExpo'),
          );
          _moveDir.x += shaped.x;
          _moveDir.z += shaped.y;
        } else if (!isInputBlocked && input.analogMove && Math.hypot(input.analogMove.x, input.analogMove.y) > JOYSTICK_DEADZONE) {
          _moveDir.x += input.analogMove.x;
          _moveDir.z += input.analogMove.y;
        }

        const lenSq = _moveDir.lengthSq();
        isMoving = lenSq > MOVE_EPSILON_SQ;
        if (isMoving) {
          if (lenSq > 1) _moveDir.normalize();
          // Rotate screen-relative input into world space to match camera facing center
          const ix = _moveDir.x;
          const iz = _moveDir.z;
          _moveDir.x = ix * camCos + iz * camSin;
          _moveDir.z = -ix * camSin + iz * camCos;
        }

        // Jump (Spacebar or Touch JUMP)
        const jumpTap = (touch.taps.jump ?? 0) > 0;
        if (jumpTap) touch.taps.jump = 0;
        const jumpKey = input.actions.jump;
        const jumpTriggered = jumpTap || (jumpKey && !clk.prevJumpKey);
        clk.prevJumpKey = jumpKey;
        if (jumpTriggered && f.grounded && f.jumpCooldown <= 0) {
          nextVelY = jumpVel;
          f.jumpCooldown = 0.22;
          gameAudio.playRetroJump();
          spawnParticles(f.pos.x, f.pos.y + 0.18, f.pos.z, 8, 0, 3);
        }

        // Dash (Shift or Touch DASH)
        const dashTap = (touch.taps.dash ?? 0) > 0;
        if (dashTap) touch.taps.dash = 0;
        const dashKey = input.actions.dash;
        const dashTriggered = dashTap || (dashKey && !clk.prevDashKey);
        clk.prevDashKey = dashKey;
        if (dashTriggered && f.dashCooldown <= 0) {
          f.dashTimer = 0.22;
          f.dashCooldown = 1.8;
          if (isMoving) {
            f.dashDirX = _moveDir.x;
            f.dashDirZ = _moveDir.z;
          } else {
            f.dashDirX = -Math.sin(f.rotY);
            f.dashDirZ = -Math.cos(f.rotY);
          }
          gameAudio.playJumpLandingThud();
          spawnParticles(f.pos.x, 0.25, f.pos.z, 12, 1, 4.5);
        }

        // Smooth velocity & rotation transitions (no instant velocity snapping)
        if (f.dashTimer > 0) {
          f.velX = THREE.MathUtils.damp(f.velX, f.dashDirX * dashSpd, 14, dt);
          f.velZ = THREE.MathUtils.damp(f.velZ, f.dashDirZ * dashSpd, 14, dt);
        } else {
          if (isMoving) {
            const targetRotY = Math.atan2(_moveDir.x, _moveDir.z) + Math.PI;
            const turn =
              THREE.MathUtils.euclideanModulo(
                targetRotY - f.rotY + Math.PI,
                Math.PI * 2,
              ) - Math.PI;
            const maxTurn = PLAYER_TURN_RATE * dt;
            f.rotY += THREE.MathUtils.clamp(turn, -maxTurn, maxTurn);
          }
          const targetVx = isMoving ? _moveDir.x * baseSpeed * speedMult : 0;
          const targetVz = isMoving ? _moveDir.z * baseSpeed * speedMult : 0;
          const moveDamp = arenaMeta.slippery ? 3.8 : MOVE_ACCEL_DAMP;
          f.velX = THREE.MathUtils.damp(f.velX, targetVx, moveDamp, dt);
          f.velZ = THREE.MathUtils.damp(f.velZ, targetVz, moveDamp, dt);
        }
        body.setLinvel(
          toVec3({
            x: f.velX,
            y: nextVelY,
            z: f.velZ,
          }),
          true,
        );

        // Throwing (Mouse Click / F / E / Touch THROW hold or tap)
        const throwTap = (touch.taps.throw ?? 0) > 0;
        if (throwTap) touch.taps.throw = 0;
        const touchThrowHeld = Boolean(touch.held.throw);
        const mouseFiring = !touch.usingTouch && input.actions.tap;
        const keyFiring = input.actions.throw;
        const wantsThrow = throwTap || touchThrowHeld || mouseFiring || keyFiring;

        if (wantsThrow && f.throwCooldown <= 0 && f.ammo > 0) {
          // Determine aim direction
          let aimX = -Math.sin(f.rotY);
          let aimZ = -Math.cos(f.rotY);

          if (!touch.usingTouch && (mouseFiring || (input.pointer.nx !== 0 && input.pointer.ny !== 0))) {
            _pointerNdc.set(input.pointer.nx, input.pointer.ny);
            _raycaster.setFromCamera(_pointerNdc, camera);
            if (_raycaster.ray.intersectPlane(_groundPlane, _planeHit)) {
              _aimDir.set(_planeHit.x - f.pos.x, 0, _planeHit.z - f.pos.z);
              if (_aimDir.lengthSq() > 0.1) {
                _aimDir.normalize();
                aimX = _aimDir.x;
                aimZ = _aimDir.z;
              }
            }
          } else {
            // Touch or keyboard-only throw: auto-target nearest active rival within range
            let bestDist = 26;
            let bestTarget: FighterRuntime | null = null;
            for (let j = 0; j < fighters.length; j++) {
              const cand = fighters[j];
              if (cand.id === f.id || !cand.active) continue;
              const d = Math.hypot(cand.pos.x - f.pos.x, cand.pos.z - f.pos.z);
              if (d < 0.1) continue;
              // Prefer closer targets and slightly favor the #1 leader
              const scoreBias = cand.isLeader ? d - 3.5 : d;
              if (d < 26 && scoreBias < bestDist) {
                bestDist = scoreBias;
                bestTarget = cand;
              }
            }
            if (bestTarget) {
              // Subtle lead-aim toward rival
              aimX = bestTarget.pos.x - f.pos.x;
              aimZ = bestTarget.pos.z - f.pos.z;
              const l = Math.hypot(aimX, aimZ) || 1;
              aimX /= l;
              aimZ /= l;
            }
          }

          // Optional aim-assist cone nudge (always on touch, or when Assist toggle is On)
          if (touch.usingTouch || extraAssist) {
            const coneRad = THREE.MathUtils.degToRad(
              getConfig('aimAssistDegrees') + (extraAssist ? 10 : 0),
            );
            let closestAngle = coneRad;
            let snapDirX = aimX;
            let snapDirZ = aimZ;
            for (let j = 0; j < fighters.length; j++) {
              const cand = fighters[j];
              if (cand.id === f.id || !cand.active) continue;
              const dx = cand.pos.x - f.pos.x;
              const dz = cand.pos.z - f.pos.z;
              const d = Math.hypot(dx, dz);
              if (d > 25 || d < 0.2) continue;
              const dot = (dx / d) * aimX + (dz / d) * aimZ;
              const ang = Math.acos(THREE.MathUtils.clamp(dot, -1, 1));
              if (ang < closestAngle) {
                closestAngle = ang;
                snapDirX = dx / d;
                snapDirZ = dz / d;
              }
            }
            aimX = snapDirX;
            aimZ = snapDirZ;
          }

          triggerThrow(f, aimX, aimZ);
        }
        clk.prevTap = input.actions.tap;
        clk.prevThrowKey = input.actions.throw;
      } else if (isOnline && multiplayerClient) {
        // --- ONLINE REMOTE FIGHTER (Human or Server Bot) ---
        const sf = multiplayerClient.latestSnapshot?.fighters[i];
        if (sf) {
          f.pos.x = THREE.MathUtils.damp(f.pos.x, sf.x, 14, dt);
          f.pos.y = THREE.MathUtils.damp(f.pos.y, sf.y, 14, dt);
          f.pos.z = THREE.MathUtils.damp(f.pos.z, sf.z, 14, dt);
          const turn =
            THREE.MathUtils.euclideanModulo(sf.rotY - f.rotY + Math.PI, Math.PI * 2) -
            Math.PI;
          f.rotY += turn * Math.min(1, dt * 14);
          body.setTranslation({x: f.pos.x, y: f.pos.y, z: f.pos.z}, true);
          body.setLinvel({x: 0, y: 0, z: 0}, true);
          isMoving = Math.hypot(sf.vx, sf.vz) > 0.35;
        }
      } else {
        // --- AI RIVAL LOGIC ---
        f.aiThinkTimer -= dt;
        if (f.aiThinkTimer <= 0) {
          f.aiThinkTimer = 0.55 + Math.random() * 0.45;
          if (Math.random() < 0.3) f.strafeSign *= -1;
          if (f.grounded && f.jumpCooldown <= 0 && Math.random() < 0.16) {
            nextVelY = jumpVel * 0.9;
            f.jumpCooldown = 0.25;
          }
        }

        // Choose target rival (prefer leader or nearest)
        let target: FighterRuntime = fighters[0];
        let bestScore = Infinity;
        for (let j = 0; j < fighters.length; j++) {
          if (j === i) continue;
          const cand = fighters[j];
          const d = Math.hypot(cand.pos.x - f.pos.x, cand.pos.z - f.pos.z);
          const priority =
            f.personality === 'rusher' && cand.isLeader ? d - 5 : d;
          if (priority < bestScore) {
            bestScore = priority;
            target = cand;
          }
        }

        // Look for active pickup if hunter or low HP
        let goalX = target.pos.x;
        let goalZ = target.pos.z;
        let chasingPickup = false;
        if (f.personality === 'hunter' || f.hp < 55) {
          let bestPkDist = f.hp < 55 ? 24 : 16;
          for (let p = 0; p < pickupsRef.current.length; p++) {
            const pk = pickupsRef.current[p];
            if (pk.cooldown > 0 || pk.y > 2.2) continue;
            if (f.hp < 55 && pk.kind !== 'cocoa' && f.personality !== 'hunter') continue;
            const dp = Math.hypot(pk.x - f.pos.x, pk.z - f.pos.z);
            if (dp < bestPkDist) {
              bestPkDist = dp;
              goalX = pk.x;
              goalZ = pk.z;
              chasingPickup = true;
            }
          }
        }

        const dx = goalX - f.pos.x;
        const dz = goalZ - f.pos.z;
        const dist = Math.hypot(dx, dz) || 1;
        const dirX = dx / dist;
        const dirZ = dz / dist;

        _moveDir.set(0, 0, 0);
        if (chasingPickup) {
          _moveDir.x = dirX;
          _moveDir.z = dirZ;
        } else {
          const idealRange = f.personality === 'rusher' ? 6.5 : 10.5;
          const radialPush = dist > idealRange + 2 ? 0.85 : dist < idealRange - 2 ? -0.65 : 0.1;
          const strafeAmt = f.personality === 'strafer' ? 0.9 : 0.55;
          _moveDir.x = dirX * radialPush - dirZ * strafeAmt * f.strafeSign;
          _moveDir.z = dirZ * radialPush + dirX * strafeAmt * f.strafeSign;
        }

        // Keep away from outer stadium wall
        const centerDist = Math.hypot(f.pos.x, f.pos.z);
        if (centerDist > arenaRadius - 3.5) {
          _moveDir.x -= (f.pos.x / centerDist) * 1.4;
          _moveDir.z -= (f.pos.z / centerDist) * 1.4;
        }

        const mLen = _moveDir.length();
        isMoving = mLen > 0.05;
        const aiSpeed = baseSpeed * 0.78 * speedMult;
        if (isMoving) {
          _moveDir.divideScalar(mLen);
          f.velX = THREE.MathUtils.damp(f.velX, _moveDir.x * aiSpeed, 8, dt);
          f.velZ = THREE.MathUtils.damp(f.velZ, _moveDir.z * aiSpeed, 8, dt);
          const targetRotY = Math.atan2(_moveDir.x, _moveDir.z) + Math.PI;
          const turn =
            THREE.MathUtils.euclideanModulo(targetRotY - f.rotY + Math.PI, Math.PI * 2) -
            Math.PI;
          f.rotY += THREE.MathUtils.clamp(turn, -6 * dt, 6 * dt);
        } else {
          f.velX = THREE.MathUtils.damp(f.velX, 0, 8, dt);
          f.velZ = THREE.MathUtils.damp(f.velZ, 0, 8, dt);
        }
        body.setLinvel(
          toVec3({
            x: f.velX,
            y: nextVelY,
            z: f.velZ,
          }),
          true,
        );

        // AI throwing against target rival
        const targetDist = Math.hypot(target.pos.x - f.pos.x, target.pos.z - f.pos.z);
        const aiCooldownScale = extraAssist ? 1.25 : 1.0;
        if (
          f.throwCooldown <= 0 &&
          targetDist < 21 &&
          target.shieldTimer <= 0
        ) {
          // Slight angular spread so dodging feels fair and fun
          const spread = (Math.random() - 0.5) * (extraAssist ? 0.24 : 0.14);
          const tdx = target.pos.x - f.pos.x;
          const tdz = target.pos.z - f.pos.z;
          const cos = Math.cos(spread);
          const sin = Math.sin(spread);
          triggerThrow(f, tdx * cos - tdz * sin, tdx * sin + tdz * cos);
          f.throwCooldown = (1.15 + Math.random() * 0.55) * aiCooldownScale;
        }
      }

      group.rotation.y = f.rotY;

      // Feed continuous physical telemetry into HumanoidCharacter (zero React re-renders)
      const horizSpeed = Math.hypot(f.velX, f.velZ);
      const rawTurnDelta =
        THREE.MathUtils.euclideanModulo(f.rotY - f.prevRotY + Math.PI, Math.PI * 2) -
        Math.PI;
      const instTurnRate = rawTurnDelta / Math.max(dt, 0.008);
      f.smoothTurnRate = THREE.MathUtils.damp(f.smoothTurnRate, instTurnRate, 10, dt);
      f.prevRotY = f.rotY;

      if (f.animTelemetryRef) {
        const tel = f.animTelemetryRef.current;
        tel.speed = horizSpeed;
        tel.vy = curVel.y;
        tel.grounded = f.grounded;
        tel.turnRate = f.smoothTurnRate;
        tel.throwProgress =
          f.actionTimer > 0
            ? THREE.MathUtils.clamp(1 - f.actionTimer / THROW_ANIM_DURATION, 0, 1)
            : 0;
        tel.dashing = f.dashTimer > 0;
        tel.hitRecoil = f.hitRecoil;
        tel.landImpact = f.landImpact;
        tel.hasAmmo = f.ammo > 0;
      }

      // Realistic footstep snow puffs & dash snow wake
      if (f.grounded && horizSpeed > 2.4) {
        f.stepDustAccum += horizSpeed * dt;
        const stepInterval = f.dashTimer > 0 ? 0.55 : 1.75;
        if (f.stepDustAccum >= stepInterval) {
          f.stepDustAccum = 0;
          spawnParticles(
            f.pos.x + (Math.random() - 0.5) * 0.25,
            f.pos.y + 0.08,
            f.pos.z + (Math.random() - 0.5) * 0.25,
            f.dashTimer > 0 ? 3 : 1,
            f.dashTimer > 0 ? 1 : 0,
            f.dashTimer > 0 ? 2.4 : 1.35,
          );
        }
      }

      const desiredAnim: 'idle' | 'walk' | 'run' | 'action' =
        f.actionTimer > 0
          ? 'action'
          : f.dashTimer > 0 || f.speedTimer > 0
            ? 'run'
            : isMoving
              ? 'walk'
              : 'idle';
      nextAnimState[f.id] = desiredAnim;
      if (animStates[f.id] !== desiredAnim) animChanged = true;
    }

    if (animChanged) {
      setAnimStates(nextAnimState);
    }

    // 5. Update Parachute Hot Chocolate Gift Drops
    const pickupRadius = (touch.usingTouch || extraAssist) ? 1.95 : 1.55;
    for (let p = 0; p < pickupsRef.current.length; p++) {
      const pk = pickupsRef.current[p];

      if (!isOnline) {
        if (pk.cooldown > 0) {
          pk.cooldown = Math.max(0, pk.cooldown - dt);
          if (pk.cooldown <= 0) {
            const spot = pickRandomDropSpot();
            pk.kind =
              GIFT_KINDS_LIST[
                Math.floor(Math.random() * GIFT_KINDS_LIST.length)
              ];
            pk.x = spot.x;
            pk.z = spot.z;
            pk.y = DROP_START_Y;
          }
        } else if (pk.y > DROP_GROUND_Y) {
          pk.y = Math.max(DROP_GROUND_Y, pk.y - DROP_FALL_SPEED * dt);
        }
      }

      const isActiveDrop = pk.cooldown <= 0;
      const gTheme = GIFT_THEME[pk.kind] ?? GIFT_THEME.health;
      if (pk.boxMatRef) pk.boxMatRef.color.set(gTheme.boxColor);
      if (pk.canopyMatRef) pk.canopyMatRef.color.set(gTheme.canopyColor);
      if (pk.ringMatRef) pk.ringMatRef.color.set(gTheme.ringColor);
      if (pk.rootRef) {
        pk.rootRef.visible = isActiveDrop;
        if (isActiveDrop) {
          pk.rootRef.position.set(pk.x, 0, pk.z);
        }
      }
      if (!isActiveDrop) continue;

      const isFalling = pk.y > DROP_GROUND_Y + 0.08;
      if (pk.groupRef) {
        pk.groupRef.visible = true;
        const targetY = isFalling
          ? pk.y
          : DROP_GROUND_Y + Math.sin(elapsed * 2.4 + p) * 0.12;
        if (Math.abs(pk.groupRef.position.y - targetY) > 6) {
          pk.groupRef.position.y = targetY;
        } else {
          pk.groupRef.position.y = THREE.MathUtils.damp(
            pk.groupRef.position.y,
            targetY,
            8,
            dt,
          );
        }
        pk.groupRef.rotation.y += dt * (isFalling ? 0.45 : 1.4);
        const targetTilt = isFalling
          ? Math.sin(elapsed * 1.5 + p * 1.7) * 0.12
          : 0;
        pk.groupRef.rotation.z = THREE.MathUtils.damp(
          pk.groupRef.rotation.z,
          targetTilt,
          6,
          dt,
        );
      }
      if (pk.parachuteRef) {
        pk.parachuteRef.visible = isFalling;
      }
      if (pk.ringRef) {
        pk.ringRef.visible = true;
        const pulse = 1 + Math.sin(elapsed * 5 + p) * 0.12;
        pk.ringRef.scale.set(pulse, pulse, 1);
      }

      if (isOnline || pk.y > 1.8) continue;

      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        if (!f.active) continue;
        const d = Math.hypot(f.pos.x - pk.x, f.pos.z - pk.z);
        if (d <= pickupRadius) {
          const pickedKind = pk.kind;
          const theme = GIFT_THEME[pickedKind] ?? GIFT_THEME.health;
          pk.cooldown = DROP_INTERVAL_SEC;
          pk.y = DROP_START_Y;
          if (pk.rootRef) pk.rootRef.visible = false;
          if (pickedKind === 'health') {
            f.hp = Math.min(f.maxHp, f.hp + 45);
            f.speedTimer = 6.5;
          } else if (pickedKind === 'triple') {
            f.tripleTimer = 10;
          } else if (pickedKind === 'mega') {
            f.megaTimer = 10;
          } else if (pickedKind === 'shield') {
            f.shieldTimer = Math.max(f.shieldTimer, 7);
            f.speedTimer = Math.max(f.speedTimer, 5);
          }
          spawnParticles(pk.x, 1.0, pk.z, 16, 1, 5.2);
          const who = f.isPlayer ? 'YOU' : f.name.toUpperCase();
          if (f.isPlayer) {
            gameAudio.playPowerupChime();
          }
          clk.bannerText = `🎁 ${who} GRABBED ${theme.label}`;
          clk.bannerTimer = 2.2;
          emitHudSnapshot();
          break;
        }
      }
    }

    // 6. Step Snowball Projectiles & Check Collisions
    const snowPool = snowballsRef.current;
    const sbMesh = snowballInstRef.current;
    const shMesh = shadowInstRef.current;
    const grav = -9.5;
    let scoreChanged = false;

    for (let i = 0; i < MAX_SNOWBALLS; i++) {
      const sb = snowPool[i];
      if (!sb.active) {
        if (sbMesh) {
          _instDummy.position.set(0, -50, 0);
          _instDummy.scale.setScalar(0.001);
          _instDummy.updateMatrix();
          sbMesh.setMatrixAt(i, _instDummy.matrix);
        }
        if (shMesh) {
          _shadowDummy.position.set(0, -50, 0);
          _shadowDummy.scale.setScalar(0.001);
          _shadowDummy.updateMatrix();
          shMesh.setMatrixAt(i, _shadowDummy.matrix);
        }
        continue;
      }

      sb.life -= dt;
      sb.vy += grav * dt;
      sb.x += sb.vx * dt;
      sb.y += sb.vy * dt;
      sb.z += sb.vz * dt;

      // World / Fort / Boundary collisions
      let exploded = false;
      if (
        sb.life <= 0 ||
        sb.y <= 0.16 ||
        sb.x * sb.x + sb.z * sb.z >= arenaRadius * arenaRadius ||
        hitsSnowFort(sb.x, sb.y, sb.z, arenaId)
      ) {
        exploded = true;
        spawnParticles(sb.x, Math.max(0.2, sb.y), sb.z, 8, 0, 4);
      }

      // Competitor hit checks (server-authoritative when online)
      if (!exploded && !isOnline) {
        const hitRad = sb.isMega ? 1.15 : 0.78;
        const hitRadSq = hitRad * hitRad;
        for (let j = 0; j < fighters.length; j++) {
          const target = fighters[j];
          if (target.id === sb.ownerId || target.shieldTimer > 0) continue;
          const dx = sb.x - target.pos.x;
          const dz = sb.z - target.pos.z;
          if (
            dx * dx + dz * dz <= hitRadSq &&
            sb.y >= target.pos.y - 0.1 &&
            sb.y <= target.pos.y + 1.85
          ) {
            exploded = true;
            const attacker = fighters.find((f) => f.id === sb.ownerId);
            const effDmg = sb.isMega ? 45 : dmg;
            target.hp = Math.max(0, target.hp - effDmg);
            syncFighterDom(target);

            // Physical knockback recoil & visual stagger
            const kbLen = Math.hypot(sb.vx, sb.vz) || 1;
            const kbMag = sb.isMega ? 11.5 : 5.5;
            target.velX += (sb.vx / kbLen) * kbMag;
            target.velZ += (sb.vz / kbLen) * kbMag;
            target.hitRecoil = sb.isMega ? 1.0 : 0.72;

            spawnParticles(sb.x, sb.y, sb.z, sb.isMega ? 24 : 14, 1, sb.isMega ? 7.5 : 5.5);

            if (attacker) {
              attacker.hits += 1;
              if (attacker.isPlayer) {
                gameAudio.playCoinPickup();
                onPlayerHit?.(target.hp <= 0, effDmg);
                clk.shakeTimer = sb.isMega ? 0.2 : 0.12;
                clk.shakeMag = sb.isMega ? 0.24 : 0.12;
              }
            }
            if (target.isPlayer) {
              gameAudio.playErrorBuzz();
              clk.shakeTimer = sb.isMega ? 0.25 : 0.18;
              clk.shakeMag = sb.isMega ? 0.3 : 0.22;
            }

            if (target.hp <= 0) {
              target.streak = 0;
              if (attacker) {
                attacker.knockdowns += 1;
                attacker.streak += 1;
                attacker.score += koPts;
                const aLabel = attacker.isPlayer ? 'You' : attacker.name;
                const tLabel = target.isPlayer ? 'You' : target.name;
                pushKillFeed(
                  formatKoPun(aLabel, tLabel, attacker.streak),
                  attacker.streak >= 2 ? 'streak' : 'ko',
                );
                if (attacker.isPlayer) {
                  gameAudio.playPowerupChime();
                  onPlayerKo?.(attacker.streak);
                  const streakLabel =
                    attacker.streak >= 4
                      ? 'UNSTOPPABLE! '
                      : attacker.streak === 3
                        ? 'TRIPLE KO! '
                        : attacker.streak === 2
                          ? 'DOUBLE KO! '
                          : '';
                  clk.bannerText = `${streakLabel}${formatKoPun('YOU', target.name.toUpperCase(), 1)} +${koPts}`;
                  clk.bannerTimer = 2.0;
                }
              }
              // Respawn knocked-out competitor at their spawn corner with 2.2s shield
              const sp = SPAWN_CORNERS[target.spawnIndex];
              target.hp = target.maxHp;
              target.ammo = MAX_AMMO;
              target.ammoRecharge = 0;
              target.shieldTimer = 2.2;
              target.velX = 0;
              target.velZ = 0;
              syncFighterDom(target);
              if (target.bodyRef && isBodyAlive(target.bodyRef)) {
                target.bodyRef.setTranslation({x: sp[0], y: 0.4, z: sp[2]}, true);
                target.bodyRef.setLinvel({x: 0, y: 0, z: 0}, true);
              }
              target.pos.set(sp[0], 0.4, sp[2]);
              spawnParticles(sp[0], 1.1, sp[2], 18, 1, 5);
            }

            scoreChanged = true;
            break;
          }
        }
      }

      if (exploded) {
        sb.active = false;
        if (sbMesh) {
          _instDummy.position.set(0, -50, 0);
          _instDummy.scale.setScalar(0.001);
          _instDummy.updateMatrix();
          sbMesh.setMatrixAt(i, _instDummy.matrix);
        }
        if (shMesh) {
          _shadowDummy.position.set(0, -50, 0);
          _shadowDummy.scale.setScalar(0.001);
          _shadowDummy.updateMatrix();
          shMesh.setMatrixAt(i, _shadowDummy.matrix);
        }
      } else {
        if (sbMesh) {
          _instDummy.position.set(sb.x, sb.y, sb.z);
          _instDummy.rotation.set(elapsed * 12 + i, elapsed * 9 + i, 0);
          _instDummy.scale.setScalar(sb.isMega ? 0.36 : 0.19);
          _instDummy.updateMatrix();
          sbMesh.setMatrixAt(i, _instDummy.matrix);
          // Subtle frosty air trail behind fast-moving snowballs
          if (Math.random() < dt * (sb.isMega ? 36 : 20)) {
            spawnParticles(sb.x, sb.y, sb.z, 1, sb.isMega ? 1 : 0, 1.1);
          }
          const isPlayerBall = sb.ownerId === player.id;
          if (isPlayerBall && playerTrailColor && playerTrailColor !== '#e0f2fe') {
            if (playerTrailColor === '#ec4899') {
              _trailColor.setHSL((elapsed * 1.4 + i * 0.1) % 1, 0.9, 0.6);
            } else {
              _trailColor.set(playerTrailColor);
            }
            sbMesh.setColorAt(i, _trailColor);
          } else {
            sbMesh.setColorAt(i, sb.isMega ? _partIce : _snowColor);
          }
        }
        if (shMesh) {
          _shadowDummy.position.set(sb.x, 0.03, sb.z);
          const s = Math.max(0.08, 0.26 - sb.y * 0.04);
          _shadowDummy.rotation.set(-Math.PI / 2, 0, 0);
          _shadowDummy.scale.set(s, s, 1);
          _shadowDummy.updateMatrix();
          shMesh.setMatrixAt(i, _shadowDummy.matrix);
        }
      }
    }

    if (sbMesh) {
      sbMesh.instanceMatrix.needsUpdate = true;
      if (sbMesh.instanceColor) sbMesh.instanceColor.needsUpdate = true;
    }
    if (shMesh) shMesh.instanceMatrix.needsUpdate = true;

    // 7. Update Burst Particles
    const partPool = particlesRef.current;
    const partMesh = particleInstRef.current;
    if (partMesh) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = partPool[i];
        if (!p.active) {
          _partDummy.position.set(0, -50, 0);
          _partDummy.scale.setScalar(0.001);
          _partDummy.updateMatrix();
          partMesh.setMatrixAt(i, _partDummy.matrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          _partDummy.position.set(0, -50, 0);
          _partDummy.scale.setScalar(0.001);
          _partDummy.updateMatrix();
          partMesh.setMatrixAt(i, _partDummy.matrix);
          continue;
        }
        p.vy -= 14 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const ratio = p.life / p.maxLife;
        _partDummy.position.set(p.x, p.y, p.z);
        _partDummy.rotation.set(
          elapsed * 6 + i * 0.7,
          elapsed * 5 + i * 1.1,
          elapsed * 4,
        );
        _partDummy.scale.setScalar(p.scale * ratio);
        _partDummy.updateMatrix();
        partMesh.setMatrixAt(i, _partDummy.matrix);
        partMesh.setColorAt(
          i,
          p.colorType === 1 ? _partIce : _partWhite,
        );
      }
      partMesh.instanceMatrix.needsUpdate = true;
      if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
    }

    // 7b. Nearest-Enemy Directional Arrow around Player's Feet
    const arrowGrp = enemyArrowRef.current;
    if (arrowGrp) {
      let nearestEnemy: FighterRuntime | null = null;
      let nearestDistSq = Infinity;
      for (let j = 0; j < fighters.length; j++) {
        const cand = fighters[j];
        if (cand.id === player.id || !cand.active) continue;
        const dx = cand.pos.x - player.pos.x;
        const dz = cand.pos.z - player.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestEnemy = cand;
        }
      }
      if (nearestEnemy && nearestDistSq > 1.0) {
        const dx = nearestEnemy.pos.x - player.pos.x;
        const dz = nearestEnemy.pos.z - player.pos.z;
        const yaw = Math.atan2(dx, dz);
        arrowGrp.visible = true;
        arrowGrp.position.set(
          player.pos.x,
          player.pos.y + 0.22 + Math.sin(elapsed * 6) * 0.04,
          player.pos.z,
        );
        arrowGrp.rotation.y = yaw;
      } else {
        arrowGrp.visible = false;
      }
    }

    // 8. Third-Person Follow Camera + Smooth Damped Follow
    const distPull =
      aspect < 1 ? 1.28 : size.width < 820 ? 1.18 : 1;
    const cX = getConfig('cameraX');
    const cZ = getConfig('cameraZ') * distPull;
    _camDesired.set(
      player.pos.x + (cX * camCos + cZ * camSin),
      player.pos.y + getConfig('cameraY') * distPull,
      player.pos.z + (-cX * camSin + cZ * camCos),
    );
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesired.x, CAMERA_POS_DAMP, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesired.y, CAMERA_POS_DAMP, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesired.z, CAMERA_POS_DAMP, dt);
    if (clk.shakeTimer > 0) {
      clk.shakeTimer = Math.max(0, clk.shakeTimer - dt);
      const shakeAngle = elapsed * 45;
      camera.position.x += Math.sin(shakeAngle) * clk.shakeMag * 0.4;
      camera.position.y += Math.cos(shakeAngle * 1.3) * clk.shakeMag * 0.35;
    }
    _camLookAt.copy(player.pos);
    _camLookAt.y += PLAYER_EYE_HEIGHT;
    _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camLookAt.x, CAMERA_LOOK_DAMP, dt);
    _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camLookAt.y, CAMERA_LOOK_DAMP, dt);
    _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camLookAt.z, CAMERA_LOOK_DAMP, dt);
    camera.lookAt(_camCurrentLook);

    // 9. Sync Score & HUD cleanly on discrete intervals or score changes
    if (scoreChanged && player.score !== clk.lastPlayerScore) {
      clk.lastPlayerScore = player.score;
      setGameState((prev) => ({...prev, score: player.score}));
    }
    if (isOnline && multiplayerClient) {
      stateSendAccumRef.current += dt;
      if (stateSendAccumRef.current >= 0.05) {
        stateSendAccumRef.current = 0;
        multiplayerClient.sendPlayerState({
          x: player.pos.x,
          y: player.pos.y,
          z: player.pos.z,
          rotY: player.rotY,
          vx: player.velX,
          vz: player.velZ,
        });
      }
    }

    clk.hudSyncAccum += dt;
    if (scoreChanged || netScoreChanged || clk.hudSyncAccum >= 0.2) {
      clk.hudSyncAccum = 0;
      emitHudSnapshot();
    }
  });

  return (
    <group>
      <fog attach="fog" args={[arenaMeta.skyColor, 48, 125]} />
      <SnowBowlEnvironment paused={isPaused} arenaId={arenaId} />

      {/* Nearest-Enemy Directional Pointer Arrow orbiting the Local Player */}
      <group ref={enemyArrowRef} visible={false}>
        {/* Pointed glowing red/amber arrow tip pointing along +Z */}
        <mesh position={[0, 0, 1.45]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.24, 0.52, 4]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#ef4444"
            emissiveIntensity={1.4}
            roughness={0.25}
          />
        </mesh>
        {/* Crisp arrow tail */}
        <mesh position={[0, 0, 1.12]}>
          <boxGeometry args={[0.14, 0.08, 0.3]} />
          <meshStandardMaterial
            color="#ef4444"
            emissive="#dc2626"
            emissiveIntensity={1.2}
          />
        </mesh>
      </group>

      {/* Competitors (Player + 1 to 3 AI rivals) */}
      {fighterConfigs.map((cfg) => (
        <FighterRigView
          key={cfg.id}
          fighterId={cfg.id}
          name={cfg.name}
          isPlayer={cfg.isPlayer}
          color={cfg.color}
          pantsColor={cfg.pantsColor}
          skinColor={cfg.skinColor}
          hatStyle={cfg.hat}
          initialPos={SPAWN_CORNERS[cfg.spawnIndex] as [number, number, number]}
          animState={animStates[cfg.id] ?? 'idle'}
          showLabels={!isPaused}
          isCompactMobile={size.width < 820 || size.height < 520}
          onMountRefs={handleMountFighterRefs}
          onMountHpBar={handleMountHpBar}
          onMountRankEl={handleMountRankEl}
          onMountNameEl={handleMountNameEl}
          onMountLabelWrapEl={handleMountLabelWrapEl}
        />
      ))}

      {/* Shrinking Blizzard Storm Ring (Custom GLSL Frost Shader) */}
      <mesh
        ref={stormRingRef}
        position={[0, 2.4, 0]}
        material={stormShaderMat}
        visible={false}>
        <cylinderGeometry args={[1, 1, 4.8, 64, 1, true]} />
      </mesh>

      {/* Random Sky Parachute Gift Drops */}
      {DROP_SLOT_IDS.map((dropId, idx) => (
        <group
          key={dropId}
          ref={(el) => {
            if (pickupsRef.current[idx]) {
              pickupsRef.current[idx].rootRef = el;
            }
          }}
          visible={false}>
          {/* Ground landing target ring */}
          <mesh
            ref={(el) => {
              if (pickupsRef.current[idx]) {
                pickupsRef.current[idx].ringRef = el;
              }
            }}
            position={[0, 0.05, 0]}
            rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.7, 1.0, 24]} />
            <meshBasicMaterial
              ref={(el) => {
                if (pickupsRef.current[idx]) {
                  pickupsRef.current[idx].ringMatRef = el;
                }
              }}
              color="#f59e0b"
              transparent
              opacity={0.75}
              depthWrite={false}
            />
          </mesh>

          {/* Falling / Landed Gift Box + Hot Chocolate + Parachute */}
          <group
            ref={(el) => {
              if (pickupsRef.current[idx]) {
                pickupsRef.current[idx].groupRef = el;
              }
            }}
            position={[0, DROP_START_Y, 0]}>
            {/* Festive Gift Box */}
            <mesh castShadow position={[0, 0, 0]}>
              <boxGeometry args={[0.72, 0.56, 0.72]} />
              <meshStandardMaterial
                ref={(el) => {
                  if (pickupsRef.current[idx]) {
                    pickupsRef.current[idx].boxMatRef = el;
                  }
                }}
                color="#dc2626"
                roughness={0.38}
              />
            </mesh>
            {/* Gold Ribbons */}
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.76, 0.58, 0.14]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#d97706"
                emissiveIntensity={0.35}
                roughness={0.3}
              />
            </mesh>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.14, 0.58, 0.76]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#d97706"
                emissiveIntensity={0.35}
                roughness={0.3}
              />
            </mesh>
            {/* Gold Ribbon Bow on top of Gift */}
            <mesh castShadow position={[-0.12, 0.34, 0]} rotation={[0, 0, 0.45]}>
              <torusGeometry args={[0.11, 0.035, 8, 12]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#d97706"
                emissiveIntensity={0.4}
                roughness={0.3}
              />
            </mesh>
            <mesh castShadow position={[0.12, 0.34, 0]} rotation={[0, 0, -0.45]}>
              <torusGeometry args={[0.11, 0.035, 8, 12]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#d97706"
                emissiveIntensity={0.4}
                roughness={0.3}
              />
            </mesh>
            <mesh position={[0, 0.31, 0]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial
                color="#fde68a"
                emissive="#f59e0b"
                emissiveIntensity={0.5}
                roughness={0.25}
              />
            </mesh>

            {/* Parachute Canopy + 4 Cords (visible while descending) */}
            <group
              ref={(el) => {
                if (pickupsRef.current[idx]) {
                  pickupsRef.current[idx].parachuteRef = el;
                }
              }}
              position={[0, 1.9, 0]}>
              {/* Main Canopy Dome */}
              <mesh castShadow position={[0, 0.2, 0]}>
                <sphereGeometry
                  args={[1.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52]}
                />
                <meshStandardMaterial
                  ref={(el) => {
                    if (pickupsRef.current[idx]) {
                      pickupsRef.current[idx].canopyMatRef = el;
                    }
                  }}
                  color="#ef4444"
                  roughness={0.5}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {/* White Accent Band on Canopy */}
              <mesh position={[0, 0.22, 0]}>
                <sphereGeometry
                  args={[1.17, 16, 8, 0, Math.PI * 2, 0.32, 0.28]}
                />
                <meshStandardMaterial
                  color="#fef3c7"
                  roughness={0.5}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {/* 4 Parachute Cords */}
              {[
                [-0.62, -0.62, 0.28, -0.28],
                [0.62, -0.62, -0.28, -0.28],
                [-0.62, 0.62, 0.28, 0.28],
                [0.62, 0.62, -0.28, 0.28],
              ].map(([cx, cz, rx, rz], cIdx) => (
                <mesh
                  key={cIdx}
                  position={[cx * 0.72, -0.78, cz * 0.72]}
                  rotation={[rz, 0, rx]}>
                  <cylinderGeometry args={[0.015, 0.015, 1.95, 4]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
                </mesh>
              ))}
            </group>
          </group>
        </group>
      ))}

      {/* Pooled Snowball Projectiles */}
      <instancedMesh
        ref={snowballInstRef}
        args={[undefined, undefined, MAX_SNOWBALLS]}
        castShadow
        frustumCulled={false}>
        <sphereGeometry args={[1, 12, 10]} />
        <meshStandardMaterial roughness={0.5} />
      </instancedMesh>

      {/* Pooled Airborne Snowball Ground Shadows */}
      <instancedMesh
        ref={shadowInstRef}
        args={[undefined, undefined, MAX_SNOWBALLS]}
        frustumCulled={false}>
        <circleGeometry args={[1, 12]} />
        <meshBasicMaterial color="#0f172a" transparent opacity={0.42} depthWrite={false} />
      </instancedMesh>

      {/* Pooled Snow Impact Burst Particles */}
      <instancedMesh
        ref={particleInstRef}
        args={[undefined, undefined, MAX_PARTICLES]}
        frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
    </group>
  );
}

/** Camera setup component — syncs CONFIG values to the R3F camera. */
function CameraSetup(): null {
  const {camera} = useThree();

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = getConfig('fov');
      camera.updateProjectionMatrix();
    }
  }, [camera]);

  return null;
}

const sunFocus = new THREE.Vector3();
const sunForward = new THREE.Vector3();
const SUN_FOCUS_DISTANCE = 12;
const SUN_OFFSET: readonly [number, number, number] = [14, 28, 16];
const SUN_SHADOW_EXTENT = 30;

const SUN_LIGHT_PRESETS: Record<
  ArenaId,
  {color: string; intensityMult: number; offset: [number, number, number]}
> = {
  snow_bowl: {color: '#fff4de', intensityMult: 1.05, offset: [14, 28, 16]},
  alpine_village: {color: '#e8effa', intensityMult: 0.85, offset: [-12, 24, 18]},
  frozen_lake: {color: '#fff9ed', intensityMult: 1.15, offset: [18, 25, -14]},
  frost_fortress: {color: '#ffc69a', intensityMult: 1.15, offset: [-20, 18, -16]},
  aurora_night: {color: '#8ecae6', intensityMult: 0.6, offset: [-14, 26, -14]},
  glacier_maze: {color: '#eef6ff', intensityMult: 1.0, offset: [16, 24, 16]},
};

function SunLight({arenaId}: {arenaId: ArenaId}): React.ReactElement {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const {camera} = useThree();
  const preset = SUN_LIGHT_PRESETS[arenaId] ?? SUN_LIGHT_PRESETS.snow_bowl;

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;

    camera.getWorldDirection(sunForward);
    sunFocus
      .copy(camera.position)
      .addScaledVector(sunForward, SUN_FOCUS_DISTANCE);
    sunFocus.y = 0;

    light.position.set(
      sunFocus.x + preset.offset[0],
      sunFocus.y + preset.offset[1],
      sunFocus.z + preset.offset[2],
    );
    light.target.position.copy(sunFocus);
    light.target.updateMatrixWorld();
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={getConfig('sunIntensity') * preset.intensityMult}
      color={preset.color}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-camera-near={0.5}
      shadow-camera-far={95}
      shadow-camera-left={-SUN_SHADOW_EXTENT}
      shadow-camera-right={SUN_SHADOW_EXTENT}
      shadow-camera-top={SUN_SHADOW_EXTENT}
      shadow-camera-bottom={-SUN_SHADOW_EXTENT}
      shadow-bias={-0.0004}
      shadow-normalBias={0.025}
    />
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback(): React.ReactElement {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-300 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

interface CanvasErrorBoundaryProps {
  readonly children: React.ReactNode;
}

interface CanvasErrorBoundaryState {
  readonly error: Error | null;
}

class CanvasErrorBoundary extends Component {
  declare readonly props: CanvasErrorBoundaryProps;
  state: CanvasErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error): void {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }

  render(): React.ReactNode {
    const {error} = this.state;
    if (error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(error.message ?? '')) {
        throw error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  competitorCount,
  isGameMenuOpen,
  isHowToPlayOpen,
  assistOn,
  onHudUpdate,
  multiplayerClient = null,
  localSlotIndex = 0,
  playerDisplayName = 'You',
  playerOutfit,
  matchDurationSec,
  arenaId = 'snow_bowl',
  playerTrailColor,
  onPlayerKo,
  onPlayerHit,
}: {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  exitChat: (payload: Record<string, unknown>) => Promise<void>;
  gameStateRef: React.MutableRefObject<GameState>;
  externalInputRef?: React.MutableRefObject<InputSnapshot>;
  touchRef: React.MutableRefObject<TouchState>;
  competitorCount: number;
  isGameMenuOpen: boolean;
  isHowToPlayOpen: boolean;
  assistOn: boolean;
  onHudUpdate: (hud: MatchHudSnapshot) => void;
  multiplayerClient?: MultiplayerClient | null;
  localSlotIndex?: number;
  playerDisplayName?: string;
  playerOutfit?: {color: string; pantsColor: string; hat: HatStyle};
  matchDurationSec?: number;
  arenaId?: ArenaId;
  playerTrailColor?: string;
  onPlayerKo?: (streak: number) => void;
  onPlayerHit?: (isKo: boolean, damage: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);

  const createGlRenderer = useCallback(
    (defaultProps: Record<string, unknown> | HTMLCanvasElement) => {
      try {
        const params =
          defaultProps instanceof HTMLCanvasElement
            ? {canvas: defaultProps}
            : defaultProps;
        const renderer = new THREE.WebGLRenderer({
          ...params,
          antialias: true,
          powerPreference: 'high-performance',
        });
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.76;
        return renderer;
      } catch (err) {
        console.error(err);
        setWebGlAvailable(false);
        return new Promise<never>(() => {});
      }
    },
    [],
  );

  const isPhysicsPaused =
    gameState.status !== 'PLAYING' || isGameMenuOpen || isHowToPlayOpen;

  const initialSpawn =
    SPAWN_CORNERS[multiplayerClient ? localSlotIndex : 0] ?? SPAWN_CORNERS[0];
  const initYaw = Math.atan2(initialSpawn[0], initialSpawn[2]);
  const initCamX = getConfig('cameraX');
  const initCamZ = getConfig('cameraZ');
  const initCamPos: [number, number, number] = [
    initialSpawn[0] + (initCamX * Math.cos(initYaw) + initCamZ * Math.sin(initYaw)),
    getConfig('cameraY'),
    initialSpawn[2] + (-initCamX * Math.sin(initYaw) + initCamZ * Math.cos(initYaw)),
  ];

  const isAimCursorActive =
    gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen;

  return (
    <div
      ref={containerRef}
      className={`w-full h-full canvas-wrapper ${
        isAimCursorActive ? 'snowball-aim-cursor' : ''
      }`}>
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            shadows="soft"
            dpr={[1, 1.75]}
            camera={{
              fov: getConfig('fov'),
              near: 0.1,
              far: 1000,
              position: initCamPos,
            }}
            gl={createGlRenderer}
            scene={{
              background: new THREE.Color(getConfig('backgroundColor')),
            }}>
            <Suspense fallback={null}>
              <CameraSetup />

              {/* Procedural offline IBL environment map for realistic reflections on ice, glass, metal & paint */}
              <Environment resolution={128} frames={1}>
                <Lightformer
                  form="ring"
                  intensity={arenaId === 'aurora_night' ? 1.2 : 1.9}
                  color={
                    arenaId === 'aurora_night'
                      ? '#34d399'
                      : arenaId === 'frost_fortress'
                        ? '#fed7aa'
                        : '#e0f2fe'
                  }
                  scale={18}
                  position={[0, 12, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                />
                <Lightformer
                  form="circle"
                  intensity={arenaId === 'aurora_night' ? 1.5 : 3.2}
                  color={
                    arenaId === 'frost_fortress'
                      ? '#fde68a'
                      : arenaId === 'aurora_night'
                        ? '#38bdf8'
                        : '#fff7ed'
                  }
                  scale={8}
                  position={[14, 14, 14]}
                  target={[0, 0, 0]}
                />
                <Lightformer
                  form="rect"
                  intensity={arenaId === 'aurora_night' ? 0.6 : 1.0}
                  color={arenaId === 'aurora_night' ? '#1e3a5f' : '#bae6fd'}
                  scale={[30, 8, 1]}
                  position={[0, 2, -20]}
                />
              </Environment>

              <ambientLight
                color={
                  arenaId === 'aurora_night'
                    ? '#6366f1'
                    : arenaId === 'frost_fortress'
                      ? '#c4a1b8'
                      : getConfig('ambientColor')
                }
                intensity={
                  getConfig('ambientIntensity') *
                  (arenaId === 'aurora_night' ? 0.45 : 0.78) *
                  (getArenaMeta(arenaId).ambientBoost ?? 1)
                }
              />
              <SunLight arenaId={arenaId} />
              <hemisphereLight
                color={
                  arenaId === 'aurora_night'
                    ? '#38bdf8'
                    : arenaId === 'frost_fortress'
                      ? '#f5b7c8'
                      : getConfig('hemiSkyColor')
                }
                groundColor={
                  arenaId === 'aurora_night'
                    ? '#0f172a'
                    : arenaId === 'frost_fortress'
                      ? '#574c5e'
                      : getConfig('hemiGroundColor')
                }
                intensity={
                  getConfig('hemiIntensity') *
                  (arenaId === 'aurora_night' ? 0.75 : 1.05) *
                  (getArenaMeta(arenaId).ambientBoost ?? 1)
                }
              />

              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                timeStep={1 / 60}
                paused={isPhysicsPaused}
                interpolate={true}>
                <Scene
                  gameState={gameState}
                  setGameState={setGameState}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  gameStateRef={gameStateRef}
                  competitorCount={competitorCount}
                  isGameMenuOpen={isGameMenuOpen}
                  isHowToPlayOpen={isHowToPlayOpen}
                  assistOn={assistOn}
                  onHudUpdate={onHudUpdate}
                  multiplayerClient={multiplayerClient}
                  localSlotIndex={localSlotIndex}
                  playerDisplayName={playerDisplayName}
                  playerOutfit={playerOutfit}
                  matchDurationSec={matchDurationSec}
                  arenaId={arenaId}
                  playerTrailColor={playerTrailColor}
                  onPlayerKo={onPlayerKo}
                  onPlayerHit={onPlayerHit}
                />
              </Physics>

              <EffectComposer>
                <Bloom
                  luminanceThreshold={1.25}
                  luminanceSmoothing={0.85}
                  intensity={arenaId === 'aurora_night' ? 0.45 : 0.28}
                  mipmapBlur
                />
                <Vignette eskil={false} offset={0.24} darkness={0.28} />
              </EffectComposer>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
