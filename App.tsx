// tslint:disable
/* eslint-disable */
import {
  Check,
  Copy,
  Gamepad,
  Globe,
  Info,
  LogOut,
  Pause,
  Play,
  RotateCw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {getConfig, THEME} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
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
  showCrazyGamesInviteButton,
  updateCrazyGamesRoom,
} from './utils/crazygames';
import {GameState, MenuOverlay} from './utils/helper';
import {
  MultiplayerClient,
  type RoomSessionInfo,
} from './utils/multiplayerClient';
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
  const [mpError, setMpError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [mpToast, setMpToast] = useState<string | null>(null);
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
        timeLeft: getConfig('matchDurationSec'),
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
        timer: getConfig('matchDurationSec'),
      }));
      setGameKey((prev) => prev + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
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
      setMpError(null);

      try {
        if (mpClientRef.current) {
          mpClientRef.current.leaveRoom();
          mpClientRef.current = null;
        }
        const client = new MultiplayerClient();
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

        const info = await client.connectAndJoin({
          mode,
          name: finalName,
          roomId: overrideRoomId ?? roomCodeInput.trim().toUpperCase(),
          isPrivate: mode === 'create_room',
        });

        mpClientRef.current = client;
        setRoomSession(info);
        setCompetitorCount(4);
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
        const message =
          err instanceof Error ? err.message : 'Failed to join online room.';
        setMpError(message);
      } finally {
        setIsConnecting(false);
      }
    },
    [isConnecting, playerName, roomCodeInput],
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
    (async () => {
      await initCrazyGamesSdk();
      if (cancelled) return;

      const cgName = await getCrazyGamesUsername();
      if (cancelled) return;
      const effectiveName = cgName || playerName;
      if (cgName) {
        setPlayerName(cgName);
      }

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
  }, [gameState.status, isGameMenuOpen, isHowToPlayOpen]);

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

      {/* Compact Single-Row/Two-Row Top HUD Header (<=56px landscape, 0px overflow at 360px) */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-slate-950/90 border-b border-sky-400/25 z-20 shrink-0">
          {/* Left HUD Readouts & Live 4-Player Leaderboard Strip */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
            {/* 5-Min Countdown Timer */}
            <div
              className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-bold whitespace-nowrap ${
                isTimerUrgent
                  ? 'bg-red-950/90 border-red-400 text-red-200 animate-pulse'
                  : 'bg-slate-900/90 border-sky-400/40 text-sky-200'
              }`}>
              <span className="max-[400px]:hidden text-slate-400 text-[10px]">
                TIME
              </span>
              <span className="tabular-nums">{formatTime(hud.timeLeft)}</span>
            </div>

            {/* Player HP Pill */}
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900/90 border border-sky-400/30 text-[11px] font-bold whitespace-nowrap">
              <span className="text-sky-300">HP</span>
              <div className="w-12 sm:w-16 h-2 rounded-full bg-slate-800 overflow-hidden">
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
              <span className="tabular-nums text-[10px] text-slate-200 max-[420px]:hidden">
                {hud.playerHp}
              </span>
            </div>

            {/* Online Room Badge & CrazyGames Invite Link Button */}
            {roomSession && (
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-950/90 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold whitespace-nowrap">
                  <Globe size={12} className="text-emerald-300 shrink-0" />
                  <span>{roomSession.roomId}</span>
                  <span className="text-emerald-300/80 tabular-nums">
                    {roomSession.humanCount}/{roomSession.maxPlayers}
                  </span>
                </div>
                {roomSession.humanCount < roomSession.maxPlayers && (
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-600/90 hover:bg-sky-500 border border-sky-300/60 text-white text-[11px] font-bold whitespace-nowrap transition-colors">
                    {copiedInvite ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedInvite ? 'Copied!' : 'Invite'}</span>
                  </button>
                )}
              </div>
            )}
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
            className="shrink-0 min-h-[38px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-sky-300/40 text-sky-100 font-bold text-xs flex items-center gap-1.5 transition-colors">
            <Pause size={14} />
            <span>Menu</span>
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
        />

        {/* Top-Left Vertical Leaderboard Box */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div className="absolute top-3 left-3 z-20 pointer-events-none w-44 sm:w-48 rounded-xl bg-slate-950/80 backdrop-blur-sm border border-sky-400/35 p-2 shadow-xl">
              <div className="flex items-center gap-1.5 px-1 pb-1.5 mb-1 border-b border-sky-400/20 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                <Trophy size={12} className="text-amber-300 shrink-0" />
                <span>Leaderboard</span>
              </div>
              <div className="flex flex-col gap-1">
                {hud.standings.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-xs font-bold ${
                      entry.isLeader
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                        : entry.isPlayer
                          ? 'bg-blue-600/30 border-blue-400/60 text-white'
                          : 'bg-slate-900/75 border-slate-700/80 text-slate-300'
                    }`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-5 text-[11px] opacity-85 shrink-0">
                        #{entry.rank}
                      </span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{backgroundColor: entry.color}}
                      />
                      <span className="truncate">{entry.name}</span>
                    </div>
                    <span className="tabular-nums text-white shrink-0">
                      {entry.score}
                    </span>
                  </div>
                ))}
              </div>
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

      {/* START OVERLAY */}
      {gameState.status === 'START' && !autoStartPending && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900/95 border-2 border-sky-400/50 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300 [@media(max-height:450px)]:hidden">
              <Trophy size={22} />
              <span className="text-xs font-bold uppercase tracking-widest text-sky-300">
                5-Minute Snow Bowl Arena
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-sky-300 text-center">
              {getConfig('title')}
            </h1>

            <p className="text-slate-200 text-xs sm:text-sm text-center line-clamp-2">
              Hurl snowballs, eliminate rivals for +25 pts, and hold the #1
              crown when the 5-minute clock hits 0:00!
            </p>

            {/* Player Name Input */}
            <div className="w-full flex items-center gap-2">
              <label
                htmlFor="player-name-input"
                className="text-[11px] font-bold uppercase tracking-wider text-sky-200 shrink-0">
                Name
              </label>
              <input
                id="player-name-input"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Your nickname"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-950 border border-sky-400/40 text-white text-sm font-bold focus:outline-none focus:border-amber-400"
              />
            </div>

            {mpError && (
              <div className="w-full px-3 py-2 rounded-lg bg-red-950/90 border border-red-400/60 text-red-200 text-xs font-semibold text-center">
                {mpError}
              </div>
            )}

            {/* Primary Online Multiplayer CTAs */}
            <div className="w-full flex flex-col gap-2">
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  void joinOnlineMatch('quick_join');
                }}
                autoFocus
                data-testid="quick-play-button"
                className="w-full min-h-[46px] bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 px-4 py-2 rounded-xl font-black text-base transition-colors flex items-center justify-center gap-2 shadow-lg">
                <Globe size={18} />
                <span>
                  {isConnecting ? 'CONNECTING...' : 'QUICK PLAY (ONLINE)'}
                </span>
              </button>

              <div className="w-full grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={() => {
                    gameAudio.playConfirmSelect();
                    void joinOnlineMatch('create_room');
                  }}
                  data-testid="play-friends-button"
                  className="min-h-[42px] bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 px-3 py-2 rounded-xl font-black text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 shadow">
                  <Users size={16} />
                  <span>Play w/ Friends</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMpError(null);
                    initGame();
                  }}
                  data-testid="start-button"
                  className="min-h-[42px] bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-100 px-3 py-2 rounded-xl font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5">
                  <Play size={16} />
                  <span>Solo ({competitorCount}P)</span>
                </button>
              </div>

              {/* Join Room by Code */}
              <div className="w-full flex items-center gap-2">
                <input
                  type="text"
                  maxLength={12}
                  value={roomCodeInput}
                  onChange={(e) =>
                    setRoomCodeInput(e.target.value.toUpperCase())
                  }
                  placeholder="Room code (e.g. SNOW42)"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold uppercase tracking-wider focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={isConnecting || !roomCodeInput.trim()}
                  onClick={() => {
                    gameAudio.playConfirmSelect();
                    void joinOnlineMatch('join_room');
                  }}
                  className="px-3.5 py-1.5 min-h-[34px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs transition-colors shrink-0">
                  Join
                </button>
              </div>
            </div>

            {/* Solo Bot Count + How to Play */}
            <div className="w-full flex items-center justify-between gap-2 pt-1 border-t border-slate-800">
              <div className="flex items-center gap-1">
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setCompetitorCount(count);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border transition-colors ${
                      competitorCount === count
                        ? 'bg-sky-500 border-sky-200 text-slate-950'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}>
                    {count}P
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setHowToPlaySource('START');
                  setIsHowToPlayOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-100 font-bold text-xs transition-colors flex items-center gap-1.5">
                <Info size={14} />
                <span>How to Play</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU (PAUSE OVERLAY) */}
      {gameState.status === 'PLAYING' && isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900/95 border-2 border-sky-400/50 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-sky-300 text-center">
              GAME MENU
            </h2>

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

            {/* Final 4-Player Leaderboard Podium */}
            <div className="w-full flex flex-col gap-1.5 bg-slate-950/75 p-2.5 rounded-xl border border-slate-800">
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
                    ? 'NEXT ROUND (SAME ROOM)'
                    : gameState.status === 'VICTORY'
                      ? 'PLAY AGAIN'
                      : 'TRY AGAIN'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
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
    </div>
  );
}
