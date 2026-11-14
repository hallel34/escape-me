/** Where the player stood when the 3D house was last left (to play a stage). Kept outside the
    lazily-loaded House3D chunk so Player can reset it on a new game. */
export interface HousePose { x: number; z: number; yaw: number }
let saved: HousePose | null = null;
export const getHousePose = (): HousePose | null => saved;
export const setHousePose = (p: HousePose): void => { saved = { ...p }; };
export const resetHousePose = (): void => { saved = null; };
