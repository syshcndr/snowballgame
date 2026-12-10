import http from 'http';
import {WebSocketServer} from 'ws';

const PORT = Number(process.env.PORT || 8080);

const MAX_SLOTS = 16;
const MAX_PUBLIC_BOTS = 2;
const ARENA_RADIUS = 23;
const MATCH_DURATION_SEC = 300;
const SNOWBALL_SPEED = 20;
const SNOWBALL_GRAVITY = 9.5;
const SNOWBALL_DAMAGE = 25;
const MAX_AMMO = 5;
const AMMO_RECHARGE_SEC = 1.1;
const KO_BONUS_POINTS = 25;
const MAX_HEALTH = 100;
const PICKUP_COOLDOWN = 15;
const PICKUP_HEAL = 45;
const PICKUP_SPEED_DURATION = 6;
const TRIPLE_DURATION = 10;
const MEGA_DURATION = 10;
const SHIELD_GIFT_DURATION = 7;
const GIFT_KINDS = ['health', 'triple', 'mega', 'shield'];
const STORM_START_SEC = 60;
const STORM_MIN_RADIUS = 8.5;
const SIM_TICK_MS = 33; // ~30 Hz simulation
const BROADCAST_TICK_MS = 50; // 20 Hz state snapshots

// Bit-reversed opposite-pair ordering so 2P, 4P, 8P, and 16P always spawn maximally spread & opposite
const SPAWN_RING_ORDER = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
const SPAWN_CORNERS = SPAWN_RING_ORDER.map((step) => {
  const ang = (step / MAX_SLOTS) * Math.PI * 2;
  return [+(Math.sin(ang) * 15.5).toFixed(2), 0, +(Math.cos(ang) * 15.5).toFixed(2)];
});

const SLOT_PALETTE = [
  {botName: 'Yeti', color: '#2563eb', pantsColor: '#1e3a8a', skinColor: '#fcd5b5', personality: 'hunter'},
  {botName: 'Blaze', color: '#dc2626', pantsColor: '#7f1d1d', skinColor: '#f8d0b0', personality: 'rusher'},
  {botName: 'Frosty', color: '#16a34a', pantsColor: '#14532d', skinColor: '#f5c7a3', personality: 'strafer'},
  {botName: 'Sunny', color: '#ea580c', pantsColor: '#7c2d12', skinColor: '#e8b48c', personality: 'hunter'},
  {botName: 'Glacier', color: '#0891b2', pantsColor: '#164e63', skinColor: '#f8d0b0', personality: 'strafer'},
  {botName: 'Berry', color: '#9333ea', pantsColor: '#581c87', skinColor: '#fcd5b5', personality: 'rusher'},
  {botName: 'Mint', color: '#059669', pantsColor: '#064e3b', skinColor: '#f5c7a3', personality: 'hunter'},
  {botName: 'Ember', color: '#e11d48', pantsColor: '#881337', skinColor: '#e8b48c', personality: 'rusher'},
  {botName: 'Aurora', color: '#7c3aed', pantsColor: '#4c1d95', skinColor: '#fcd5b5', personality: 'strafer'},
  {botName: 'Polar', color: '#0284c7', pantsColor: '#0c4a6e', skinColor: '#f8d0b0', personality: 'hunter'},
  {botName: 'Cocoa', color: '#b45309', pantsColor: '#78350f', skinColor: '#d99e73', personality: 'rusher'},
  {botName: 'Tundra', color: '#4f46e5', pantsColor: '#312e81', skinColor: '#f5c7a3', personality: 'strafer'},
  {botName: 'Flurry', color: '#db2777', pantsColor: '#831843', skinColor: '#fcd5b5', personality: 'hunter'},
  {botName: 'Icicle', color: '#0d9488', pantsColor: '#134e4a', skinColor: '#f8d0b0', personality: 'strafer'},
  {botName: 'Blizzard', color: '#ca8a04', pantsColor: '#713f12', skinColor: '#e8b48c', personality: 'rusher'},
  {botName: 'Summit', color: '#1d4ed8', pantsColor: '#1e3a8a', skinColor: '#f5c7a3', personality: 'hunter'},
];

