import type { MCQGameVariant } from '@/components/GameModeSelector';

const CAR_GAME_ASSETS = [
  'assets/car-game/neon-nitro-car.svg',
  'assets/car-game/neon-nitro-coin.svg',
  'assets/car-game/neon-nitro-backdrop.svg',
] as const;

let carAssetsWarmed = false;

/** Pre-fetch and decode Car Racing SVGs so the vehicle never flickers in after launch. */
export const preloadCarGameAssets = (): void => {
  if (carAssetsWarmed || typeof window === 'undefined' || typeof Image === 'undefined') return;
  carAssetsWarmed = true;
  const baseUrl = import.meta.env.BASE_URL || '/';
  for (const relativePath of CAR_GAME_ASSETS) {
    const img = new Image();
    img.decoding = 'sync';
    img.src = `${baseUrl}${relativePath}`;
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  }
};

const GAME_LOADERS: Record<MCQGameVariant, () => Promise<unknown>> = {
  car: () => {
    preloadCarGameAssets();
    return import('@/components/MCQWithGame');
  },
  jump: () => import('@/components/MCQJumpAdventure'),
  shooter: () => import('@/components/MCQSpaceShooter'),
  slice: () => import('@/components/MCQSliceNinja'),
};

/** Warm only the game the user is choosing; do not download every game bundle. */
export const preloadPracticeGame = (game: MCQGameVariant): Promise<unknown> =>
  GAME_LOADERS[game]();
