/** Playfield cell. Numeric values keep grid storage compact and comparable. */
export enum Cell {
  Empty = 0,
  Captured = 1,
  Trail = 2,
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Classic is the open-ended single field. Adventure plays the levels in `levels.ts`. */
export type GameMode = 'classic' | 'adventure';

/** Returns a number from 0 (inclusive) to 1 (exclusive). Injected so the engine stays deterministic. */
export type RandomSource = () => number;

/** Procedural Adventure Mode backgrounds. The renderer owns how each one is painted. */
export const BACKGROUND_IDS = [
  'midnightGrid',
  'violetWaves',
  'rustBricks',
  'tealHexes',
  'plumDiamonds',
  'amberDunes',
  'oceanRings',
  'slateChecks',
] as const;
export type BackgroundId = (typeof BACKGROUND_IDS)[number];

/** One sampled control frame. Pause, reset, Menu Panel, and enemy-count changes are edge-triggered. */
export interface InputSnapshot {
  direction: Direction | null;
  togglePause: boolean;
  reset: boolean;
  toggleMenuPanel: boolean;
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
/** Enemy contact with the player is ignored for this long after a respawn or a level start. */
export const PLAYER_SHIELD_SECONDS = 1.5;
/** How long the level-complete message stays up before the next level starts. */
export const LEVEL_COMPLETE_SECONDS = 1.5;
/** How long the captured-area gain stays on screen after a capture. */
export const CAPTURE_POPUP_SECONDS = 1.4;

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

/** Gain from the latest capture, shown at the center of the newly claimed cells. */
export interface CapturePopup {
  /** Interior percentage points added by that capture. */
  incrementPercent: number;
  /** Center of the newly captured cells, in cell units. */
  x: number;
  y: number;
  /** Seconds since the capture. The popup is gone once this reaches `CAPTURE_POPUP_SECONDS`. */
  ageSeconds: number;
}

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
  mode: GameMode;
  /** Adventure level, starting at 1. Classic stays at 1. */
  currentLevel: number;
  /** Interior percentage that clears the level. Classic has no target. */
  targetCapturePct: number | null;
  /** Procedural background of the current level. Classic uses the chosen picture instead. */
  backgroundId: BackgroundId | null;
  /** Time left on the level-complete message. The simulation is frozen while it is above 0. */
  levelCompleteSeconds: number;
  /** True once the last level is cleared. */
  victory: boolean;
  /** Time left during which enemies cannot hit the player. An unfinished trail is never shielded. */
  playerShieldSeconds: number;
  /** Seconds of play in the current round. The renderer uses it to blink the Hero in the Empty area. */
  playSeconds: number;
  /** Latest capture gain, or null when nothing is being shown. */
  capturePopup: CapturePopup | null;
  grid: Cell[][];
  /** Increments whenever a grid cell changes, so the renderer can skip unchanged frames. */
  gridRevision: number;
  /** Increments when Captured/Empty edges change, so the outline can be rebuilt only then. */
  outlineRevision: number;
  /** Packed cell indices (`y * columns + x`) changed since the last rendered frame. */
  dirtyCells: number[];
  /** Number of Trail cells currently on the field. */
  trailCount: number;
  /**
   * Direction the Hero was moving when each cell became Trail.
   * 0 means the cell is not trail. Used so reversing erases the trail and a side hit costs a life.
   */
  trailDirections: Uint8Array;
  player: PlayerState;
  enemies: EnemyState[];
  paused: boolean;
  /** Pause state to restore when the Menu Panel closes. */
  pausedBeforeMenuPanel: boolean;
  menuPanelOpen: boolean;
  lives: number;
  /**
   * Interior captured percentage from 0 to 100.
   * The initial outer border, whose thickness is `BORDER_THICKNESS`, is excluded from both the numerator and the denominator.
   */
  capturedPercent: number;
  gameOver: boolean;
}