const ARENA_FORTS = {
  snow_bowl: [
    {position: [-8.5, 0, -8.5], size: [3.6, 1.45, 1.5], rotationY: Math.PI / 4},
    {position: [8.5, 0, -8.5], size: [3.6, 1.45, 1.5], rotationY: -Math.PI / 4},
    {position: [-8.5, 0, 8.5], size: [3.6, 1.45, 1.5], rotationY: -Math.PI / 4},
    {position: [8.5, 0, 8.5], size: [3.6, 1.45, 1.5], rotationY: Math.PI / 4},
    {position: [0, 0, -13.5], size: [4.2, 1.75, 1.5], rotationY: 0},
    {position: [0, 0, 13.5], size: [4.2, 1.75, 1.5], rotationY: 0},
    {position: [-13.5, 0, 0], size: [1.5, 1.75, 4.2], rotationY: 0},
    {position: [13.5, 0, 0], size: [1.5, 1.75, 4.2], rotationY: 0},
  ],
  frozen_lake: [
    {position: [-4.5, 0, 0], size: [1.6, 1.8, 4.8], rotationY: 0},
    {position: [4.5, 0, 0], size: [1.6, 1.8, 4.8], rotationY: 0},
    {position: [-11.5, 0, -10.5], size: [3.2, 1.7, 1.5], rotationY: Math.PI / 4},
    {position: [11.5, 0, -10.5], size: [3.2, 1.7, 1.5], rotationY: -Math.PI / 4},
    {position: [-11.5, 0, 10.5], size: [3.2, 1.7, 1.5], rotationY: -Math.PI / 4},
    {position: [11.5, 0, 10.5], size: [3.2, 1.7, 1.5], rotationY: Math.PI / 4},
  ],
  frost_fortress: [
    {position: [0, 0, -5.5], size: [5.0, 1.8, 1.6], rotationY: 0},
    {position: [0, 0, 5.5], size: [5.0, 1.8, 1.6], rotationY: 0},
    {position: [-6.5, 0, 0], size: [1.6, 1.75, 4.6], rotationY: 0},
    {position: [6.5, 0, 0], size: [1.6, 1.75, 4.6], rotationY: 0},
    {position: [-12.5, 0, -11.0], size: [3.8, 1.6, 1.6], rotationY: Math.PI / 4},
    {position: [12.5, 0, -11.0], size: [3.8, 1.6, 1.6], rotationY: -Math.PI / 4},
    {position: [-12.5, 0, 11.0], size: [3.8, 1.6, 1.6], rotationY: -Math.PI / 4},
    {position: [12.5, 0, 11.0], size: [3.8, 1.6, 1.6], rotationY: Math.PI / 4},
  ],
  aurora_night: [
    {position: [0, 0, -7.2], size: [3.8, 1.9, 1.5], rotationY: 0},
    {position: [0, 0, 7.2], size: [3.8, 1.9, 1.5], rotationY: 0},
    {position: [-7.2, 0, 0], size: [1.5, 1.9, 3.8], rotationY: 0},
    {position: [7.2, 0, 0], size: [1.5, 1.9, 3.8], rotationY: 0},
    {position: [-12.5, 0, -12.5], size: [2.8, 1.7, 1.5], rotationY: Math.PI / 4},
    {position: [12.5, 0, -12.5], size: [2.8, 1.7, 1.5], rotationY: -Math.PI / 4},
    {position: [-12.5, 0, 12.5], size: [2.8, 1.7, 1.5], rotationY: -Math.PI / 4},
    {position: [12.5, 0, 12.5], size: [2.8, 1.7, 1.5], rotationY: Math.PI / 4},
  ],
  alpine_village: [
    {position: [-6.5, 0, -6.5], size: [4.2, 1.75, 2.0], rotationY: 0},
    {position: [6.5, 0, -6.5], size: [4.2, 1.75, 2.0], rotationY: 0},
    {position: [-6.5, 0, 6.5], size: [4.2, 1.75, 2.0], rotationY: 0},
    {position: [6.5, 0, 6.5], size: [4.2, 1.75, 2.0], rotationY: 0},
    {position: [-14.0, 0, 0], size: [2.0, 1.6, 4.4], rotationY: 0},
    {position: [14.0, 0, 0], size: [2.0, 1.6, 4.4], rotationY: 0},
  ],
  glacier_maze: [
    {position: [0, 0, -4.2], size: [6.2, 1.85, 1.4], rotationY: 0},
    {position: [0, 0, 4.2], size: [6.2, 1.85, 1.4], rotationY: 0},
    {position: [-9.2, 0, -4.5], size: [1.4, 1.85, 5.2], rotationY: 0},
    {position: [9.2, 0, 4.5], size: [1.4, 1.85, 5.2], rotationY: 0},
    {position: [-9.2, 0, 7.5], size: [4.6, 1.75, 1.4], rotationY: 0},
    {position: [9.2, 0, -7.5], size: [4.6, 1.75, 1.4], rotationY: 0},
    {position: [0, 0, -12.5], size: [4.8, 1.75, 1.4], rotationY: 0},
    {position: [0, 0, 12.5], size: [4.8, 1.75, 1.4], rotationY: 0},
  ],
};
const VALID_ARENAS = [
  'snow_bowl',
  'frozen_lake',
  'frost_fortress',
  'aurora_night',
  'alpine_village',
  'glacier_maze',
];

function normalizeArenaId(raw) {
  return VALID_ARENAS.includes(raw) ? raw : 'snow_bowl';
}

const DROP_SLOT_COUNT = 1;
const DROP_START_Y = 18;
const DROP_GROUND_Y = 0.85;
const DROP_FALL_SPEED = (DROP_START_Y - DROP_GROUND_Y) / 8;

function pickRandomDropSpot(arenaId = 'snow_bowl') {
  for (let attempt = 0; attempt < 24; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2.5 + Math.random() * (ARENA_RADIUS - 5.5);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!checkFortHit(x, 0.8, z, arenaId)) {
      return {x: Number(x.toFixed(2)), z: Number(z.toFixed(2))};
    }
  }
  return {x: 0, z: 0};
}

function pickRandomGiftKind() {
  return GIFT_KINDS[Math.floor(Math.random() * GIFT_KINDS.length)];
}

