/**
 * Snow Bowl Clash v2 — Persistent progression (Snow Coins + Cosmetics Locker).
 * Syncs with CrazyGames Data SDK when available, with localStorage fallback.
 */

export type HatStyle = 'beanie' | 'santa' | 'tophat' | 'visor';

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

export interface PlayerProfile {
  coins: number;
  totalKos: number;
  wins: number;
  ownedOutfits: string[];
  ownedHats: HatStyle[];
  equippedOutfit: string;
  equippedHat: HatStyle;
}

const STORAGE_KEY = 'snowbowl_profile_v2';

export function getDefaultProfile(): PlayerProfile {
  return {
    coins: 50, // Friendly starter coins so players feel immediate progress
    totalKos: 0,
    wins: 0,
    ownedOutfits: ['frost'],
    ownedHats: ['beanie'],
    equippedOutfit: 'frost',
    equippedHat: 'beanie',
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
    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : def.coins,
      totalKos: typeof parsed.totalKos === 'number' ? Math.max(0, Math.floor(parsed.totalKos)) : 0,
      wins: typeof parsed.wins === 'number' ? Math.max(0, Math.floor(parsed.wins)) : 0,
      ownedOutfits: Array.isArray(parsed.ownedOutfits) && parsed.ownedOutfits.length > 0 ? parsed.ownedOutfits : def.ownedOutfits,
      ownedHats: Array.isArray(parsed.ownedHats) && parsed.ownedHats.length > 0 ? (parsed.ownedHats as HatStyle[]) : def.ownedHats,
      equippedOutfit: typeof parsed.equippedOutfit === 'string' ? parsed.equippedOutfit : def.equippedOutfit,
      equippedHat: (parsed.equippedHat as HatStyle) || def.equippedHat,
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
