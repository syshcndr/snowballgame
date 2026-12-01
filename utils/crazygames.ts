/**
 * CrazyGames SDK v3 wrapper with safe local fallback.
 * Implements CrazyGames Multiplayer Requirements:
 * - SDK.init()
 * - isInstantMultiplayer & getInviteParam('roomId')
 * - updateRoom({ roomId, isJoinable, inviteParams }) & leftRoom()
 * - inviteLink({ roomId }) & showInviteButton / hideInviteButton
 * - gameplayStart / gameplayStop / happytime
 * - user.getUser() for display name
 * - settings.disableChat check
 */

interface CrazyGamesSDKv3 {
  environment?: 'crazygames' | 'local' | 'disabled';
  init: () => Promise<void>;
  game: {
    isInstantMultiplayer?: boolean;
    inviteParams?: Record<string, string> | null;
    settings?: {
      disableChat?: boolean;
      muteAudio?: boolean;
    };
    getInviteParam?: (key: string) => string | null;
    inviteLink?: (params: Record<string, string>) => Promise<string> | string;
    showInviteButton?: (
      params: Record<string, string>,
      callback?: (error: unknown, link?: string) => void,
    ) => void;
    hideInviteButton?: () => void;
    updateRoom?: (room: {
      roomId?: string;
      isJoinable?: boolean;
      inviteParams?: Record<string, string>;
    }) => void;
    leftRoom?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
  };
  user?: {
    isUserAccountAvailable?: boolean;
    getUser?: () => Promise<{username?: string; profilePictureUrl?: string} | null>;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDKv3;
    };
  }
}

let initialized = false;
let initPromise: Promise<void> | null = null;
let sdkAvailable = false;

function getRawSdk(): CrazyGamesSDKv3 | null {
  if (typeof window === 'undefined') return null;
  return window.CrazyGames?.SDK ?? null;
}

export function initCrazyGamesSdk(): Promise<void> {
  if (initialized) return Promise.resolve();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const sdk = getRawSdk();
    if (!sdk || typeof sdk.init !== 'function') {
      initialized = true;
      sdkAvailable = false;
      return;
    }
    try {
      await sdk.init();
      sdkAvailable = sdk.environment !== 'disabled';
    } catch (err) {
      console.warn('[CrazyGames] SDK init failed; using local fallback:', err);
      sdkAvailable = false;
    } finally {
      initialized = true;
    }
  })();

  return initPromise;
}

export function isCrazyGamesAvailable(): boolean {
  return sdkAvailable && getRawSdk() !== null;
}

export function isInstantMultiplayer(): boolean {
  const sdk = getRawSdk();
  if (sdkAvailable && sdk?.game?.isInstantMultiplayer) {
    return true;
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('instantMultiplayer') === 'true') return true;
  }
  return false;
}

export function getInviteRoomId(): string | null {
  const sdk = getRawSdk();
  if (sdkAvailable && sdk?.game) {
    try {
      const fromFn = sdk.game.getInviteParam?.('roomId');
      if (fromFn) return fromFn;
      const fromObj = sdk.game.inviteParams?.roomId;
      if (fromObj) return fromObj;
    } catch {
      // Fallback to URL query param
    }
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const roomId = params.get('roomId') || params.get('room');
    if (roomId) return roomId.trim();
  }
  return null;
}

export async function getCrazyGamesUsername(): Promise<string | null> {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.user?.getUser) return null;
  try {
    const user = await sdk.user.getUser();
    return user?.username?.trim() || null;
  } catch {
    return null;
  }
}

export function isCrazyGamesChatDisabled(): boolean {
  const sdk = getRawSdk();
  return Boolean(sdkAvailable && sdk?.game?.settings?.disableChat);
}

export function updateCrazyGamesRoom(options: {
  roomId?: string;
  isJoinable?: boolean;
  inviteParams?: Record<string, string>;
}): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.updateRoom) return;
  try {
    sdk.game.updateRoom(options);
  } catch (err) {
    console.warn('[CrazyGames] updateRoom failed:', err);
  }
}

export function leaveCrazyGamesRoom(): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game) return;
  try {
    sdk.game.hideInviteButton?.();
    sdk.game.leftRoom?.();
  } catch (err) {
    console.warn('[CrazyGames] leftRoom failed:', err);
  }
}

export function showCrazyGamesInviteButton(roomId: string): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.showInviteButton) return;
  try {
    sdk.game.showInviteButton({roomId});
  } catch (err) {
    console.warn('[CrazyGames] showInviteButton failed:', err);
  }
}

export function hideCrazyGamesInviteButton(): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.hideInviteButton) return;
  try {
    sdk.game.hideInviteButton();
  } catch (err) {
    console.warn('[CrazyGames] hideInviteButton failed:', err);
  }
}

export async function createCrazyGamesInviteLink(roomId: string): Promise<string> {
  const sdk = getRawSdk();
  // Only use CrazyGames inviteLink when actually running on crazygames.com;
  // in 'local' SDK mode it returns a placeholder URL, so return a working local ?roomId= link instead.
  if (
    sdkAvailable &&
    sdk?.environment === 'crazygames' &&
    sdk?.game?.inviteLink
  ) {
    try {
      const link = await Promise.resolve(sdk.game.inviteLink({roomId}));
      if (typeof link === 'string' && link.length > 0) {
        return link;
      }
    } catch (err) {
      console.warn('[CrazyGames] inviteLink failed, falling back to URL:', err);
    }
  }
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('roomId', roomId);
    return url.toString();
  }
  return `?roomId=${encodeURIComponent(roomId)}`;
}

export function notifyCrazyGamesGameplayStart(): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.gameplayStart) return;
  try {
    sdk.game.gameplayStart();
  } catch {
    // ignore
  }
}

export function notifyCrazyGamesGameplayStop(): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.gameplayStop) return;
  try {
    sdk.game.gameplayStop();
  } catch {
    // ignore
  }
}

export function notifyCrazyGamesHappytime(): void {
  const sdk = getRawSdk();
  if (!sdkAvailable || !sdk?.game?.happytime) return;
  try {
    sdk.game.happytime();
  } catch {
    // ignore
  }
}
