import {MusicTrack} from './utils/helper';

/** Thematic palette and font tokens for Snow Bowl Clash. */
export const THEME = {
  fontFamily: "'Fredoka', 'Nunito', ui-sans-serif, system-ui, sans-serif",
  skyHex: '#bfe3ff',
  snowLight: '#f8fbff',
  snowShadow: '#dbeafe',
  iceAccent: '#38bdf8',
  goldAccent: '#fbbf24',
  playerColor: '#2563eb',
  playerPants: '#1e3a8a',
  botColors: [
    {id: 'bot-1', name: 'Blaze', color: '#dc2626', pants: '#7f1d1d', skin: '#f5c6a5'},
    {id: 'bot-2', name: 'Frosty', color: '#059669', pants: '#064e3b', skin: '#fce0c8'},
    {id: 'bot-3', name: 'Sunny', color: '#d97706', pants: '#78350f', skin: '#e8b48e'},
  ],
} as const;

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: 'Snow Bowl Clash',
    type: 'string',
    label: 'Game Title',
    group: 'Game',
  },

  // --- Rules ---
  matchDurationSec: {
    value: 300,
    type: 'number',
    label: 'Match Duration (s)',
    group: 'Rules',
    min: 60,
    max: 600,
    step: 30,
  },
  defaultCompetitors: {
    value: 4,
    type: 'number',
    label: 'Default Competitors',
    group: 'Rules',
    min: 2,
    max: 4,
    step: 1,
  },
  maxHealth: {
    value: 100,
    type: 'number',
    label: 'Max Health',
    group: 'Rules',
    min: 50,
    max: 200,
    step: 10,
  },
  snowballDamage: {
    value: 25,
    type: 'number',
    label: 'Snowball Damage',
    group: 'Rules',
    min: 10,
    max: 50,
    step: 5,
  },
  hitPoints: {
    value: 0,
    type: 'number',
    label: 'Points Per Hit',
    group: 'Rules',
    min: 0,
    max: 50,
    step: 5,
  },
  koBonusPoints: {
    value: 25,
    type: 'number',
    label: 'Knockdown Bonus',
    group: 'Rules',
    min: 10,
    max: 100,
    step: 5,
  },

  // --- Gameplay & Physics ---
  playerSpeed: {
    value: 6.2,
    type: 'number',
    label: 'Movement Speed',
    group: 'Physics',
    min: 4,
    max: 15,
    step: 0.5,
  },
  jumpSpeed: {
    value: 9.2,
    type: 'number',
    label: 'Jump Velocity',
    group: 'Physics',
    min: 4,
    max: 14,
    step: 0.5,
  },
  dashSpeed: {
    value: 13.5,
    type: 'number',
    label: 'Dash Speed',
    group: 'Physics',
    min: 10,
    max: 26,
    step: 0.5,
  },
  snowballSpeed: {
    value: 20,
    type: 'number',
    label: 'Snowball Speed',
    group: 'Physics',
    min: 14,
    max: 42,
    step: 1,
  },
  throwCooldown: {
    value: 0.44,
    type: 'number',
    label: 'Throw Cooldown (s)',
    group: 'Physics',
    min: 0.15,
    max: 0.8,
    step: 0.02,
  },
  arenaRadius: {
    value: 23,
    type: 'number',
    label: 'Snow Bowl Radius',
    group: 'Arena',
    min: 16,
    max: 32,
    step: 1,
  },
  gravity: {
    value: -22,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -35,
    max: -9.8,
    step: 0.5,
  },

  // --- Controls ---
  touchDeadZone: {
    value: 0.14,
    type: 'number',
    label: 'Touch Dead Zone',
    group: 'CONTROLS',
    min: 0.05,
    max: 0.3,
    step: 0.01,
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Response Curve',
    group: 'CONTROLS',
    min: 1.0,
    max: 2.4,
    step: 0.1,
  },
  stickRadiusPx: {
    value: 60,
    type: 'number',
    label: 'Joystick Radius (px)',
    group: 'CONTROLS',
    min: 44,
    max: 80,
    step: 2,
  },
  aimAssistDegrees: {
    value: 16,
    type: 'number',
    label: 'Aim Assist Cone (deg)',
    group: 'CONTROLS',
    min: 0,
    max: 35,
    step: 1,
  },

  // --- Camera ---
  fov: {
    value: 56,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 35,
    max: 90,
    step: 2,
  },
  cameraX: {
    value: 0,
    type: 'number',
    label: 'Camera Offset X',
    group: 'Camera',
  },
  cameraY: {
    value: 11.5,
    type: 'number',
    label: 'Camera Height Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 14.5,
    type: 'number',
    label: 'Camera Distance Z',
    group: 'Camera',
  },

  // --- Visuals ---
  backgroundColor: {
    value: '#8ec5f5',
    type: 'color',
    label: 'Sky / Horizon Color',
    group: 'Visuals',
  },
  ambientColor: {
    value: '#7da7d9',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 1.5,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 0.5,
    max: 5,
    step: 0.1,
  },
  sunColor: {
    value: '#fff0d6',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 3.0,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 1,
    max: 10,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#60a5fa',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#475569',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 0.55,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0.2,
    max: 3,
    step: 0.1,
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/frost_festival.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
  defaultMusicVolume: {
    value: 0.18,
    type: 'number',
    label: 'Default Music Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'frost_festival',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/frost_festival.mp3',
    description:
      'Festive sleigh bells and celesta. Use this for winter, snow or holiday games.',
  },
  {
    name: 'stadium_rush',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/stadium_rush.mp3',
    description:
      'High-energy stadium anthem with stomp-claps, guitar and brass, 140 BPM. Use this for sports, competitive or score-attack games.',
  },
];
