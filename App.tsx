// tslint:disable
/* eslint-disable */
import {
  Check,
  Coins,
  Copy,
  Flame,
  Gamepad,
  Globe,
  Info,
  Lock,
  LogOut,
  Pause,
  Play,
  RotateCw,
  ShoppingBag,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {CharacterPreview3D} from './components/CharacterPreview3D';
import {getConfig, THEME} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import {ARENA_CATALOG, type ArenaId} from './SnowBowlEnvironment';
import {
  createTouchState,
  FloatingStick,
  HoldButton,
  TapButton,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import type {CompetitorStanding, MatchHudSnapshot} from './types';
import {formatTime, gameAudio} from './utils';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  addCrazyGamesJoinRoomListener,
  createCrazyGamesInviteLink,
  getCrazyGamesUsername,
  getInviteRoomId,
  hideCrazyGamesInviteButton,
  initCrazyGamesSdk,
  isInstantMultiplayer,
  leaveCrazyGamesRoom,
  notifyCrazyGamesGameplayStart,
  notifyCrazyGamesGameplayStop,
  notifyCrazyGamesHappytime,
  notifyCrazyGamesLoadingStart,
  notifyCrazyGamesLoadingStop,
  showCrazyGamesInviteButton,
  updateCrazyGamesRoom,
} from './utils/crazygames';
import {GameState, MenuOverlay} from './utils/helper';
import {
  MultiplayerClient,
  prewarmMultiplayerServer,
  type RoomSessionInfo,
} from './utils/multiplayerClient';
import {
  DAILY_QUESTS,
  getDailyBonusInfo,
  getLevelInfo,
  getNextUnlockGoal,
  getOutfitById,
  getQuestProgress,
  getTodayDateStr,
  getTrailById,
  HAT_CATALOG,
  type HatStyle,
  loadPlayerProfile,
  OUTFIT_CATALOG,
  type PlayerProfile,
  savePlayerProfile,
  TRAIL_CATALOG,
  type TrailStyle,
} from './utils/progression';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const INITIAL_STANDINGS: CompetitorStanding[] = [
  {
    id: 'player',
    name: 'You',
    isPlayer: true,
    color: THEME.playerColor,
    pantsColor: THEME.playerPants,
    score: 0,
    hits: 0,
    knockdowns: 0,
    hp: 100,
    maxHp: 100,
    isLeader: true,
    rank: 1,
    hasSpeed: false,
  },
];

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = initialLevel;
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
    timer: getConfig('matchDurationSec'),
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [competitorCount, setCompetitorCount] = useState<number>(
    Math.max(2, Math.min(4, Math.round(getConfig('defaultCompetitors')))),
  );
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const [roomSession, setRoomSession] = useState<RoomSessionInfo | null>(null);
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('snowbowl_player_name');
      if (saved && saved.trim()) return saved.trim().slice(0, 16);
    } catch {
      // ignore
    }
    return `Player${Math.floor(100 + Math.random() * 900)}`;
  });
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectStatus, setConnectStatus] = useState<string>('CONNECTING...');
  const [mpError, setMpError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [mpToast, setMpToast] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile>(loadPlayerProfile);
  const [isLockerOpen, setIsLockerOpen] = useState(false);
  const [mobileBoardExpanded, setMobileBoardExpanded] = useState(false);
  const [isSmallViewport, setIsSmallViewport] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth < 640 || window.innerHeight < 520
      : false,
  );
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );
  const [dismissedRotatePrompt, setDismissedRotatePrompt] = useState(false);

  const tryLockLandscape = useCallback(() => {
    try {
      const orient = (window.screen as unknown as {orientation?: {lock?: (o: string) => Promise<void>}})?.orientation;
      if (orient && typeof orient.lock === 'function') {
        orient.lock('landscape').catch(() => {
          // Browsers require fullscreen or portal support for orientation lock
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onResize = () => {
      setIsSmallViewport(window.innerWidth < 640 || window.innerHeight < 520);
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  const isCompactHud = showTouchControls || isSmallViewport;
  const [roundCoinsEarned, setRoundCoinsEarned] = useState(0);
  const [roundXpEarned, setRoundXpEarned] = useState(0);
  const [hitMarker, setHitMarker] = useState<{
    id: number;
    isKo: boolean;
    damage: number;
  } | null>(null);
  const [autoNextSec, setAutoNextSec] = useState<number | null>(null);
  const [showMobileOptions, setShowMobileOptions] = useState(false);
  const matchRewardedRef = useRef(false);
  const [matchTimeMode, setMatchTimeMode] = useState<'3' | '5' | 'custom'>('3');
  const [customMinutes, setCustomMinutes] = useState<number>(4);
  const [playersMode, setPlayersMode] = useState<'4' | '8' | '16' | 'custom'>('16');
  const [customPlayers, setCustomPlayers] = useState<number>(6);
  const [selectedArena, setSelectedArena] = useState<ArenaId>('snow_bowl');

  const selectedPlayersCount =
    playersMode === '4'
      ? 4
      : playersMode === '8'
        ? 8
        : playersMode === '16'
          ? 16
          : Math.max(2, Math.min(16, Math.round(customPlayers || 6)));

  useEffect(() => {
    setCompetitorCount(selectedPlayersCount);
  }, [selectedPlayersCount]);

  const selectedDurationSec =
    matchTimeMode === '3'
      ? 180
      : matchTimeMode === '5'
        ? 300
        : Math.max(3, Math.min(15, Math.round(customMinutes || 3))) * 60;

  const activeOutfit = getOutfitById(profile.equippedOutfit);
  const activeTrail = getTrailById(profile.equippedTrail);
  const levelInfo = getLevelInfo(profile.xp);
  const dailyBonus = getDailyBonusInfo(profile);
  const nextUnlockGoal = getNextUnlockGoal(profile);
  const playerOutfitProp = React.useMemo(
    () => ({
      color: activeOutfit.jacket,
      pantsColor: activeOutfit.pants,
      hat: profile.equippedHat,
    }),
    [activeOutfit.jacket, activeOutfit.pants, profile.equippedHat],
  );

  const handlePlayerHit = useCallback((isKo: boolean, damage: number) => {
    const id = Date.now() + Math.random();
    setHitMarker({id, isKo, damage});
    window.setTimeout(() => {
      setHitMarker((prev) => (prev && prev.id === id ? null : prev));
    }, isKo ? 650 : 380);
  }, []);

  const handleClaimDailyBonus = useCallback(() => {
    const bonus = getDailyBonusInfo(profile);
    if (!bonus.canClaim) return;
    gameAudio.playPowerupChime();
    setProfile((prev) => {
      const next: PlayerProfile = {
        ...prev,
        coins: prev.coins + bonus.rewardCoins,
        xp: prev.xp + 25,
        lastDailyClaim: getTodayDateStr(),
        dailyStreak: bonus.nextDay,
      };
      savePlayerProfile(next);
      return next;
    });
  }, [profile]);

  const handlePlayerKo = useCallback((streak: number) => {
    const bonus = 15 + (streak >= 2 ? 10 : 0);
    const xpGain = 20 + (streak >= 2 ? 10 : 0);
    let questBonusCoins = 0;
    let questBonusXp = 0;
    let completedQuestTitle: string | null = null;
    setProfile((prev) => {
      const today = getTodayDateStr();
      const q =
        prev.quests.date === today
          ? {...prev.quests, claimedIds: [...prev.quests.claimedIds]}
          : {date: today, kosToday: 0, matchesToday: 0, bestStreakToday: 0, claimedIds: []};
      q.kosToday += 1;
      q.bestStreakToday = Math.max(q.bestStreakToday, streak);
      for (const quest of DAILY_QUESTS) {
        const prog = getQuestProgress(quest, q);
        if (prog.completed && !prog.claimed) {
          q.claimedIds.push(quest.id);
          questBonusCoins += quest.rewardCoins;
          questBonusXp += quest.rewardXp;
          completedQuestTitle = `${quest.title} (+${quest.rewardCoins} coins!)`;
        }
      }
      const next: PlayerProfile = {
        ...prev,
        coins: prev.coins + bonus + questBonusCoins,
        xp: prev.xp + xpGain + questBonusXp,
        totalKos: prev.totalKos + 1,
        quests: q,
      };
      savePlayerProfile(next);
      return next;
    });
    setRoundCoinsEarned((c) => c + bonus + questBonusCoins);
    setRoundXpEarned((x) => x + xpGain + questBonusXp);
    if (completedQuestTitle) {
      setMpToast(`QUEST DONE: ${completedQuestTitle}`);
      window.setTimeout(() => setMpToast(null), 3200);
    }
  }, []);

  const handleBuyOrEquipTrail = useCallback((trailId: TrailStyle, price: number) => {
    gameAudio.playCrispClick();
    setProfile((prev) => {
      const owned = prev.ownedTrails.includes(trailId);
      if (owned) {
        const next = {...prev, equippedTrail: trailId};
        savePlayerProfile(next);
        return next;
      }
      if (prev.coins < price) {
        gameAudio.playErrorBuzz();
        return prev;
      }
      gameAudio.playPowerupChime();
      const next: PlayerProfile = {
        ...prev,
        coins: prev.coins - price,
        ownedTrails: [...prev.ownedTrails, trailId],
        equippedTrail: trailId,
      };
      savePlayerProfile(next);
      return next;
    });
  }, []);

  const handleBuyOrEquipOutfit = useCallback((outfitId: string, price: number) => {
    gameAudio.playCrispClick();
    setProfile((prev) => {
      const owned = prev.ownedOutfits.includes(outfitId);
      if (owned) {
        const next = {...prev, equippedOutfit: outfitId};
        savePlayerProfile(next);
        return next;
      }
      if (prev.coins < price) {
        gameAudio.playErrorBuzz();
        return prev;
      }
      gameAudio.playPowerupChime();
      const next: PlayerProfile = {
        ...prev,
        coins: prev.coins - price,
        ownedOutfits: [...prev.ownedOutfits, outfitId],
        equippedOutfit: outfitId,
      };
      savePlayerProfile(next);
      return next;
    });
  }, []);

  const handleBuyOrEquipHat = useCallback((hatId: HatStyle, price: number) => {
    gameAudio.playCrispClick();
    setProfile((prev) => {
      const owned = prev.ownedHats.includes(hatId);
      if (owned) {
        const next = {...prev, equippedHat: hatId};
        savePlayerProfile(next);
        return next;
      }
      if (prev.coins < price) {
        gameAudio.playErrorBuzz();
        return prev;
      }
      gameAudio.playPowerupChime();
      const next: PlayerProfile = {
        ...prev,
        coins: prev.coins - price,
        ownedHats: [...prev.ownedHats, hatId],
        equippedHat: hatId,
      };
      savePlayerProfile(next);
      return next;
    });
  }, []);
  const [howToPlaySource, setHowToPlaySource] = useState<'START' | 'GAME_MENU'>(
    'START',
  );
  const [isSfxMuted, setIsSfxMuted] = useState(false);
  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const [showDesktopHint, setShowDesktopHint] = useState(true);

  const [hud, setHud] = useState<MatchHudSnapshot>({
    timeLeft: getConfig('matchDurationSec'),
    standings: INITIAL_STANDINGS,
    playerHp: getConfig('maxHealth'),
    playerMaxHp: getConfig('maxHealth'),
    playerSpeedLeft: 0,
    dashReadyRatio: 1,
    leaderId: 'player',
    bannerText: null,
  });

  // Reset touch inputs cleanly on status/menu/pad visibility changes
  useTouchReset(
    touchRef,
    gameState.status,
    showTouchControls,
    isGameMenuOpen || isHowToPlayOpen,
  );

  // Load distinctive winter sports fonts
  useEffect(() => {
    const id = 'snow-bowl-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&display=swap';
      document.head.appendChild(link);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  // Auto-hide desktop hint after 6 seconds of play
  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;
    setShowDesktopHint(true);
    const timer = window.setTimeout(() => setShowDesktopHint(false), 6000);
    return () => window.clearTimeout(timer);
  }, [gameState.status, gameKey]);

  // Win / lose stingers tied strictly to gameState.status
  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      gameAudio.playVictoryFanfare();
    } else if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    }
  }, [gameState.status]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as unknown as Record<string, unknown>).canHandleBackKey =
      canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status]);

  // Escape key handler: toggles Game Menu or closes How to Play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.code !== 'Escape') return;
      if (isHowToPlayOpen) {
        e.preventDefault();
        setIsHowToPlayOpen(false);
        return;
      }
      if (gameStateRef.current.status === 'PLAYING') {
        e.preventDefault();
        setIsGameMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHowToPlayOpen]);

  // --- Game Init / Run Control ---
  const startRun = useCallback(
    (level: number, score: number) => {
      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setHud({
        timeLeft: selectedDurationSec,
        standings: INITIAL_STANDINGS,
        playerHp: getConfig('maxHealth'),
        playerMaxHp: getConfig('maxHealth'),
        playerSpeedLeft: 0,
        dashReadyRatio: 1,
        leaderId: 'player',
        bannerText: '3',
      });
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
        timer: selectedDurationSec,
      }));
      setGameKey((prev) => prev + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk, selectedDurationSec],
  );

  const initGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  const resetGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    if (mpClientRef.current && roomSession) {
      mpClientRef.current.sendNextRound();
      return;
    }
    startRun(1, 0);
  }, [startRun, roomSession]);

  const leaveOnlineRoom = useCallback(() => {
    if (mpClientRef.current) {
      mpClientRef.current.leaveRoom();
      mpClientRef.current = null;
    }
    setRoomSession(null);
    leaveCrazyGamesRoom();
    setIsGameMenuOpen(false);
    setGameState((prev) => ({...prev, status: 'START'}));
  }, []);

  const joinOnlineMatch = useCallback(
    async (
      mode: 'quick_join' | 'create_room' | 'join_room',
      overrideRoomId?: string,
      overrideName?: string,
    ) => {
      if (isConnecting) return;
      const finalName = (overrideName ?? playerName).trim().slice(0, 16) || 'Player';
      try {
        localStorage.setItem('snowbowl_player_name', finalName);
      } catch {
        // ignore
      }
      setIsConnecting(true);
      setConnectStatus('CONNECTING...');
      setMpError(null);
      setRoundCoinsEarned(0);
      setRoundXpEarned(0);
      setAutoNextSec(null);
      matchRewardedRef.current = false;

      try {
        if (mpClientRef.current) {
          mpClientRef.current.leaveRoom();
          mpClientRef.current = null;
        }
        const client = new MultiplayerClient();
        client.onStatus = (txt) => setConnectStatus(txt.toUpperCase());
        client.onRoomUpdate = (info, banner) => {
          setRoomSession(info);
          if (banner) {
            setMpToast(banner);
            window.setTimeout(() => setMpToast(null), 2600);
          }
        };
        client.onDisconnect = (reason) => {
          setRoomSession(null);
          mpClientRef.current = null;
          leaveCrazyGamesRoom();
          setMpError(reason);
          setGameState((prev) =>
            prev.status === 'PLAYING' ? {...prev, status: 'START'} : prev,
          );
        };

        const connectPromise = client.connectAndJoin({
          mode,
          name: finalName,
          roomId: overrideRoomId ?? roomCodeInput.trim().toUpperCase(),
          isPrivate: mode === 'create_room',
          durationSec: selectedDurationSec,
          arenaId: selectedArena,
          maxPlayers: selectedPlayersCount,
          outfit: playerOutfitProp,
        });

        // For Quick Play, never let a cold-starting server stall conversion:
        // if no reply in 2.5s, drop straight into an instant live match while server warms up!
        let info: RoomSessionInfo | null = null;
        if (mode === 'quick_join') {
          let fallbackTimer: number | null = null;
          const result = await Promise.race([
            connectPromise.then((res) => ({kind: 'ok' as const, res})),
            new Promise<{kind: 'timeout'}>((resolve) => {
              fallbackTimer = window.setTimeout(() => resolve({kind: 'timeout'}), 2500);
            }),
          ]);
          if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
          if (result.kind === 'timeout') {
            client.disconnect();
            prewarmMultiplayerServer();
            setCompetitorCount(Math.min(3, selectedPlayersCount));
            setMpToast('INSTANT MATCH! Server warming up for next round');
            window.setTimeout(() => setMpToast(null), 3000);
            initGame();
            return;
          }
          info = result.res;
        } else {
          info = await connectPromise;
        }

        mpClientRef.current = client;
        setRoomSession(info);
        if (
          info.arenaId &&
          ARENA_CATALOG.some((a) => a.id === info.arenaId)
        ) {
          setSelectedArena(info.arenaId as ArenaId);
        }
        setCompetitorCount(info.maxPlayers || selectedPlayersCount);
        setIsGameMenuOpen(false);
        setIsHowToPlayOpen(false);
        setShowDesktopHint(true);
        setGameKey((k) => k + 1);
        setGameState((prev) => ({
          ...prev,
          status: 'PLAYING',
          score: 0,
          timer: getConfig('matchDurationSec'),
        }));
      } catch (err) {
        if (mode === 'quick_join') {
          // Seamless fallback into instant playable match with 2 CPU bots
          prewarmMultiplayerServer();
          setCompetitorCount(Math.min(3, selectedPlayersCount));
          setMpToast('INSTANT MATCH! Playing with 2 arena bots');
          window.setTimeout(() => setMpToast(null), 2800);
          initGame();
        } else {
          const message =
            err instanceof Error ? err.message : 'Failed to join online room.';
          setMpError(message);
        }
      } finally {
        setIsConnecting(false);
      }
    },
    [
      isConnecting,
      playerName,
      roomCodeInput,
      selectedDurationSec,
      selectedArena,
      selectedPlayersCount,
      playerOutfitProp,
      initGame,
    ],
  );

  const handleCopyInviteLink = useCallback(async () => {
    if (!roomSession) return;
    gameAudio.playCrispClick();
    const link = await createCrazyGamesInviteLink(roomSession.roomId);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt('Copy this invite link to share with friends:', link);
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2200);
  }, [roomSession]);

  // --- CRAZYGAMES SDK v3 INIT, INSTANT MULTIPLAYER & INVITE AUTO-JOIN ---
  const cgBootedRef = useRef(false);
  useEffect(() => {
    if (cgBootedRef.current) return;
    cgBootedRef.current = true;

    let cancelled = false;
    let removeJoinListener: (() => void) | null = null;
    // Wake up Render multiplayer server in the background immediately on load
    prewarmMultiplayerServer();
    (async () => {
      await initCrazyGamesSdk();
      if (cancelled) return;

      // Refresh profile from CrazyGames Data SDK once initialized
      setProfile(loadPlayerProfile());

      notifyCrazyGamesLoadingStart();
      const cgName = await getCrazyGamesUsername();
      if (cancelled) return;
      const effectiveName = cgName || playerName;
      if (cgName) {
        setPlayerName(cgName);
      }

      // Register CrazyGames live Join Room listener (friends joining mid-session)
      removeJoinListener = addCrazyGamesJoinRoomListener((roomId) => {
        void joinOnlineMatch('join_room', roomId, effectiveName);
      });

      notifyCrazyGamesLoadingStop();

      const inviteRoomId = getInviteRoomId();
      if (inviteRoomId) {
        // CrazyGames Invite Link / ?roomId=... -> skip onboarding & join directly
        void joinOnlineMatch('join_room', inviteRoomId, effectiveName);
      } else if (isInstantMultiplayer()) {
        // CrazyGames Instant Multiplayer -> create private room & enter match immediately
        void joinOnlineMatch('create_room', undefined, effectiveName);
      }
    })();

    return () => {
      cancelled = true;
      removeJoinListener?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- CRAZYGAMES ROOM SYNC (updateRoom + native invite button) ---
  useEffect(() => {
    if (!roomSession) {
      hideCrazyGamesInviteButton();
      return;
    }
    const isJoinable = roomSession.humanCount < roomSession.maxPlayers;
    updateCrazyGamesRoom({
      roomId: roomSession.roomId,
      isJoinable,
      inviteParams: {roomId: roomSession.roomId},
    });
    if (isJoinable) {
      showCrazyGamesInviteButton(roomSession.roomId);
    } else {
      hideCrazyGamesInviteButton();
    }
  }, [roomSession]);

  // --- CRAZYGAMES GAMEPLAY LIFECYCLE ---
  useEffect(() => {
    const isActivelyPlaying =
      gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen;
    if (isActivelyPlaying) {
      notifyCrazyGamesGameplayStart();
    } else {
      notifyCrazyGamesGameplayStop();
    }
    if (gameState.status === 'VICTORY') {
      notifyCrazyGamesHappytime();
    }
    if (
      (gameState.status === 'VICTORY' || gameState.status === 'GAME_OVER') &&
      !matchRewardedRef.current
    ) {
      matchRewardedRef.current = true;
      const finishCoins = gameState.status === 'VICTORY' ? 50 : 20;
      const finishXp = gameState.status === 'VICTORY' ? 80 : 40;
      let questCoins = 0;
      let questXp = 0;
      setProfile((prev) => {
        const today = getTodayDateStr();
        const q =
          prev.quests.date === today
            ? {...prev.quests, claimedIds: [...prev.quests.claimedIds]}
            : {date: today, kosToday: 0, matchesToday: 0, bestStreakToday: 0, claimedIds: []};
        q.matchesToday += 1;
        for (const quest of DAILY_QUESTS) {
          const prog = getQuestProgress(quest, q);
          if (prog.completed && !prog.claimed) {
            q.claimedIds.push(quest.id);
            questCoins += quest.rewardCoins;
            questXp += quest.rewardXp;
          }
        }
        const next: PlayerProfile = {
          ...prev,
          coins: prev.coins + finishCoins + questCoins,
          xp: prev.xp + finishXp + questXp,
          wins: prev.wins + (gameState.status === 'VICTORY' ? 1 : 0),
          matchesPlayed: prev.matchesPlayed + 1,
          quests: q,
        };
        savePlayerProfile(next);
        return next;
      });
      setRoundCoinsEarned((c) => c + finishCoins + questCoins);
      setRoundXpEarned((x) => x + finishXp + questXp);
      setAutoNextSec(5);
    } else if (gameState.status === 'PLAYING') {
      matchRewardedRef.current = false;
      setAutoNextSec(null);
    } else if (gameState.status === 'START') {
      setAutoNextSec(null);
    }
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen]);

  // 5-second Auto-Next-Round Countdown on Victory / Game Over to boost multi-round playtime
  useEffect(() => {
    if (
      autoNextSec === null ||
      (gameState.status !== 'VICTORY' && gameState.status !== 'GAME_OVER')
    ) {
      return;
    }
    if (autoNextSec <= 0) {
      setAutoNextSec(null);
      if (roomSession || gameState.status === 'VICTORY') {
        resetGame();
      } else {
        initGame();
      }
      return;
    }
    const t = window.setTimeout(() => {
      setAutoNextSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [autoNextSec, gameState.status, roomSession, resetGame, initGame]);

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      if (mpClientRef.current) {
        mpClientRef.current.leaveRoom();
        mpClientRef.current = null;
      }
      leaveCrazyGamesRoom();
    };
  }, []);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in the URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  const isMusicPlaying =
    ['PLAYING', 'PAUSED', 'LEVEL_COMPLETE'].includes(gameState.status) &&
    !isGameMenuOpen;

  const playerStanding =
    hud.standings.find((s) => s.isPlayer) ?? hud.standings[0];
  const isTimerUrgent = hud.timeLeft <= 30;

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-slate-950 text-white select-none"
      style={{fontFamily: THEME.fontFamily}}>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* Compact Top HUD Header (Ultra-Slim on Portrait & Landscape Mobile) */}
      {gameState.status === 'PLAYING' && (
        <header
          className={`relative w-full max-w-full overflow-x-hidden flex items-center justify-between bg-slate-950/80 border-b border-sky-400/20 z-20 shrink-0 ${
            isCompactHud
              ? 'gap-1.5 px-2 py-1 min-h-[34px]'
              : 'gap-2 px-3 py-1.5 min-h-[48px]'
          }`}>
          {/* Left HUD: Online Room ID & Active Power-Ups */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0 flex-1 pr-20 sm:pr-32">
            {/* Online Room ID Badge & Invite Link Button (Always First & Clearly Labeled) */}
            {roomSession && (
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <div
                  title="Share this Room ID with friends"
                  className={`flex items-center gap-1 rounded-lg bg-emerald-950/90 border border-emerald-400/60 text-emerald-100 font-extrabold whitespace-nowrap ${
                    isCompactHud
                      ? 'px-1.5 py-0.5 text-[10px]'
                      : 'px-2 py-0.5 text-xs'
                  }`}>
                  <Globe size={isCompactHud ? 10 : 12} className="text-emerald-300 shrink-0" />
                  <span className="text-emerald-300/90">ROOM</span>
                  <span className="tracking-wider select-all text-white">
                    {roomSession.roomId}
                  </span>
                  <span className="text-emerald-300/80 tabular-nums">
                    ({roomSession.humanCount}/{roomSession.maxPlayers})
                  </span>
                </div>
                {roomSession.humanCount < roomSession.maxPlayers && (
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className={`flex items-center gap-1 rounded-lg bg-sky-600/90 hover:bg-sky-500 border border-sky-300/60 text-white font-bold whitespace-nowrap transition-colors ${
                      isCompactHud
                        ? 'px-1.5 py-0.5 text-[10px]'
                        : 'px-2 py-0.5 text-[11px]'
                    }`}>
                    {copiedInvite ? (
                      <Check size={isCompactHud ? 10 : 12} />
                    ) : (
                      <Copy size={isCompactHud ? 10 : 12} />
                    )}
                    <span>{copiedInvite ? 'Copied!' : 'Invite'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Active Power-Up & Storm Pills */}
            {(hud.playerTripleLeft ?? 0) > 0 && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-950/90 border border-cyan-400/70 text-cyan-200 text-[11px] font-black whitespace-nowrap">
                <Sparkles size={11} />
                <span>TRIPLE {Math.ceil(hud.playerTripleLeft ?? 0)}s</span>
              </div>
            )}
            {(hud.playerMegaLeft ?? 0) > 0 && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-950/90 border border-purple-400/70 text-purple-200 text-[11px] font-black whitespace-nowrap">
                <Zap size={11} />
                <span>MEGA {Math.ceil(hud.playerMegaLeft ?? 0)}s</span>
              </div>
            )}
            {(hud.playerStreak ?? 0) >= 2 && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-950/90 border border-amber-400/70 text-amber-200 text-[11px] font-black whitespace-nowrap">
                <Flame size={11} />
                <span>{hud.playerStreak}x</span>
              </div>
            )}
            {hud.stormActive && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-950/90 border border-sky-400 text-sky-200 text-[11px] font-black whitespace-nowrap animate-pulse">
                <span>❄️ STORM</span>
              </div>
            )}
          </div>

          {/* Prominent Top-Center Countdown Timer */}
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 flex items-center justify-center">
            <div
              className={`flex items-center gap-1.5 font-black tracking-wider whitespace-nowrap shadow-lg ${
                isCompactHud
                  ? 'px-2.5 py-0.5 rounded-lg border text-sm'
                  : 'px-4 py-1 rounded-xl border-2 text-xl'
              } ${
                isTimerUrgent
                  ? 'bg-red-950/95 border-red-400 text-red-100 animate-pulse'
                  : 'bg-slate-900/95 border-sky-400/50 text-sky-100'
              }`}>
              <span className="tabular-nums">{formatTime(hud.timeLeft)}</span>
            </div>
          </div>

          {/* Exclusively Reserved Top-Right Menu Trigger */}
          <button
            type="button"
            aria-label="Open Game Menu"
            data-testid="menu-button"
            onClick={() => {
              gameAudio.playCrispClick();
              setIsGameMenuOpen(true);
            }}
            className={`shrink-0 rounded-lg bg-slate-800/90 hover:bg-slate-700 active:bg-slate-600 border border-sky-300/40 text-sky-100 font-bold flex items-center transition-colors ${
              isCompactHud
                ? 'min-h-[28px] px-2 py-0.5 text-[11px] gap-1'
                : 'min-h-[38px] px-3 py-1 text-xs gap-1.5'
            }`}>
            <Pause size={isCompactHud ? 12 : 14} />
            {!isCompactHud && <span>Menu</span>}
          </button>
        </header>
      )}

      {/* Main 3D Snow Bowl Viewport */}
      <div className="flex-1 w-full min-h-0 relative overflow-hidden bg-sky-200">
        <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          exitChat={exitChat}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          competitorCount={competitorCount}
          isGameMenuOpen={isGameMenuOpen}
          isHowToPlayOpen={isHowToPlayOpen}
          assistOn={assistOn}
          onHudUpdate={setHud}
          multiplayerClient={mpClientRef.current}
          localSlotIndex={roomSession?.slotIndex ?? 0}
          playerDisplayName={playerName}
          playerOutfit={playerOutfitProp}
          matchDurationSec={selectedDurationSec}
          arenaId={selectedArena}
          playerTrailColor={activeTrail.color}
          onPlayerKo={handlePlayerKo}
          onPlayerHit={handlePlayerHit}
        />

        {/* Crisp Juicy Hitmarker & Damage Popup */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          hitMarker && (
            <div
              key={hitMarker.id}
              className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center">
              <div
                className={`px-3 py-1 rounded-full font-black tracking-wide shadow-lg border animate-bounce ${
                  hitMarker.isKo
                    ? 'bg-amber-400/95 border-white text-slate-950 text-base sm:text-xl'
                    : 'bg-sky-500/85 border-sky-200 text-white text-xs sm:text-sm'
                }`}>
                {hitMarker.isKo ? '❄️ KO! +25' : `-${hitMarker.damage}`}
              </div>
            </div>
          )}

        {/* Top-Left Vertical Leaderboard + HP + Snowball Box (Ultra-Minimal on Portrait & Landscape Mobile) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div
              className={`absolute z-20 pointer-events-none flex flex-col ${
                isCompactHud
                  ? 'top-1.5 left-1.5 w-28 gap-1'
                  : 'top-3 left-3 w-48 gap-2'
              }`}>
              {/* Leaderboard Card (Tap to expand/collapse on mobile; always open on desktop) */}
              <div
                className={`w-full border shadow-lg ${
                  isCompactHud
                    ? 'rounded-lg bg-slate-950/45 backdrop-blur-[2px] border-sky-400/25 p-1'
                    : 'rounded-xl bg-slate-950/80 backdrop-blur-sm border-sky-400/35 p-2'
                }`}>
                <button
                  type="button"
                  onClick={() => {
                    if (isCompactHud) setMobileBoardExpanded((v) => !v);
                  }}
                  className={`w-full flex items-center justify-between gap-1 font-extrabold uppercase tracking-wider text-sky-200 ${
                    isCompactHud
                      ? 'pointer-events-auto px-0.5 text-[9px]'
                      : 'pointer-events-none px-1 pb-1.5 mb-1 border-b border-sky-400/20 text-[10px]'
                  }`}>
                  <span className="flex items-center gap-1 min-w-0">
                    <Trophy
                      size={isCompactHud ? 10 : 12}
                      className="text-amber-300 shrink-0"
                    />
                    {isCompactHud ? (
                      <span className="truncate text-white">
                        #{playerStanding?.rank ?? 1}{' '}
                        {playerStanding?.score ?? 0}pts
                      </span>
                    ) : (
                      <span>Leaderboard</span>
                    )}
                  </span>
                  {isCompactHud && (
                    <span className="text-[8px] text-sky-300 shrink-0">
                      {mobileBoardExpanded ? '▲' : '▼'}
                    </span>
                  )}
                </button>
                {(!isCompactHud || mobileBoardExpanded) && (
                  <div
                    className={`flex flex-col ${
                      isCompactHud ? 'mt-1 gap-0.5' : 'gap-1'
                    }`}>
                    {(() => {
                      const topEntries = hud.standings.slice(0, 5);
                      const localOutsideTop =
                        hud.standings.length > 5
                          ? hud.standings.find((e) => e.isPlayer && e.rank > 5)
                          : undefined;
                      const rows = localOutsideTop
                        ? [...topEntries, localOutsideTop]
                        : topEntries;
                      return rows.map((entry) => (
                        <div
                          key={entry.id}
                          className={`flex items-center justify-between border font-bold ${
                            isCompactHud
                              ? 'gap-1 px-1 py-0.5 rounded-md text-[9px]'
                              : 'gap-2 px-2 py-1 rounded-lg text-xs'
                          } ${
                            entry.isLeader
                              ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                              : entry.isPlayer
                                ? 'bg-blue-600/30 border-blue-400/60 text-white'
                                : 'bg-slate-900/65 border-slate-700/70 text-slate-300'
                          }`}>
                          <div className="flex items-center gap-1 min-w-0">
                            <span
                              className={`opacity-85 shrink-0 ${
                                isCompactHud ? 'w-4 text-[8px]' : 'w-6 text-[11px]'
                              }`}>
                              #{entry.rank}
                            </span>
                            <span
                              className={`rounded-full shrink-0 ${
                                isCompactHud ? 'w-1.5 h-1.5' : 'w-2 h-2'
                              }`}
                              style={{backgroundColor: entry.color}}
                            />
                            <span className="truncate">{entry.name}</span>
                          </div>
                          <span className="tabular-nums text-white shrink-0">
                            {entry.score}
                          </span>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>

              {/* Player HP + Snowball Ammo & Reload Box */}
              <div
                className={`w-full border shadow-lg transition-colors flex flex-col ${
                  isCompactHud
                    ? 'rounded-lg backdrop-blur-[2px] p-1 gap-1'
                    : 'rounded-xl backdrop-blur-sm p-2 gap-2'
                } ${
                  (hud.playerAmmo ?? 5) === 0
                    ? isCompactHud
                      ? 'bg-amber-950/65 border-amber-400/60 text-amber-200'
                      : 'bg-amber-950/85 border-amber-400/70 text-amber-200'
                    : isCompactHud
                      ? 'bg-slate-950/45 border-sky-400/25 text-sky-100'
                      : 'bg-slate-950/80 border-sky-400/35 text-sky-100'
                }`}>
                {/* HP Bar */}
                <div>
                  <div
                    className={`flex items-center justify-between font-extrabold uppercase tracking-wider ${
                      isCompactHud ? 'text-[8px] mb-0.5' : 'text-[10px] mb-1'
                    }`}>
                    <span className="text-sky-200">❤️ HP</span>
                    <span className="tabular-nums text-white">
                      {hud.playerHp}
                      {!isCompactHud && `/${hud.playerMaxHp}`}
                    </span>
                  </div>
                  <div
                    className={`w-full rounded-full bg-slate-900/80 overflow-hidden border border-slate-700/60 ${
                      isCompactHud ? 'h-1.5' : 'h-2.5'
                    }`}>
                    <div
                      className={`h-full transition-all duration-100 ${
                        hud.playerHp <= hud.playerMaxHp * 0.3
                          ? 'bg-red-500'
                          : hud.playerHp <= hud.playerMaxHp * 0.6
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Snowball Ammo & Reload */}
                <div
                  className={`border-t border-sky-400/15 ${
                    isCompactHud ? 'pt-0.5' : 'pt-1.5'
                  }`}>
                  <div
                    className={`flex items-center justify-between font-extrabold uppercase tracking-wider ${
                      isCompactHud ? 'text-[8px] mb-0.5' : 'text-[10px] mb-1.5'
                    }`}>
                    <span className="text-sky-200">
                      {isCompactHud ? '❄️' : '❄️ Snowballs'}
                    </span>
                    <span className="tabular-nums text-white">
                      {hud.playerAmmo ?? 5}/{hud.playerMaxAmmo ?? 5}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between ${
                      isCompactHud ? 'gap-1' : 'gap-1.5'
                    }`}>
                    {Array.from({length: hud.playerMaxAmmo ?? 5}).map((_, i) => {
                      const ammo = hud.playerAmmo ?? 5;
                      const filled = i < ammo;
                      const recharging = i === ammo;
                      return (
                        <div
                          key={i}
                          className={`flex-1 rounded-full border transition-all ${
                            isCompactHud ? 'h-1.5' : 'h-2.5'
                          } ${
                            filled
                              ? 'bg-white border-sky-200 shadow-[0_0_5px_rgba(125,211,252,0.85)]'
                              : recharging
                                ? 'bg-sky-400/30 border-sky-400/80 animate-pulse'
                                : 'bg-slate-900/75 border-slate-700'
                          }`}
                        />
                      );
                    })}
                  </div>
                  {(hud.playerAmmo ?? 5) < (hud.playerMaxAmmo ?? 5) && (
                    <div
                      className={`w-full rounded-full bg-slate-900/80 overflow-hidden ${
                        isCompactHud ? 'h-1 mt-1' : 'h-1.5 mt-1.5'
                      }`}>
                      <div
                        className="h-full bg-sky-300 transition-all duration-100"
                        style={{
                          width: `${Math.round((hud.playerAmmoProgress ?? 0) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        {/* Top-Right Live Kill & Event Feed (Compact 2-item on Portrait & Landscape Mobile) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          (hud.killFeed?.length ?? 0) > 0 && (
            <div
              className={`absolute z-20 pointer-events-none flex flex-col items-end ${
                isCompactHud
                  ? 'top-1.5 right-1.5 gap-0.5 max-w-[155px]'
                  : 'top-3 right-3 gap-1 max-w-[260px]'
              }`}>
              {(isCompactHud ? hud.killFeed?.slice(0, 2) : hud.killFeed)?.map(
                (item) => (
                  <div
                    key={item.id}
                    className={`border font-bold shadow-md truncate max-w-full ${
                      isCompactHud
                        ? 'px-1.5 py-0.5 rounded-md text-[9px] backdrop-blur-[2px]'
                        : 'px-2.5 py-1 rounded-lg text-[11px] backdrop-blur-sm'
                    } ${
                      item.tone === 'streak'
                        ? isCompactHud
                          ? 'bg-amber-950/65 border-amber-400/60 text-amber-200'
                          : 'bg-amber-950/85 border-amber-400/70 text-amber-200'
                        : isCompactHud
                          ? 'bg-slate-950/55 border-slate-700/60 text-slate-100'
                          : 'bg-slate-950/80 border-slate-700/80 text-slate-100'
                    }`}>
                    {item.text}
                  </div>
                ),
              )}
            </div>
          )}

        {/* Frost Storm Screen Vignette & Damage Warning (when outside safe circle) */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div
              className={`absolute inset-0 pointer-events-none z-15 transition-opacity duration-300 ${
                hud.inFrostStorm ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                background:
                  'radial-gradient(circle at 50% 50%, rgba(56,189,248,0) 46%, rgba(14,165,233,0.38) 78%, rgba(224,242,254,0.78) 100%)',
                boxShadow:
                  'inset 0 0 70px 18px rgba(186,230,253,0.75), inset 0 0 24px 6px rgba(255,255,255,0.65)',
              }}>
              {hud.inFrostStorm && (
                <div className="absolute inset-x-0 top-16 flex justify-center px-4">
                  <div className="px-4 py-1.5 rounded-full bg-sky-950/90 border-2 border-cyan-300 text-cyan-100 font-black text-xs sm:text-sm tracking-wide shadow-[0_0_20px_rgba(56,189,248,0.7)] animate-pulse">
                    🥶 TAKING FROST DAMAGE! GET INSIDE THE CIRCLE!
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Centered Non-Blocking Launch Countdown & Event Banner */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          (hud.bannerText || mpToast) && (
            <div className="absolute inset-x-0 top-6 flex justify-center pointer-events-none z-20 px-4">
              <div className="px-4 py-1.5 rounded-full bg-slate-950/75 border border-amber-300/60 text-amber-200 font-black text-sm sm:text-base tracking-wide shadow-lg">
                {hud.bannerText || mpToast}
              </div>
            </div>
          )}

        {/* Auto-Hiding Desktop Control Hint (never shown during touch mode) */}
        {gameState.status === 'PLAYING' &&
          !showTouchControls &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          showDesktopHint && (
            <div className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none z-10 px-4">
              <div className="px-3 py-1 rounded-full bg-slate-950/70 border border-white/15 text-slate-200 text-xs">
                WASD / Arrows: Move · Click / F: Throw · Space: Jump · Shift: Dash
              </div>
            </div>
          )}

        {/* Two-Thumb Touch Controls (Outside <Game />, gated on useTouchMode) */}
        {showTouchControls &&
          gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div className="absolute inset-0 z-30 pointer-events-none">
              <FloatingStick
                touch={touchRef}
                radius={getConfig('stickRadiusPx')}
                axis="xy"
                className="left-8 w-[calc(50%-40px)] max-w-[200px] h-[45%] max-h-[200px] min-h-[120px]"
                style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}
              />
              <div
                className="absolute right-8 flex flex-wrap justify-end items-end gap-3 max-w-[calc(50%-40px)]"
                style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}>
                <TapButton
                  touch={touchRef}
                  name="dash"
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-cyan-200 bg-cyan-600/75 text-white text-xs font-bold shrink-0 shadow-lg flex items-center justify-center">
                  DASH
                </TapButton>
                <TapButton
                  touch={touchRef}
                  name="jump"
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-emerald-200 bg-emerald-600/75 text-white text-xs font-bold shrink-0 shadow-lg flex items-center justify-center">
                  JUMP
                </TapButton>
                <HoldButton
                  touch={touchRef}
                  name="throw"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-amber-200 bg-blue-600/80 text-white text-xs font-black shrink-0 shadow-lg flex items-center justify-center">
                  THROW
                </HoldButton>
              </div>
            </div>
          )}
      </div>

      {/* START OVERLAY (Main Card + Live 3D Locker Side-by-Side; Ultra-Compact on Mobile) */}
      {gameState.status === 'START' && !autoStartPending && (
        <div
          className={`fixed inset-0 z-40 flex items-center justify-center bg-slate-950/30 backdrop-blur-[2px] overflow-y-auto ${
            isCompactHud ? 'p-1.5' : 'p-3'
          }`}>
          <div
            className={`w-full max-h-[calc(100dvh-16px)] overflow-y-auto flex items-stretch justify-center ${
              isCompactHud
                ? isPortrait
                  ? 'max-w-sm flex-col gap-2'
                  : 'max-w-lg flex-col gap-2'
                : 'max-w-4xl flex-row gap-4'
            }`}>
            {/* Left Panel: Main Match Setup */}
            <div
              className={`w-full flex flex-col items-center bg-slate-900/90 backdrop-blur-md border-2 border-sky-400/50 shadow-2xl ${
                isCompactHud
                  ? 'rounded-xl p-2.5 gap-1.5'
                  : 'md:w-[55%] rounded-2xl p-6 gap-3.5'
              }`}>
              <div className="w-full flex items-center justify-between gap-2">
                {/* XP Level & Rank Badge */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`rounded-full bg-sky-500/25 border border-sky-300/60 text-sky-200 font-black whitespace-nowrap ${
                      isCompactHud ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
                    }`}>
                    Lv.{levelInfo.level} {levelInfo.title}
                  </span>
                  {!isCompactHud && (
                    <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                      <div
                        className="h-full bg-sky-400"
                        style={{width: `${levelInfo.progressPct}%`}}
                      />
                    </div>
                  )}
                </div>
                <div
                  className={`flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 font-black shrink-0 ${
                    isCompactHud
                      ? 'px-2 py-0.5 text-[10px]'
                      : 'px-2.5 py-0.5 text-xs'
                  }`}>
                  <Coins size={isCompactHud ? 11 : 13} className="text-amber-300" />
                  <span className="tabular-nums">{profile.coins}</span>
                </div>
              </div>

              <h1
                className={`leading-tight font-black text-sky-300 text-center ${
                  isCompactHud ? 'text-xl' : 'text-4xl sm:text-5xl'
                }`}>
                {getConfig('title')}
              </h1>

              {/* Daily Comeback Bonus Banner (1-Tap Claim) */}
              {dailyBonus.canClaim && (
                <button
                  type="button"
                  onClick={handleClaimDailyBonus}
                  className={`w-full flex items-center justify-between rounded-xl bg-gradient-to-r from-amber-500/25 to-emerald-500/25 hover:from-amber-500/35 hover:to-emerald-500/35 border border-amber-300/70 text-amber-100 font-black transition-colors ${
                    isCompactHud ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
                  }`}>
                  <span className="flex items-center gap-1.5">
                    <Sparkles size={isCompactHud ? 12 : 14} className="text-amber-300" />
                    <span>Day {dailyBonus.nextDay} Daily Bonus</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                    CLAIM +{dailyBonus.rewardCoins}
                  </span>
                </button>
              )}

              {/* Mobile Above-The-Fold Hero PLAY Button (Maximizes Mobile Gameplay Conversion!) */}
              {isCompactHud && (
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={() => {
                    tryLockLandscape();
                    gameAudio.playConfirmSelect();
                    void joinOnlineMatch('quick_join');
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:from-amber-300 hover:to-yellow-200 disabled:opacity-60 text-slate-950 font-black text-sm tracking-wide shadow-[0_0_18px_rgba(251,191,36,0.45)] flex items-center justify-center gap-2">
                  <Play size={17} fill="currentColor" />
                  <span>
                    {isConnecting ? connectStatus : `PLAY NOW (${selectedPlayersCount}P)`}
                  </span>
                </button>
              )}

              {!isCompactHud && (
                <p className="text-slate-200 text-xs sm:text-sm text-center line-clamp-2">
                  Hurl snowballs, eliminate rivals for +25 pts, and hold the #1
                  crown when the clock hits 0:00!
                </p>
              )}

              {/* Mobile Compact Toggle for Match Settings */}
              {isCompactHud && (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setShowMobileOptions((prev) => !prev);
                  }}
                  className="w-full py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-sky-200 text-[10px] font-bold">
                  {showMobileOptions
                    ? '▲ Hide Match Settings'
                    : `▼ Customize (${selectedDurationSec / 60}m · ${selectedPlayersCount}P · ${playerName || 'Player'})`}
                </button>
              )}

              {/* Player Name, Time & Players Settings (Always visible on desktop; collapsible on mobile) */}
              {(!isCompactHud || showMobileOptions) && (
                <>
              {/* Player Name Input */}
              <div className="w-full flex items-center gap-1.5">
                <label
                  htmlFor="player-name-input"
                  className={`font-bold uppercase tracking-wider text-sky-200 shrink-0 ${
                    isCompactHud ? 'text-[10px] w-12' : 'text-[11px] w-14'
                  }`}>
                  Name
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={16}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Your nickname"
                  className={`flex-1 min-w-0 rounded-lg bg-slate-950 border border-sky-400/40 text-white font-bold focus:outline-none focus:border-amber-400 ${
                    isCompactHud ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm'
                  }`}
                />
              </div>

              {/* Match Duration Selector: Quick 3 Min / 5 Min / Custom */}
              <div className="w-full flex items-center justify-between gap-1.5">
                <span
                  className={`font-bold uppercase tracking-wider text-sky-200 shrink-0 ${
                    isCompactHud ? 'text-[10px] w-12' : 'text-[11px] w-14'
                  }`}>
                  Time
                </span>
                <div className="flex items-center gap-1 flex-1 justify-end">
                  {(
                    [
                      {id: '3', label: '3 Min'},
                      {id: '5', label: '5 Min'},
                      {id: 'custom', label: 'Custom'},
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setMatchTimeMode(opt.id);
                      }}
                      className={`rounded-lg font-bold border transition-colors ${
                        isCompactHud
                          ? 'px-2 py-0.5 text-[10px]'
                          : 'px-2.5 py-1 text-[11px]'
                      } ${
                        matchTimeMode === opt.id
                          ? 'bg-sky-500 border-sky-200 text-slate-950'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}>
                      {opt.label}
                    </button>
                  ))}
                  {matchTimeMode === 'custom' && (
                    <div className="flex items-center gap-1 ml-0.5">
                      <input
                        type="number"
                        min={3}
                        max={15}
                        value={customMinutes}
                        onChange={(e) =>
                          setCustomMinutes(
                            Math.max(
                              3,
                              Math.min(15, Number(e.target.value) || 3),
                            ),
                          )
                        }
                        aria-label="Custom match minutes"
                        className="w-10 px-1 py-0.5 rounded-lg bg-slate-950 border border-sky-400/50 text-white text-[11px] font-bold text-center tabular-nums focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] text-slate-300 font-bold">
                        m
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Players Count Selector: 4P / 8P / 16P / Custom (2-16) */}
              <div className="w-full flex items-center justify-between gap-1.5">
                <span
                  className={`font-bold uppercase tracking-wider text-sky-200 shrink-0 ${
                    isCompactHud ? 'text-[10px] w-12' : 'text-[11px] w-14'
                  }`}>
                  Players
                </span>
                <div className="flex items-center gap-1 flex-1 justify-end flex-wrap">
                  {(
                    [
                      {id: '4', label: '4P'},
                      {id: '8', label: '8P'},
                      {id: '16', label: '16P'},
                      {id: 'custom', label: 'Custom'},
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setPlayersMode(opt.id);
                      }}
                      className={`rounded-lg font-bold border transition-colors ${
                        isCompactHud
                          ? 'px-2 py-0.5 text-[10px]'
                          : 'px-2.5 py-1 text-[11px]'
                      } ${
                        playersMode === opt.id
                          ? 'bg-sky-500 border-sky-200 text-slate-950'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}>
                      {opt.label}
                    </button>
                  ))}
                  {playersMode === 'custom' && (
                    <div className="flex items-center gap-1 ml-0.5">
                      <input
                        type="number"
                        min={2}
                        max={16}
                        value={customPlayers}
                        onChange={(e) =>
                          setCustomPlayers(
                            Math.max(
                              2,
                              Math.min(16, Number(e.target.value) || 2),
                            ),
                          )
                        }
                        aria-label="Custom players count"
                        className="w-10 px-1 py-0.5 rounded-lg bg-slate-950 border border-sky-400/50 text-white text-[11px] font-bold text-center tabular-nums focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] text-slate-300 font-bold">
                        P
                      </span>
                    </div>
                  )}
                </div>
              </div>
                </>
              )}

              {/* Arena Selector (6 Maps, Live 3D Preview Behind Card) */}
              <div className="w-full flex flex-col gap-1">
                <span
                  className={`font-bold uppercase tracking-wider text-sky-200 ${
                    isCompactHud ? 'text-[10px]' : 'text-[11px]'
                  }`}>
                  Arena
                </span>
                <div className="w-full grid grid-cols-3 gap-1">
                  {ARENA_CATALOG.map((arena) => (
                    <button
                      key={arena.id}
                      type="button"
                      title={arena.tagline}
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setSelectedArena(arena.id);
                      }}
                      className={`rounded-lg font-bold border transition-colors truncate ${
                        isCompactHud
                          ? 'px-1.5 py-0.5 text-[10px]'
                          : 'px-2 py-1 text-[11px]'
                      } ${
                        selectedArena === arena.id
                          ? 'bg-sky-500 border-sky-200 text-slate-950'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}>
                      {arena.name}
                    </button>
                  ))}
                </div>
              </div>

              {mpError && (
                <div className="w-full px-2.5 py-1.5 rounded-lg bg-red-950/90 border border-red-400/60 text-red-200 text-[11px] font-semibold text-center">
                  {mpError}
                </div>
              )}

              {/* Primary Online Multiplayer CTAs */}
              <div className="w-full flex flex-col gap-1.5 pt-0.5">
                {!isCompactHud && (
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => {
                      gameAudio.playConfirmSelect();
                      void joinOnlineMatch('quick_join');
                    }}
                    autoFocus
                    data-testid="quick-play-button"
                    className="w-full min-h-[52px] px-5 py-2.5 text-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 rounded-xl font-black transition-colors flex items-center justify-center gap-2 shadow-lg">
                    <Globe size={20} />
                    <span>
                      {isConnecting ? connectStatus : `QUICK PLAY (${selectedPlayersCount}P)`}
                    </span>
                  </button>
                )}

                <div className="w-full grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => {
                      gameAudio.playConfirmSelect();
                      void joinOnlineMatch('create_room');
                    }}
                    data-testid="play-friends-button"
                    className={`bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 rounded-xl font-black transition-colors flex items-center justify-center gap-1 shadow ${
                      isCompactHud
                        ? 'min-h-[34px] px-2 py-1 text-[11px]'
                        : 'min-h-[42px] px-3 py-2 text-sm'
                    }`}>
                    <Users size={isCompactHud ? 13 : 16} />
                    <span>Play w/ Friends</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMpError(null);
                      initGame();
                    }}
                    data-testid="start-button"
                    className={`bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-100 rounded-xl font-bold transition-colors flex items-center justify-center gap-1 ${
                      isCompactHud
                        ? 'min-h-[34px] px-2 py-1 text-[11px]'
                        : 'min-h-[42px] px-3 py-2 text-sm'
                    }`}>
                    <Play size={isCompactHud ? 13 : 16} />
                    <span>Solo ({competitorCount}P)</span>
                  </button>
                </div>

                {/* Join Room by Code */}
                <div className="w-full flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={12}
                    value={roomCodeInput}
                    onChange={(e) =>
                      setRoomCodeInput(e.target.value.toUpperCase())
                    }
                    placeholder="Room code (e.g. SNOW42)"
                    className={`flex-1 min-w-0 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold uppercase tracking-wider focus:outline-none focus:border-sky-400 ${
                      isCompactHud
                        ? 'px-2 py-1 text-[11px]'
                        : 'px-3 py-1.5 text-xs'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={isConnecting || !roomCodeInput.trim()}
                    onClick={() => {
                      gameAudio.playConfirmSelect();
                      void joinOnlineMatch('join_room');
                    }}
                    className={`rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold transition-colors shrink-0 ${
                      isCompactHud
                        ? 'px-2.5 py-1 min-h-[28px] text-[11px]'
                        : 'px-3.5 py-1.5 min-h-[34px] text-xs'
                    }`}>
                    Join
                  </button>
                </div>
              </div>

              {/* Footer: Mobile Locker Toggle + How to Play */}
              <div className="w-full flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
                {isCompactHud ? (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsLockerOpen((prev) => !prev);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-[11px] transition-colors flex items-center gap-1">
                    <ShoppingBag size={12} />
                    <span>{isLockerOpen ? 'Hide Locker' : 'Locker'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Earn Snow Coins from KOs &amp; Wins!
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setHowToPlaySource('START');
                    setIsHowToPlayOpen(true);
                  }}
                  className={`rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-100 font-bold transition-colors flex items-center gap-1 ml-auto ${
                    isCompactHud
                      ? 'px-2.5 py-1 text-[11px]'
                      : 'px-3 py-1.5 text-xs'
                  }`}>
                  <Info size={isCompactHud ? 12 : 14} />
                  <span>How to Play</span>
                </button>
              </div>
            </div>

            {/* Right Panel: Live 3D Character Locker (Always visible on desktop, toggleable on mobile) */}
            {(!isCompactHud || isLockerOpen) && (
              <div
                className={`w-full flex flex-col bg-slate-900/90 backdrop-blur-md border-2 border-amber-400/45 shadow-2xl ${
                  isCompactHud
                    ? 'rounded-xl p-2.5 gap-1.5'
                    : 'md:w-[45%] rounded-2xl p-5 gap-3'
                }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-amber-300 font-black text-sm tracking-wide">
                  <ShoppingBag size={16} />
                  <span>LOCKER</span>
                </div>
                <span className="text-[11px] font-bold text-sky-300 truncate max-w-[130px]">
                  {activeOutfit.name}
                </span>
              </div>

              {/* Live Spinning 3D Character Preview */}
              <CharacterPreview3D
                jacketColor={activeOutfit.jacket}
                pantsColor={activeOutfit.pants}
                hatStyle={profile.equippedHat}
              />

              {/* Quick Parka Color Picker */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Parka Outfit
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {OUTFIT_CATALOG.map((outfit) => {
                    const owned = profile.ownedOutfits.includes(outfit.id);
                    const equipped = profile.equippedOutfit === outfit.id;
                    const canAfford = profile.coins >= outfit.price;
                    return (
                      <button
                        key={outfit.id}
                        type="button"
                        onClick={() =>
                          handleBuyOrEquipOutfit(outfit.id, outfit.price)
                        }
                        className={`flex items-center justify-between px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                          equipped
                            ? 'bg-sky-500/25 border-sky-300 text-white'
                            : owned
                              ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                              : canAfford
                                ? 'bg-slate-800/90 hover:bg-slate-700 border-amber-400/50 text-amber-100'
                                : 'bg-slate-950/70 border-slate-800 text-slate-500'
                        }`}>
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                            style={{backgroundColor: outfit.jacket}}
                          />
                          <span className="truncate">{outfit.name}</span>
                        </span>
                        <span className="shrink-0 ml-1">
                          {equipped ? (
                            <Check size={12} className="text-sky-300" />
                          ) : owned ? null : (
                            <span className="flex items-center gap-0.5 text-[10px] text-amber-300">
                              {!canAfford && <Lock size={9} />}
                              {outfit.price}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Winter Hat Picker */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Headgear
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {HAT_CATALOG.map((hat) => {
                    const owned = profile.ownedHats.includes(hat.id);
                    const equipped = profile.equippedHat === hat.id;
                    const canAfford = profile.coins >= hat.price;
                    return (
                      <button
                        key={hat.id}
                        type="button"
                        onClick={() => handleBuyOrEquipHat(hat.id, hat.price)}
                        className={`flex items-center justify-between px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                          equipped
                            ? 'bg-sky-500/25 border-sky-300 text-white'
                            : owned
                              ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                              : canAfford
                                ? 'bg-slate-800/90 hover:bg-slate-700 border-amber-400/50 text-amber-100'
                                : 'bg-slate-950/70 border-slate-800 text-slate-500'
                        }`}>
                        <span className="truncate">{hat.name}</span>
                        <span className="shrink-0 ml-1">
                          {equipped ? (
                            <Check size={12} className="text-sky-300" />
                          ) : owned ? null : (
                            <span className="flex items-center gap-0.5 text-[10px] text-amber-300">
                              {!canAfford && <Lock size={9} />}
                              {hat.price}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Snowball Trail Picker */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  Snowball Trail
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {TRAIL_CATALOG.map((trail) => {
                    const owned = profile.ownedTrails.includes(trail.id);
                    const equipped = profile.equippedTrail === trail.id;
                    const canAfford = profile.coins >= trail.price;
                    return (
                      <button
                        key={trail.id}
                        type="button"
                        onClick={() =>
                          handleBuyOrEquipTrail(trail.id, trail.price)
                        }
                        className={`flex items-center justify-between px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                          equipped
                            ? 'bg-sky-500/25 border-sky-300 text-white'
                            : owned
                              ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                              : canAfford
                                ? 'bg-slate-800/90 hover:bg-slate-700 border-amber-400/50 text-amber-100'
                                : 'bg-slate-950/70 border-slate-800 text-slate-500'
                        }`}>
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                            style={{backgroundColor: trail.color}}
                          />
                          <span className="truncate">{trail.name}</span>
                        </span>
                        <span className="shrink-0 ml-1">
                          {equipped ? (
                            <Check size={12} className="text-sky-300" />
                          ) : owned ? null : (
                            <span className="flex items-center gap-0.5 text-[10px] text-amber-300">
                              {!canAfford && <Lock size={9} />}
                              {trail.price}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* GAME MENU (PAUSE OVERLAY) */}
      {gameState.status === 'PLAYING' && isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900/95 border-2 border-sky-400/50 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-sky-300 text-center">
              GAME MENU
            </h2>

            {roomSession && (
              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-950/80 border border-emerald-400/50">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-emerald-200">
                  <Globe size={15} className="text-emerald-300 shrink-0" />
                  <span>ROOM ID:</span>
                  <span className="text-white tracking-widest select-all">
                    {roomSession.roomId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1 transition-colors shrink-0">
                  {copiedInvite ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedInvite ? 'Copied!' : 'Invite'}</span>
                </button>
              </div>
            )}

            {/* ONLY Resume is full-width */}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                if (document.activeElement instanceof HTMLElement) {
                  document.activeElement.blur();
                }
                setIsGameMenuOpen(false);
              }}
              className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center gap-2 shadow">
              <Play size={20} />
              <span>Resume</span>
            </button>

            {/* All secondary buttons in 2-column grid */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              {roomSession ? (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    leaveOnlineRoom();
                  }}
                  className="min-h-[48px] bg-red-950/90 hover:bg-red-900 border border-red-400/50 text-red-100 px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                  <LogOut size={16} />
                  <span>Leave Room</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsGameMenuOpen(false);
                    startRun(
                      gameStateRef.current.level,
                      levelStartScoreRef.current,
                    );
                  }}
                  className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                  <RotateCw size={16} />
                  <span>Try Again</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setHowToPlaySource('GAME_MENU');
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                <Info size={16} />
                <span>How to Play</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const muted = gameAudio.toggleMute();
                  setIsSfxMuted(muted);
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-100 px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                {isSfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                <span>SFX: {isSfxMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsMusicMuted((m) => !m);
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-100 px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                {isMusicMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                <span>Music: {isMusicMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((a) => !a);
                }}
                className="min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-200 px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                <Zap size={16} />
                <span>Assist: {assistOn ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                  setIsHowToPlayOpen(false);
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="min-h-[48px] bg-red-900/80 hover:bg-red-800 border border-red-400/50 text-red-100 px-3 py-2 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-1.5">
                <span>Quit to Menu</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY OVERLAY (zIndex 50, stacks cleanly over Start or Game Menu) */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-2 border-sky-400/70 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-2 shadow-2xl">
            <h2 className="text-2xl sm:text-3xl font-black text-sky-300 text-center">
              HOW TO PLAY
            </h2>

            <div className="w-full flex flex-col gap-2 text-xs sm:text-sm text-slate-200 bg-slate-800/90 p-3 rounded-xl border border-slate-700">
              <div className="flex items-start gap-2">
                <Gamepad size={16} className="text-sky-300 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Keyboard &amp; Mouse:</strong>{' '}
                  Move with WASD or Arrow keys, aim &amp; Click (or F/E) to throw
                  snowballs, Space to Jump, Shift to Dash.
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Trophy size={16} className="text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white">Touch Controls:</strong>{' '}
                  Slide the left thumb stick to move; tap or hold THROW, tap
                  JUMP &amp; DASH on the right.
                </div>
              </div>
              <div className="border-t border-slate-700 pt-2 text-slate-300">
                <strong className="text-amber-300">Scoring &amp; Crown:</strong>{' '}
                Eliminating a player earns +{getConfig('koBonusPoints')} pts
                (no points for hits alone). Grab parachute Gift Drops for a
                health &amp; speed boost! Whoever finishes #1 at 0:00 wins!
              </div>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsHowToPlayOpen(false);
                if (howToPlaySource === 'GAME_MENU') {
                  setIsGameMenuOpen(true);
                }
              }}
              className="w-full min-h-[48px] bg-sky-400 hover:bg-sky-300 text-slate-950 px-6 py-2.5 rounded-xl font-black text-base transition-colors">
              Close
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* VICTORY / GAME OVER PODIUM OVERLAY */}
      {(gameState.status === 'VICTORY' || gameState.status === 'GAME_OVER') && (
        <MenuOverlay
          tone={gameState.status === 'VICTORY' ? 'victory' : 'danger'}
          zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900/95 border-2 border-amber-400/60 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-amber-300 text-center">
              {gameState.status === 'VICTORY'
                ? 'SNOW BOWL CHAMPION!'
                : `FINISHED #${playerStanding?.rank ?? 2}`}
            </h2>

            <p className="text-slate-200 text-xs sm:text-sm text-center">
              {gameState.status === 'VICTORY'
                ? `You topped the Snow Bowl leaderboard with ${gameState.score} points!`
                : `Your Score: ${gameState.score} pts — beat #1 next match!`}
            </p>

            {(roundCoinsEarned > 0 || roundXpEarned > 0) && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {roundCoinsEarned > 0 && (
                  <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-200 text-xs font-black">
                    <Coins size={13} className="text-amber-300" />
                    <span>+{roundCoinsEarned} Coins</span>
                  </div>
                )}
                {roundXpEarned > 0 && (
                  <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/60 text-sky-200 text-xs font-black">
                    <Sparkles size={13} className="text-sky-300" />
                    <span>
                      +{roundXpEarned} XP (Lv.{levelInfo.level})
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Next Unlock Progress Goal ("Play 1 more round!" Hook) */}
            {nextUnlockGoal && (
              <div className="w-full bg-slate-950/80 border border-amber-400/35 rounded-xl px-3 py-2 flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-amber-200">
                    {nextUnlockGoal.remaining === 0
                      ? `Unlocked! Ready to buy: ${nextUnlockGoal.name}`
                      : `${nextUnlockGoal.remaining} more coins for ${nextUnlockGoal.name}`}
                  </span>
                  <span className="text-sky-300 tabular-nums">
                    {nextUnlockGoal.progressPct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                    style={{width: `${nextUnlockGoal.progressPct}%`}}
                  />
                </div>
              </div>
            )}

            {/* Daily Quests Mini Progress */}
            <div className="w-full grid grid-cols-3 gap-1.5">
              {DAILY_QUESTS.map((q) => {
                const prog = getQuestProgress(q, profile.quests);
                return (
                  <div
                    key={q.id}
                    className={`rounded-lg px-2 py-1 border text-[10px] font-bold flex flex-col ${
                      prog.claimed
                        ? 'bg-emerald-950/70 border-emerald-400/50 text-emerald-200'
                        : 'bg-slate-950/70 border-slate-700 text-slate-300'
                    }`}>
                    <span className="truncate">{q.title}</span>
                    <span className="text-[9px] text-amber-300 tabular-nums">
                      {prog.claimed
                        ? '✓ Done!'
                        : `${prog.current}/${q.target} (+${q.rewardCoins})`}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Final Leaderboard Podium (Scrollable for up to 16 players) */}
            <div className="w-full max-h-56 overflow-y-auto flex flex-col gap-1.5 bg-slate-950/75 p-2.5 rounded-xl border border-slate-800">
              {hud.standings.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold ${
                    entry.isPlayer
                      ? 'bg-blue-600/30 border border-blue-400/60 text-white'
                      : 'bg-slate-900/80 text-slate-300'
                  }`}>
                  <div className="flex items-center gap-2">
                    <span className="w-5 text-amber-300">#{entry.rank}</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{backgroundColor: entry.color}}
                    />
                    <span>{entry.name}</span>
                    {entry.rank === 1 && (
                      <Trophy size={14} className="text-amber-300" />
                    )}
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-[11px] text-slate-400 [@media(max-height:450px)]:hidden">
                      {entry.knockdowns} KO
                    </span>
                    <span className="text-white">{entry.score} pts</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={
                  roomSession
                    ? resetGame
                    : gameState.status === 'VICTORY'
                      ? resetGame
                      : initGame
                }
                className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 rounded-xl font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center gap-2">
                <RotateCw size={18} />
                <span>
                  {roomSession
                    ? `NEXT ROUND${autoNextSec !== null ? ` (${autoNextSec}s)` : ''}`
                    : `PLAY AGAIN${autoNextSec !== null ? ` (${autoNextSec}s)` : ''}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAutoNextSec(null);
                  if (roomSession) {
                    leaveOnlineRoom();
                  } else {
                    setGameState((prev) => ({...prev, status: 'START'}));
                  }
                }}
                className="w-full min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 px-4 py-2.5 rounded-xl font-bold text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center">
                {roomSession ? 'Leave Room' : 'Main Menu'}
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
      {/* Mobile Landscape Orientation Suggestion (Only on touch devices held in portrait) */}
      {showTouchControls && isPortrait && !dismissedRotatePrompt && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/92 backdrop-blur-md p-6">
          <div className="w-full max-w-xs flex flex-col items-center gap-3 rounded-2xl bg-slate-900 border-2 border-sky-400/60 p-5 text-center shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-300/60 flex items-center justify-center text-sky-300 animate-pulse">
              <RotateCw size={30} />
            </div>
            <h3 className="text-lg font-black text-sky-200">
              Rotate to Landscape
            </h3>
            <p className="text-xs text-slate-300">
              Snow Bowl Clash plays best in wide landscape mode on mobile!
            </p>
            <button
              type="button"
              onClick={() => {
                tryLockLandscape();
                setDismissedRotatePrompt(true);
              }}
              className="w-full py-2 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition-colors">
              Play Anyway
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
