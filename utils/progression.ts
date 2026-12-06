/**
 * Snow Bowl Clash v3 — Persistent progression:
 * Snow Coins, XP Levels & Ranks, Daily Comeback Streak, Match Quests,
 * and Cosmetics Locker (Outfits, Hats, Snowball Trails).
 * Syncs with CrazyGames Data SDK when available, with localStorage fallback.
 */

export type HatStyle = 'beanie' | 'santa' | 'tophat' | 'visor';
export type TrailStyle = 'classic' | 'fire' | 'neon' | 'gold' | 'rainbow';

export interface OutfitOption {
  id: string;
  name: string;
  jacket: string;
  pants: string;
  price: number;
}

export interface HatOption {
  id: HatStyle;
  name: string;
  price: number;
}

export interface TrailOption {
  id: TrailStyle;
  name: string;
  color: string;
  price: number;
}

export const OUTFIT_CATALOG: readonly OutfitOption[] = [
  {id: 'frost', name: 'Frost Blue', jacket: '#2563eb', pants: '#1e3a8a', price: 0},
  {id: 'crimson', name: 'Crimson Spark', jacket: '#e11d48', pants: '#881337', price: 60},
  {id: 'emerald', name: 'Pine Ranger', jacket: '#10b981', pants: '#065f46', price: 80},
  {id: 'gold', name: 'Solar Gold', jacket: '#f59e0b', pants: '#78350f', price: 120},
  {id: 'violet', name: 'Aurora Violet', jacket: '#8b5cf6', pants: '#4c1d95', price: 150},
  {id: 'obsidian', name: 'Midnight Ice', jacket: '#0f172a', pants: '#0284c7', price: 200},
];

export const HAT_CATALOG: readonly HatOption[] = [
  {id: 'beanie', name: 'Classic Beanie', price: 0},
  {id: 'santa', name: 'Festive Cap', price: 75},
  {id: 'visor', name: 'Frost Visor', price: 125},
  {id: 'tophat', name: 'Snowman Top Hat', price: 180},
];

export const TRAIL_CATALOG: readonly TrailOption[] = [
  {id: 'classic', name: 'Frost Mist', color: '#e0f2fe', price: 0},
  {id: 'fire', name: 'Fireball', color: '#f97316', price: 90},
  {id: 'neon', name: 'Cyber Cyan', color: '#22d3ee', price: 110},
  {id: 'gold', name: 'Solar Gold', color: '#facc15', price: 140},
  {id: 'rainbow', name: 'Aurora Pink', color: '#ec4899', price: 180},
];

export interface DailyQuestState {
  date: string;
  kosToday: number;
  matchesToday: number;
  bestStreakToday: number;
  claimedIds: string[];
}

export interface QuestDef {
  id: 'ko_3' | 'streak_2' | 'play_2';
  title: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
}

export const DAILY_QUESTS: readonly QuestDef[] = [
  {id: 'ko_3', title: 'Get 3 KOs', target: 3, rewardCoins: 40, rewardXp: 45},
  {id: 'streak_2', title: 'Double KO Streak', target: 2, rewardCoins: 50, rewardXp: 55},
  {id: 'play_2', title: 'Finish 2 Matches', target: 2, rewardCoins: 60, rewardXp: 65},
];

export interface PlayerProfile {
  coins: number;
  xp: number;
  totalKos: number;
  wins: number;
  matchesPlayed: number;
  ownedOutfits: string[];
  ownedHats: HatStyle[];
  ownedTrails: TrailStyle[];
  equippedOutfit: string;
  equippedHat: HatStyle;
  equippedTrail: TrailStyle;
  lastDailyClaim: string;
  dailyStreak: number;
  quests: DailyQuestState;
}