function createInitialDrops(arenaId = 'snow_bowl') {
  return Array.from({length: DROP_SLOT_COUNT}, (_, idx) => {
    const spot = pickRandomDropSpot(arenaId);
    return {
      id: `drop-${idx}`,
      kind: pickRandomGiftKind(),
      x: spot.x,
      y: DROP_START_Y,
      z: spot.z,
      cooldown: PICKUP_COOLDOWN,
    };
  });
}

const rooms = new Map();
let nextClientId = 1;
let nextSnowballId = 1;

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function sanitizeName(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
  return cleaned || fallback;
}

function createFighterSlot(slotIndex, activeByDefault = true) {
  const sp = SPAWN_CORNERS[slotIndex];
  const pal = SLOT_PALETTE[slotIndex];
  return {
    slotIndex,
    id: `slot-${slotIndex}`,
    clientId: null,
    ws: null,
    isBot: true,
    active: activeByDefault,
    name: pal.botName,
    color: pal.color,
    pantsColor: pal.pantsColor,
    skinColor: pal.skinColor,
    hat: 'beanie',
    personality: pal.personality,
    x: sp[0],
    y: 0,
    z: sp[2],
    vx: 0,
    vz: 0,
    rotY: Math.atan2(-sp[0], -sp[2]) + Math.PI,
    hp: MAX_HEALTH,
    maxHp: MAX_HEALTH,
    score: 0,
    hits: 0,
    knockdowns: 0,
    streak: 0,
    shieldTimer: 0,
    speedTimer: 0,
    tripleTimer: 0,
    megaTimer: 0,
    actionTimer: 0,
    throwCooldown: 0.4 * slotIndex,
    ammo: MAX_AMMO,
    ammoRecharge: 0,
    strafeSign: slotIndex % 2 === 0 ? 1 : -1,
    aiThinkTimer: 0.3 * slotIndex,
  };
}

function clampDurationSec(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return MATCH_DURATION_SEC;
  return Math.max(180, Math.min(900, Math.round(n)));
}

function clampMaxPlayers(raw, fallback = MAX_SLOTS) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(MAX_SLOTS, Math.round(n)));
}

function syncPublicBots(room) {
  if (room.isPrivate) {
    for (const f of room.fighters) {
      if (f.isBot) f.active = false;
    }
    return;
  }
  let activeBots = 0;
  for (const f of room.fighters) {
    if (!f.isBot) {
      f.active = true;
      continue;
    }
    if (activeBots < MAX_PUBLIC_BOTS) {
      f.active = true;
      activeBots++;
    } else {
      f.active = false;
    }
  }
}

function createRoom(
  roomId,
  isPrivate,
  durationSec = MATCH_DURATION_SEC,
  arenaId = 'snow_bowl',
  maxPlayers = MAX_SLOTS,
) {
  const priv = Boolean(isPrivate);
  const matchDurationSec = clampDurationSec(durationSec);
  const cleanArena = normalizeArenaId(arenaId);
  const slotCap = clampMaxPlayers(maxPlayers, MAX_SLOTS);
  const room = {
    id: roomId,
    isPrivate: priv,
    arenaId: cleanArena,
    maxPlayers: slotCap,
    createdAt: Date.now(),
    emptySince: null,
    roundNumber: 1,
    roundState: 'playing', // 'playing' | 'over'
    launchTimer: priv ? 0 : 1.6,
    matchDurationSec,
    timeLeft: matchDurationSec,
    stormRadius: ARENA_RADIUS,
    fighters: Array.from({length: slotCap}, (_, i) =>
      createFighterSlot(i, false),
    ),
    snowballs: [],
    pickups: createInitialDrops(cleanArena),
  };
  syncPublicBots(room);
  rooms.set(roomId, room);
  return room;
}

function getHumanCount(room) {
  let count = 0;
  for (const f of room.fighters) {
    if (!f.isBot && f.ws) count++;
  }
  return count;
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room, payload) {
  const msg = JSON.stringify(payload);
  for (const f of room.fighters) {
    if (!f.isBot && f.ws && f.ws.readyState === 1) {
      f.ws.send(msg);
    }
  }
}

function resetFighterToSpawn(f, withShield = true) {
  const sp = SPAWN_CORNERS[f.slotIndex];
  f.x = sp[0];
  f.y = 0;
  f.z = sp[2];
  f.vx = 0;
  f.vz = 0;
  f.rotY = Math.atan2(-sp[0], -sp[2]) + Math.PI;
  f.hp = f.maxHp;
  f.streak = 0;
  f.shieldTimer = withShield ? 2.2 : 0;
  f.speedTimer = 0;
  f.tripleTimer = 0;
  f.megaTimer = 0;
  f.actionTimer = 0;
  f.ammo = MAX_AMMO;
  f.ammoRecharge = 0;
}

function startNextRound(room) {
  room.roundNumber += 1;
  room.roundState = 'playing';
  room.launchTimer = 1.6;
  room.timeLeft = room.matchDurationSec || MATCH_DURATION_SEC;
  room.stormRadius = ARENA_RADIUS;
  room.snowballs.length = 0;
  room.pickups = createInitialDrops();
  for (const f of room.fighters) {
    f.score = 0;
    f.hits = 0;
    f.knockdowns = 0;
    resetFighterToSpawn(f, false);
  }
  broadcastRoom(room, {
    type: 'round_started',
    roomId: room.id,
    roundNumber: room.roundNumber,
    timeLeft: room.timeLeft,
    launchTimer: room.launchTimer,
  });
}

