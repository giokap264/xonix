/** Playfield cell. Numeric values keep grid storage compact and comparable. */
export enum Cell {
  Empty = 0,
  Captured = 1,
  Trail = 2,
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** One sampled control frame. Pause, reset, settings, and enemy-count changes are edge-triggered. */
export interface InputSnapshot {
  direction: Direction | null;
  togglePause: boolean;
  reset: boolean;
  toggleSettings: boolean;
  /** Positive adds Empty-area enemies, negative removes them. */
  emptyEnemyDelta: number;
  /** Positive adds Captured-area enemies, negative removes them. */
  capturedEnemyDelta: number;
}

/** Logical grid is 8× the original 40×24 field so a one-cell trail stays thin. */
export const GRID_COLUMNS = 320*4;
export const GRID_ROWS = 192*4;
/** Initial captured frame thickness, in cells. */
export const BORDER_THICKNESS = 10;
export const STARTING_LIVES = 5;

/** Original 10 cells/s, scaled by the same 8× factor as the grid. */
export const PLAYER_CELLS_PER_SECOND = 80*4;
/** Percent slower while the next cell is Empty. 10 means 10% slower. */
export const EMPTY_SPEED_REDUCTION_PERCENT = 20;
/** Original enemy velocity, scaled by the same 8× factor as the grid. */
export const ENEMY_SPEED_X = 44*4;
export const ENEMY_SPEED_Y = -30.4*4;
/** Number of enemies that bounce inside Empty space. */
export const ENEMY_COUNT = 2;
/** Number of enemies that bounce inside Captured territory, including the initial border. */
export const CAPTURED_ENEMY_COUNT = 2;

/**
 * Half-width of the player diamond, in cells.
 * The diamond is wider than the one-cell trail so the player stays readable.
 */
export const PLAYER_VISUAL_RADIUS = 4;
/**
 * Enemy draw and collision radius, in cells.
 * The diameter matches the player diamond width.
 */
export const ENEMY_RADIUS = 2;

/** Player occupies one discrete cell. Drawing may interpolate between cells. */
export interface PlayerState {
  x: number;
  y: number;
  direction: Direction | null;
  /** Fractional progress toward the next one-cell step, in cells. */
  moveProgress: number;
  /** Pose at the start of the latest simulation tick, used to interpolate drawing. */
  prevX: number;
  prevY: number;
  prevDirection: Direction | null;
  prevMoveProgress: number;
}

/** Empty-area enemies stay in open cells. Captured-area enemies stay on claimed cells. */
export type EnemyKind = 'empty' | 'captured';

/**
 * Enemy position is continuous, in cell units (not pixels).
 * The origin is the top-left corner of the grid.
 */
export interface EnemyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: EnemyKind;
  /** Position at the start of the latest simulation tick, used to interpolate drawing. */
  prevX: number;
  prevY: number;
}

export interface GameState {
  grid: Cell[][];
  /** Increments whenever a grid cell changes, so the renderer can skip unchanged frames. */
  gridRevision: number;
  /** Increments when Captured/Empty edges change, so the outline can be rebuilt only then. */
  outlineRevision: number;
  /** Packed cell indices (`y * columns + x`) changed since the last rendered frame. */
  dirtyCells: number[];
  /** Number of Trail cells currently on the field. */
  trailCount: number;
  player: PlayerState;
  enemies: EnemyState[];
  paused: boolean;
  /** Pause state to restore when the settings panel closes. */
  pausedBeforeSettings: boolean;
  settingsOpen: boolean;
  lives: number;
  /**
   * Interior captured percentage from 0 to 100.
   * The initial outer border, whose thickness is `BORDER_THICKNESS`, is excluded from both the numerator and the denominator.
   */
  capturedPercent: number;
  gameOver: boolean;
}