const STORAGE_KEY = 'snowbowl_profile_v2';

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getYesterdayDateStr(): string {
  const d = new Date(Date.now() - 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDefaultProfile(): PlayerProfile {
  return {
    coins: 50,
    xp: 0,
    totalKos: 0,
    wins: 0,
    matchesPlayed: 0,
    ownedOutfits: ['frost'],
    ownedHats: ['beanie'],
    ownedTrails: ['classic'],
    equippedOutfit: 'frost',
    equippedHat: 'beanie',
    equippedTrail: 'classic',
    lastDailyClaim: '',
    dailyStreak: 0,
    quests: {
      date: getTodayDateStr(),
      kosToday: 0,
      matchesToday: 0,
      bestStreakToday: 0,
      claimedIds: [],
    },
  };
}

function getCrazyDataApi(): {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
} | null {
  if (typeof window === 'undefined') return null;
  const sdk = (window as any).CrazyGames?.SDK;
  if (sdk && sdk.environment !== 'disabled' && sdk.data) {
    return sdk.data;
  }
  return null;
}

export function loadPlayerProfile(): PlayerProfile {
  const def = getDefaultProfile();
  let raw: string | null = null;
  try {
    const cgData = getCrazyDataApi();
    if (cgData?.getItem) {
      raw = cgData.getItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  if (!raw) {
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  if (!raw) return def;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const today = getTodayDateStr();
    const rawQ = parsed.quests;
    const quests: DailyQuestState =
      rawQ && rawQ.date === today
        ? {
            date: today,
            kosToday: Math.max(0, Math.floor(rawQ.kosToday || 0)),
            matchesToday: Math.max(0, Math.floor(rawQ.matchesToday || 0)),
            bestStreakToday: Math.max(0, Math.floor(rawQ.bestStreakToday || 0)),
            claimedIds: Array.isArray(rawQ.claimedIds) ? rawQ.claimedIds : [],
          }
        : def.quests;

    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : def.coins,
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, Math.floor(parsed.xp)) : 0,
      totalKos: typeof parsed.totalKos === 'number' ? Math.max(0, Math.floor(parsed.totalKos)) : 0,
      wins: typeof parsed.wins === 'number' ? Math.max(0, Math.floor(parsed.wins)) : 0,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? Math.max(0, Math.floor(parsed.matchesPlayed)) : 0,
      ownedOutfits: Array.isArray(parsed.ownedOutfits) && parsed.ownedOutfits.length > 0 ? parsed.ownedOutfits : def.ownedOutfits,
      ownedHats: Array.isArray(parsed.ownedHats) && parsed.ownedHats.length > 0 ? (parsed.ownedHats as HatStyle[]) : def.ownedHats,
      ownedTrails: Array.isArray(parsed.ownedTrails) && parsed.ownedTrails.length > 0 ? (parsed.ownedTrails as TrailStyle[]) : def.ownedTrails,
      equippedOutfit: typeof parsed.equippedOutfit === 'string' ? parsed.equippedOutfit : def.equippedOutfit,
      equippedHat: (parsed.equippedHat as HatStyle) || def.equippedHat,
      equippedTrail: (parsed.equippedTrail as TrailStyle) || def.equippedTrail,
      lastDailyClaim: typeof parsed.lastDailyClaim === 'string' ? parsed.lastDailyClaim : '',
      dailyStreak: typeof parsed.dailyStreak === 'number' ? Math.max(0, Math.floor(parsed.dailyStreak)) : 0,
      quests,
    };
  } catch {
    return def;
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  const serialized = JSON.stringify(profile);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // ignore
  }
  try {
    const cgData = getCrazyDataApi();
    cgData?.setItem?.(STORAGE_KEY, serialized);
  } catch {
    // ignore
  }
}

export function getOutfitById(id: string): OutfitOption {
  return OUTFIT_CATALOG.find((o) => o.id === id) ?? OUTFIT_CATALOG[0];
}

export function getTrailById(id: TrailStyle): TrailOption {
  return TRAIL_CATALOG.find((t) => t.id === id) ?? TRAIL_CATALOG[0];
}

const RANK_TITLES = [
  'Rookie',
  'Frost Scout',
  'Snow Striker',
  'Ice Ace',
  'Blizzard Pro',
  'Arctic Hero',
  'Frost Legend',
  'Snow King',
];

export function getLevelInfo(totalXp: number): {
  level: number;
  title: string;
  xpInLevel: number;
  xpForNext: number;
  progressPct: number;
} {
  let xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (true) {
    const needed = 100 + (level - 1) * 50;
    if (xp < needed) {
      return {
        level,
        title: RANK_TITLES[Math.min(RANK_TITLES.length - 1, level - 1)],
        xpInLevel: xp,
        xpForNext: needed,
        progressPct: Math.min(100, Math.round((xp / needed) * 100)),
      };
    }
    xp -= needed;
    level += 1;
  }
}

const DAILY_REWARDS = [50, 80, 120, 160, 200];

export function getDailyBonusInfo(profile: PlayerProfile): {
  canClaim: boolean;
  nextDay: number;
  rewardCoins: number;
} {
  const today = getTodayDateStr();
  if (profile.lastDailyClaim === today) {
    return {
      canClaim: false,
      nextDay: Math.max(1, profile.dailyStreak),
      rewardCoins: 0,
    };
  }
  const yesterday = getYesterdayDateStr();
  const nextDay =
    profile.lastDailyClaim === yesterday
      ? Math.min(7, profile.dailyStreak + 1)
      : 1;
  const rewardCoins =
    DAILY_REWARDS[Math.min(DAILY_REWARDS.length - 1, nextDay - 1)];
  return {canClaim: true, nextDay, rewardCoins};
}

export function getQuestProgress(
  quest: QuestDef,
  quests: DailyQuestState,
): {current: number; completed: boolean; claimed: boolean} {
  const current =
    quest.id === 'ko_3'
      ? quests.kosToday
      : quest.id === 'streak_2'
        ? quests.bestStreakToday
        : quests.matchesToday;
  const completed = current >= quest.target;
  const claimed = quests.claimedIds.includes(quest.id);
  return {current: Math.min(quest.target, current), completed, claimed};
}

export function getNextUnlockGoal(profile: PlayerProfile): {
  name: string;
  price: number;
  remaining: number;
  progressPct: number;
} | null {
  const locked: Array<{name: string; price: number}> = [];
  for (const o of OUTFIT_CATALOG) {
    if (!profile.ownedOutfits.includes(o.id)) locked.push({name: o.name, price: o.price});
  }
  for (const h of HAT_CATALOG) {
    if (!profile.ownedHats.includes(h.id)) locked.push({name: h.name, price: h.price});
  }
  for (const t of TRAIL_CATALOG) {
    if (!profile.ownedTrails.includes(t.id)) locked.push({name: `${t.name} Trail`, price: t.price});
  }
  if (locked.length === 0) return null;
  locked.sort((a, b) => a.price - b.price);
  const next = locked[0];
  const remaining = Math.max(0, next.price - profile.coins);
  const progressPct = Math.min(100, Math.round((profile.coins / Math.max(1, next.price)) * 100));
  return {name: next.name, price: next.price, remaining, progressPct};
}