function checkFortHit(x, y, z, arenaId = 'snow_bowl') {
  const forts = ARENA_FORTS[arenaId] || ARENA_FORTS.snow_bowl;
  for (let k = 0; k < forts.length; k++) {
    const fort = forts[k];
    if (y > fort.size[1] + 0.15) continue;
    const dx = x - fort.position[0];
    const dz = z - fort.position[2];
    const cos = Math.cos(-fort.rotationY);
    const sin = Math.sin(-fort.rotationY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (
      Math.abs(lx) <= fort.size[0] * 0.5 + 0.25 &&
      Math.abs(lz) <= fort.size[2] * 0.5 + 0.25
    ) {
      return true;
    }
  }
  return false;
}

function spawnSnowball(room, owner, ox, oy, oz, dx, dy, dz, isMega = false) {
  if (room.snowballs.length >= 72) {
    room.snowballs.shift();
  }
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  const speed = isMega ? SNOWBALL_SPEED * 0.92 : SNOWBALL_SPEED;
  const sb = {
    id: nextSnowballId++,
    ownerSlot: owner.slotIndex,
    x: ox,
    y: oy,
    z: oz,
    vx: nx * speed,
    vy: ny * speed,
    vz: nz * speed,
    life: 2.3,
    isMega,
  };
  room.snowballs.push(sb);
  owner.actionTimer = 0.28;
  broadcastRoom(room, {
    type: 'snowball_spawn',
    id: sb.id,
    ownerSlot: sb.ownerSlot,
    x: sb.x,
    y: sb.y,
    z: sb.z,
    vx: sb.vx,
    vy: sb.vy,
    vz: sb.vz,
    isMega,
  });
}

function stepBotAI(room, bot, dt) {
  if (room.launchTimer > 0) {
    bot.vx = 0;
    bot.vz = 0;
    return;
  }

  bot.aiThinkTimer -= dt;
  if (bot.aiThinkTimer <= 0) {
    bot.aiThinkTimer = 0.7 + Math.random() * 0.7;
    if (Math.random() < 0.45) bot.strafeSign *= -1;
  }

  // Pick nearest active opponent
  let target = null;
  let bestDistSq = Infinity;
  for (const other of room.fighters) {
    if (other.slotIndex === bot.slotIndex || !other.active) continue;
    const dSq = (other.x - bot.x) ** 2 + (other.z - bot.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      target = other;
    }
  }

  const speed = 5.4 * (bot.speedTimer > 0 ? 1.4 : 1);
  let goalX = 0;
  let goalZ = 0;

  // Seek landed parachute gift drop if low HP
  let soughtPickup = false;
  if (bot.hp < bot.maxHp * 0.6) {
    let bestPk = null;
    let pkDistSq = Infinity;
    for (const pk of room.pickups) {
      if (pk.cooldown > 0 || pk.y > 2.2) continue;
      const dSq = (pk.x - bot.x) ** 2 + (pk.z - bot.z) ** 2;
      if (dSq < pkDistSq) {
        pkDistSq = dSq;
        bestPk = pk;
      }
    }
    if (bestPk) {
      goalX = bestPk.x - bot.x;
      goalZ = bestPk.z - bot.z;
      soughtPickup = true;
    }
  }

  if (!soughtPickup && target) {
    const tx = target.x - bot.x;
    const tz = target.z - bot.z;
    const dist = Math.hypot(tx, tz) || 1;
    const dirX = tx / dist;
    const dirZ = tz / dist;
    const perpX = -dirZ * bot.strafeSign;
    const perpZ = dirX * bot.strafeSign;

    const preferred =
      bot.personality === 'rusher' ? 6.5 : bot.personality === 'strafer' ? 11 : 9;
    let radial = 0;
    if (dist > preferred + 2.5) radial = 0.85;
    else if (dist < preferred - 2.2) radial = -0.7;

    goalX = dirX * radial + perpX * 0.75;
    goalZ = dirZ * radial + perpZ * 0.75;
    bot.rotY = Math.atan2(dirX, dirZ) + Math.PI;

    if (bot.throwCooldown <= 0 && dist < 24 && target.shieldTimer <= 0) {
      bot.throwCooldown = 0.75 + Math.random() * 0.45;
      const spread = (Math.random() - 0.5) * 0.14;
      const cos = Math.cos(spread);
      const sin = Math.sin(spread);
      const aimX = dirX * cos - dirZ * sin;
      const aimZ = dirX * sin + dirZ * cos;
      const aimY = Math.min(0.45, Math.max(0.08, dist * 0.017));
      spawnSnowball(
        room,
        bot,
        bot.x + dirX * 0.65,
        1.25,
        bot.z + dirZ * 0.65,
        aimX,
        aimY,
        aimZ,
      );
    }
  }

  // Keep bots inside arena circle
  const distFromCenter = Math.hypot(bot.x, bot.z);
  if (distFromCenter > ARENA_RADIUS - 3.5) {
    goalX += -bot.x * 0.15;
    goalZ += -bot.z * 0.15;
  }

  const gLen = Math.hypot(goalX, goalZ);
  if (gLen > 0.01) {
    bot.vx = (goalX / gLen) * speed;
    bot.vz = (goalZ / gLen) * speed;
  } else {
    bot.vx = 0;
    bot.vz = 0;
  }

  const nextX = bot.x + bot.vx * dt;
  const nextZ = bot.z + bot.vz * dt;
  if (!checkFortHit(nextX, 0.8, nextZ, room.arenaId)) {
    bot.x = nextX;
    bot.z = nextZ;
  } else {
    bot.strafeSign *= -1;
  }

  const clampedDist = Math.hypot(bot.x, bot.z);
  if (clampedDist > ARENA_RADIUS - 1.2) {
    const scale = (ARENA_RADIUS - 1.2) / clampedDist;
    bot.x *= scale;
    bot.z *= scale;
  }
}

function stepRoom(room, dt) {
  if (room.roundState === 'over') return;

  const waitingForFriends = room.isPrivate && getHumanCount(room) < 2;

  if (room.launchTimer > 0) {
    room.launchTimer = Math.max(0, room.launchTimer - dt);
  } else if (!waitingForFriends) {
    room.timeLeft = Math.max(0, room.timeLeft - dt);
    const stormTrigger = Math.min(
      STORM_START_SEC,
      Math.floor((room.matchDurationSec || MATCH_DURATION_SEC) * 0.4),
    );
    if (room.timeLeft <= stormTrigger) {
      const t = 1 - Math.max(0, room.timeLeft) / Math.max(1, stormTrigger);
      room.stormRadius = ARENA_RADIUS - (ARENA_RADIUS - STORM_MIN_RADIUS) * t;
    } else {
      room.stormRadius = ARENA_RADIUS;
    }
    if (room.timeLeft <= 0) {
      room.roundState = 'over';
      broadcastRoom(room, {
        type: 'round_over',
        roomId: room.id,
        roundNumber: room.roundNumber,
        fighters: serializeFighters(room),
      });
      return;
    }
  }

  // Update fighter timers, blizzard storm damage & bot AI
  for (const f of room.fighters) {
    if (!f.active) continue;
    if (f.shieldTimer > 0) f.shieldTimer = Math.max(0, f.shieldTimer - dt);
    if (f.speedTimer > 0) f.speedTimer = Math.max(0, f.speedTimer - dt);
    if (f.tripleTimer > 0) f.tripleTimer = Math.max(0, f.tripleTimer - dt);
    if (f.megaTimer > 0) f.megaTimer = Math.max(0, f.megaTimer - dt);
    if (f.actionTimer > 0) f.actionTimer = Math.max(0, f.actionTimer - dt);
    if (f.throwCooldown > 0) f.throwCooldown = Math.max(0, f.throwCooldown - dt);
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
    if (
      !waitingForFriends &&
      room.launchTimer <= 0 &&
      room.stormRadius < ARENA_RADIUS - 0.5 &&
      f.shieldTimer <= 0
    ) {
      const dCenter = Math.hypot(f.x, f.z);
      if (dCenter > room.stormRadius) {
        f.hp = Math.max(0, f.hp - 8 * dt);
        if (f.hp <= 0) {
          resetFighterToSpawn(f, true);
        }
      }
    }
    if (f.isBot) {
      stepBotAI(room, f, dt);
    }
  }

  // Update random parachute Gift Drops (health / triple / mega / shield)
  for (const pk of room.pickups) {
    if (pk.cooldown > 0) {
      pk.cooldown = Math.max(0, pk.cooldown - dt);
      if (pk.cooldown <= 0) {
        const spot = pickRandomDropSpot(room.arenaId);
        pk.kind = pickRandomGiftKind();
        pk.x = spot.x;
        pk.z = spot.z;
        pk.y = DROP_START_Y;
      }
      continue;
    }

    if (pk.y > DROP_GROUND_Y) {
      pk.y = Math.max(DROP_GROUND_Y, pk.y - DROP_FALL_SPEED * dt);
    }

    // Collectible once it lands (or is right above the ground)
    if (pk.y > 1.8) continue;

    for (const f of room.fighters) {
      if (!f.active) continue;
      const dSq = (f.x - pk.x) ** 2 + (f.z - pk.z) ** 2;
      if (dSq <= 1.45 * 1.45) {
        const kind = pk.kind || 'health';
        pk.cooldown = PICKUP_COOLDOWN;
        pk.y = DROP_START_Y;
        if (kind === 'health') {
          f.hp = Math.min(f.maxHp, f.hp + PICKUP_HEAL);
          f.speedTimer = PICKUP_SPEED_DURATION;
        } else if (kind === 'triple') {
          f.tripleTimer = TRIPLE_DURATION;
        } else if (kind === 'mega') {
          f.megaTimer = MEGA_DURATION;
        } else if (kind === 'shield') {
          f.shieldTimer = Math.max(f.shieldTimer, SHIELD_GIFT_DURATION);
          f.speedTimer = Math.max(f.speedTimer, 5);
        }
        broadcastRoom(room, {
          type: 'pickup',
          pickupId: pk.id,
          kind,
          slotIndex: f.slotIndex,
          playerName: f.name,
          x: pk.x,
          z: pk.z,
        });
        break;
      }
    }
  }

  // Update snowballs
  const hitRadSq = 0.82 * 0.82;
  for (let i = room.snowballs.length - 1; i >= 0; i--) {
    const sb = room.snowballs[i];
    sb.life -= dt;
    sb.vy -= SNOWBALL_GRAVITY * dt;
    sb.x += sb.vx * dt;
    sb.y += sb.vy * dt;
    sb.z += sb.vz * dt;

    let exploded = false;
    if (
      sb.life <= 0 ||
      sb.y <= 0.12 ||
      Math.hypot(sb.x, sb.z) > ARENA_RADIUS + 2 ||
      checkFortHit(sb.x, sb.y, sb.z, room.arenaId)
    ) {
      exploded = true;
    }

    if (!exploded) {
      const hitRad = sb.isMega ? 1.18 : 0.82;
      const effHitRadSq = hitRad * hitRad;
      for (const target of room.fighters) {
        if (!target.active || target.slotIndex === sb.ownerSlot || target.shieldTimer > 0) continue;
        const dx = sb.x - target.x;
        const dz = sb.z - target.z;
        if (
          dx * dx + dz * dz <= effHitRadSq &&
          sb.y >= target.y - 0.1 &&
          sb.y <= target.y + 1.95
        ) {
          exploded = true;
          const attacker = room.fighters[sb.ownerSlot];
          const dmg = sb.isMega ? 45 : SNOWBALL_DAMAGE;
          target.hp = Math.max(0, target.hp - dmg);
          if (attacker) {
            attacker.hits += 1;
          }

          const kbLen = Math.hypot(sb.vx, sb.vz) || 1;
          const kbMag = sb.isMega ? 11.5 : 5.5;
          const kbX = (sb.vx / kbLen) * kbMag;
          const kbZ = (sb.vz / kbLen) * kbMag;

          let knockedOut = false;
          let streak = 0;
          if (target.hp <= 0) {
            knockedOut = true;
            if (attacker) {
              attacker.knockdowns += 1;
              attacker.streak += 1;
              streak = attacker.streak;
              // Knockout-only scoring (+25 pts on elimination)
              attacker.score += KO_BONUS_POINTS;
            }
            resetFighterToSpawn(target, true);
          }

          broadcastRoom(room, {
            type: 'hit',
            snowballId: sb.id,
            attackerSlot: sb.ownerSlot,
            targetSlot: target.slotIndex,
            attackerName: attacker ? attacker.name : 'Rival',
            targetName: target.name,
            damage: dmg,
            isMega: Boolean(sb.isMega),
            kbX: Number(kbX.toFixed(2)),
            kbZ: Number(kbZ.toFixed(2)),
            x: sb.x,
            y: sb.y,
            z: sb.z,
            knockedOut,
            streak,
            koPoints: knockedOut ? KO_BONUS_POINTS : 0,
            targetHp: target.hp,
            attackerScore: attacker ? attacker.score : 0,
            attackerKnockdowns: attacker ? attacker.knockdowns : 0,
          });
          break;
        }
      }
    }

    if (exploded) {
      room.snowballs.splice(i, 1);
    }
  }
}

function serializeFighters(room) {
  return room.fighters.map((f) => ({
    slotIndex: f.slotIndex,
    id: f.id,
    name: f.name,
    isBot: f.isBot,
    active: f.active,
    color: f.color,
    pantsColor: f.pantsColor,
    skinColor: f.skinColor,
    hat: f.hat || 'beanie',
    x: Number(f.x.toFixed(2)),
    y: Number(f.y.toFixed(2)),
    z: Number(f.z.toFixed(2)),
    vx: Number(f.vx.toFixed(2)),
    vz: Number(f.vz.toFixed(2)),
    rotY: Number(f.rotY.toFixed(3)),
    hp: Math.round(f.hp),
    maxHp: f.maxHp,
    score: f.score,
    hits: f.hits,
    knockdowns: f.knockdowns,
    streak: f.streak || 0,
    shieldTimer: Number(f.shieldTimer.toFixed(2)),
    speedTimer: Number(f.speedTimer.toFixed(2)),
    tripleTimer: Number((f.tripleTimer || 0).toFixed(2)),
    megaTimer: Number((f.megaTimer || 0).toFixed(2)),
    ammo: f.ammo ?? MAX_AMMO,
    ammoProgress: Number(((f.ammoRecharge || 0) / AMMO_RECHARGE_SEC).toFixed(2)),
    actionTimer: Number(f.actionTimer.toFixed(2)),
  }));
}

function assignPlayerToRoom(ws, clientId, room, playerName, outfit) {
  const freeSlot = room.fighters.find((f) => f.isBot);
  if (!freeSlot) {
    const cap = room.maxPlayers || MAX_SLOTS;
    sendJson(ws, {
      type: 'error',
      code: 'ROOM_FULL',
      message: `Room ${room.id} is full (${cap}/${cap} players).`,
    });
    return null;
  }

  const cleanName = sanitizeName(playerName, `Player ${freeSlot.slotIndex + 1}`);
  const pal = SLOT_PALETTE[freeSlot.slotIndex];
  freeSlot.isBot = false;
  freeSlot.active = true;
  freeSlot.clientId = clientId;
  freeSlot.ws = ws;
  freeSlot.name = cleanName;
  freeSlot.color =
    typeof outfit?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(outfit.color)
      ? outfit.color
      : pal.color;
  freeSlot.pantsColor =
    typeof outfit?.pantsColor === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(outfit.pantsColor)
      ? outfit.pantsColor
      : pal.pantsColor;
  freeSlot.hat =
    ['beanie', 'santa', 'tophat', 'visor'].includes(outfit?.hat)
      ? outfit.hat
      : 'beanie';
  freeSlot.score = 0;
  freeSlot.hits = 0;
  freeSlot.knockdowns = 0;
  freeSlot.streak = 0;
  resetFighterToSpawn(freeSlot, true);
  room.emptySince = null;
  syncPublicBots(room);

  // When a 2nd friend joins a private room, trigger a brief 3-2-1 countdown
  if (
    room.isPrivate &&
    getHumanCount(room) === 2 &&
    room.timeLeft === (room.matchDurationSec || MATCH_DURATION_SEC)
  ) {
    room.launchTimer = 1.6;
  }

  // If the room was sitting on round_over with 0 humans, start fresh
  if (room.roundState === 'over' && getHumanCount(room) === 1) {
    startNextRound(room);
  }

  sendJson(ws, {
    type: 'room_joined',
    roomId: room.id,
    isPrivate: room.isPrivate,
    arenaId: room.arenaId || 'snow_bowl',
    slotIndex: freeSlot.slotIndex,
    clientId,
    humanCount: getHumanCount(room),
    maxPlayers: room.maxPlayers || MAX_SLOTS,
    roundNumber: room.roundNumber,
    timeLeft: room.timeLeft,
    launchTimer: room.launchTimer,
    fighters: serializeFighters(room),
  });

  broadcastRoom(room, {
    type: 'room_meta',
    roomId: room.id,
    humanCount: getHumanCount(room),
    maxPlayers: room.maxPlayers || MAX_SLOTS,
    joinedName: cleanName,
    slotIndex: freeSlot.slotIndex,
  });

  return freeSlot;
}

function removePlayerFromRoom(room, slotIndex) {
  const f = room.fighters[slotIndex];
  if (!f || f.isBot) return;
  const pal = SLOT_PALETTE[slotIndex];
  const leftName = f.name;
  f.isBot = true;
  f.active = false;
  f.clientId = null;
  f.ws = null;
  f.name = pal.botName;
  f.score = 0;
  f.hits = 0;
  f.knockdowns = 0;
  resetFighterToSpawn(f, true);
  syncPublicBots(room);

  const humans = getHumanCount(room);
  if (humans === 0) {
    room.emptySince = Date.now();
  } else {
    broadcastRoom(room, {
      type: 'room_meta',
      roomId: room.id,
      humanCount: humans,
      maxPlayers: room.maxPlayers || MAX_SLOTS,
      leftName,
      slotIndex,
    });
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health') {
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(
      JSON.stringify({
        ok: true,
        rooms: rooms.size,
        uptimeSec: Math.round(process.uptime()),
      }),
    );
    return;
  }
  res.writeHead(200, {'Content-Type': 'text/plain'});
  res.end('Snow Bowl Clash Multiplayer Server');
});

