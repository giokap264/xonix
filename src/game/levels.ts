export interface LevelConfig {
  level: number;
  /** Enemies that bounce inside Empty space. */
  emptyEnemies: number;
  /** Enemies that patrol Captured territory. */
  capturedEnemies: number;
}

/** Adventure Mode levels in play order. Entry `n - 1` describes level `n`. */
export const LEVEL_CONFIGS: ReadonlyArray<Readonly<LevelConfig>> = [
  { level: 1, emptyEnemies: 2, capturedEnemies: 0 },
  { level: 2, emptyEnemies: 2, capturedEnemies: 1 },
  { level: 3, emptyEnemies: 3, capturedEnemies: 1 },
  { level: 4, emptyEnemies: 3, capturedEnemies: 2 },
  { level: 5, emptyEnemies: 4, capturedEnemies: 2 },
  { level: 6, emptyEnemies: 4, capturedEnemies: 3 },
  { level: 7, emptyEnemies: 5, capturedEnemies: 3 },
  { level: 8, emptyEnemies: 5, capturedEnemies: 4 },
  { level: 9, emptyEnemies: 6, capturedEnemies: 4 },
  { level: 10, emptyEnemies: 6, capturedEnemies: 5 },
  { level: 11, emptyEnemies: 6, capturedEnemies: 5 },
  { level: 12, emptyEnemies: 7, capturedEnemies: 5 },
  { level: 13, emptyEnemies: 7, capturedEnemies: 5 },
  { level: 14, emptyEnemies: 7, capturedEnemies: 6 },
  { level: 15, emptyEnemies: 7, capturedEnemies: 6 },
  { level: 16, emptyEnemies: 8, capturedEnemies: 6 },
  { level: 17, emptyEnemies: 8, capturedEnemies: 6 },
  { level: 18, emptyEnemies: 8, capturedEnemies: 6 },
  { level: 19, emptyEnemies: 8, capturedEnemies: 7 },
  { level: 20, emptyEnemies: 8, capturedEnemies: 7 },
  { level: 21, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 22, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 23, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 24, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 25, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 26, emptyEnemies: 9, capturedEnemies: 7 },
  { level: 27, emptyEnemies: 9, capturedEnemies: 8 },
  { level: 28, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 29, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 30, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 31, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 32, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 33, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 34, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 35, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 36, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 37, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 38, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 39, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 40, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 41, emptyEnemies: 10, capturedEnemies: 8 },
  { level: 42, emptyEnemies: 11, capturedEnemies: 8 },
];

export const FIRST_LEVEL = 1;
export const LAST_LEVEL = LEVEL_CONFIGS.length;

export function getLevelConfig(level: number): Readonly<LevelConfig> {
  const config = LEVEL_CONFIGS[level - 1];
  if (!config) throw new Error(`Unknown level: ${level}`);
  return config;
}

/** Interior percentage needed to clear a level. More Empty enemies lower the target. */
export function getTargetCapturePercentage(emptyEnemies: number): number {
  return 100 - 2 * emptyEnemies;
}