const wss = new WebSocketServer({server});

wss.on('connection', (ws) => {
  const clientId = `c-${nextClientId++}`;
  let currentRoom = null;
  let currentSlot = -1;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      sendJson(ws, {type: 'pong'});
      return;
    }

    if (msg.type === 'quick_join') {
      if (currentRoom) {
        removePlayerFromRoom(currentRoom, currentSlot);
        currentRoom = null;
        currentSlot = -1;
      }
      let targetRoom = null;
      const desiredCap = clampMaxPlayers(msg.maxPlayers, MAX_SLOTS);
      for (const room of rooms.values()) {
        const cap = room.maxPlayers || MAX_SLOTS;
        if (!room.isPrivate && getHumanCount(room) < cap) {
          targetRoom = room;
          break;
        }
      }
      if (!targetRoom) {
        targetRoom = createRoom(
          generateRoomId(),
          false,
          msg.durationSec,
          msg.arenaId,
          desiredCap,
        );
      }
      const slot = assignPlayerToRoom(ws, clientId, targetRoom, msg.name, msg.outfit);
      if (slot) {
        currentRoom = targetRoom;
        currentSlot = slot.slotIndex;
      }
      return;
    }

    if (msg.type === 'create_room') {
      if (currentRoom) {
        removePlayerFromRoom(currentRoom, currentSlot);
        currentRoom = null;
        currentSlot = -1;
      }
      const room = createRoom(
        generateRoomId(),
        msg.isPrivate !== false,
        msg.durationSec,
        msg.arenaId,
        clampMaxPlayers(msg.maxPlayers, MAX_SLOTS),
      );
      const slot = assignPlayerToRoom(ws, clientId, room, msg.name, msg.outfit);
      if (slot) {
        currentRoom = room;
        currentSlot = slot.slotIndex;
      }
      return;
    }

    if (msg.type === 'join_room') {
      if (currentRoom) {
        removePlayerFromRoom(currentRoom, currentSlot);
        currentRoom = null;
        currentSlot = -1;
      }
      const requestedId = String(msg.roomId || '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 16);
      if (!requestedId) {
        sendJson(ws, {
          type: 'error',
          code: 'INVALID_ROOM',
          message: 'Please enter a valid room code.',
        });
        return;
      }
      let room = rooms.get(requestedId);
      if (!room) {
        room = createRoom(requestedId, true);
      }
      const slot = assignPlayerToRoom(ws, clientId, room, msg.name, msg.outfit);
      if (slot) {
        currentRoom = room;
        currentSlot = slot.slotIndex;
      }
      return;
    }

    if (msg.type === 'leave_room') {
      if (currentRoom) {
        removePlayerFromRoom(currentRoom, currentSlot);
        currentRoom = null;
        currentSlot = -1;
      }
      return;
    }

    if (!currentRoom || currentSlot < 0) return;
    const fighter = currentRoom.fighters[currentSlot];
    if (!fighter || fighter.clientId !== clientId) return;

    if (msg.type === 'state') {
      if (currentRoom.roundState !== 'playing') return;
      const x = Number(msg.x);
      const y = Number(msg.y);
      const z = Number(msg.z);
      const rotY = Number(msg.rotY);
      const vx = Number(msg.vx);
      const vz = Number(msg.vz);
      if (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(z) &&
        Math.hypot(x, z) <= ARENA_RADIUS + 2
      ) {
        fighter.x = x;
        fighter.y = Math.max(-0.5, Math.min(8, y));
        fighter.z = z;
      }
      if (Number.isFinite(rotY)) fighter.rotY = rotY;
      if (Number.isFinite(vx)) fighter.vx = vx;
      if (Number.isFinite(vz)) fighter.vz = vz;
      return;
    }

    if (msg.type === 'throw') {
      if (currentRoom.roundState !== 'playing' || currentRoom.launchTimer > 0) {
        return;
      }
      if (fighter.throwCooldown > 0 || fighter.ammo <= 0) return;
      fighter.throwCooldown = 0.32;
      fighter.ammo = Math.max(0, fighter.ammo - 1);
      const ox = Number.isFinite(msg.ox) ? msg.ox : fighter.x;
      const oy = Number.isFinite(msg.oy) ? msg.oy : fighter.y + 1.2;
      const oz = Number.isFinite(msg.oz) ? msg.oz : fighter.z;
      const dx = Number.isFinite(msg.dx) ? msg.dx : 0;
      const dy = Number.isFinite(msg.dy) ? msg.dy : 0.14;
      const dz = Number.isFinite(msg.dz) ? msg.dz : -1;
      const isMega = fighter.megaTimer > 0;
      if (fighter.tripleTimer > 0) {
        const angles = [-0.2, 0, 0.2];
        for (const ang of angles) {
          const cos = Math.cos(ang);
          const sin = Math.sin(ang);
          spawnSnowball(
            currentRoom,
            fighter,
            ox,
            oy,
            oz,
            dx * cos - dz * sin,
            dy,
            dx * sin + dz * cos,
            isMega,
          );
        }
      } else {
        spawnSnowball(currentRoom, fighter, ox, oy, oz, dx, dy, dz, isMega);
      }
      return;
    }

    if (msg.type === 'next_round') {
      if (currentRoom.roundState === 'over') {
        startNextRound(currentRoom);
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentSlot >= 0) {
      removePlayerFromRoom(currentRoom, currentSlot);
    }
  });
});

// Simulation loop (30 Hz)
let lastSimTime = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastSimTime) / 1000);
  lastSimTime = now;
  for (const [id, room] of rooms.entries()) {
    // Keep empty rooms alive for 3 minutes so players switching to WhatsApp to share invites don't lose their room
    if (room.emptySince && now - room.emptySince > 180_000) {
      rooms.delete(id);
      continue;
    }
    if (getHumanCount(room) > 0) {
      stepRoom(room, dt);
    }
  }
}, SIM_TICK_MS);

// Snapshot broadcast loop (20 Hz)
setInterval(() => {
  for (const room of rooms.values()) {
    if (getHumanCount(room) === 0) continue;
    broadcastRoom(room, {
      type: 'snapshot',
      timeLeft: Number(room.timeLeft.toFixed(1)),
      launchTimer: Number(room.launchTimer.toFixed(2)),
      stormRadius: Number(room.stormRadius.toFixed(2)),
      roundState: room.roundState,
      humanCount: getHumanCount(room),
      fighters: serializeFighters(room),
      pickups: room.pickups.map((p) => ({
        id: p.id,
        kind: p.kind || 'health',
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        cooldown: Number(p.cooldown.toFixed(1)),
      })),
    });
  }
}, BROADCAST_TICK_MS);

server.listen(PORT, () => {
  console.log(
    `[Snow Bowl Clash] Multiplayer WebSocket server listening on ws://localhost:${PORT}`,
  );
});
