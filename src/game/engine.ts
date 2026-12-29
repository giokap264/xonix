import {
  captureFromSeeds,
  clearTrail,
  convertTrailToCaptured,
  createGrid,
  getCell,
  hasTrail,
  inBounds,
  initializeBorder,
  interiorCapturedPercent,
  neighbor,
  seedCellsForEnemy,
  setCell,
} from './grid';
import {
  Cell,
  EMPTY_SPEED_REDUCTION_PERCENT,
  ENEMY_RADIUS,
  ENEMY_SPEED_X,
  ENEMY_SPEED_Y,
  GRID_COLUMNS,
  GRID_ROWS,
  PLAYER_CELLS_PER_SECOND,
  PLAYER_VISUAL_RADIUS,
  STARTING_LIVES,
  type Direction,
  type GameState,
  type InputSnapshot,
} from './types';

/** Fixed simulation step. Player motion counts these ticks instead of raw frame time. */
export const FIXED_STEP_SECONDS = 1 / 60;

/** Drop huge frames (tab switches) so the sim cannot run away. */
const MAX_FRAME_SECONDS = 0.1;
const MAX_SUBSTEPS = 8;
/** Player checks every cell, so each step covers one cell. */
const PLAYER_MAX_DISTANCE_PER_STEP = 1;
/** Enemy collision is checked between steps, so a step stays shorter than a one-cell wall. */
const ENEMY_MAX_DISTANCE_PER_STEP = 0.5;

export interface GameLoop {
  stop: () => void;
}

export function createGameState(): GameState {
  const grid = createGrid(GRID_COLUMNS, GRID_ROWS, Cell.Empty);
  initializeBorder(grid);

  return {
    grid,
    paused: false,
    lives: STARTING_LIVES,
    capturedPercent: interiorCapturedPercent(grid),
    gameOver: false,
    player: createPlayer(),
    enemy: createEnemy(),
  };
}

export function resetGame(state: GameState): void {
  const fresh = createGameState();
  state.grid = fresh.grid;
  state.player = fresh.player;
  state.enemy = fresh.enemy;
  state.paused = false;
  state.lives = fresh.lives;
  state.capturedPercent = fresh.capturedPercent;
  state.gameOver = false;
}

/**
 * Milestone 2 simulation: trail closure, iterative area capture, and hit resets.
 * Level progression, scoring persistence, and audio are intentionally omitted.
 */
export function advanceGame(state: GameState, direction: Direction | null, dt: number): void {
  if (state.paused || state.gameOver) return;
  if (detectHit(state)) {
    applyHit(state);
    return;
  }

  const step = clampDelta(dt);
  advancePlayer(state, direction, step);
  if (state.gameOver) return;
  if (detectHit(state)) {
    applyHit(state);
    return;
  }

  advanceEnemy(state, step);
  if (detectHit(state)) applyHit(state);
}

export function startGameLoop(options: {
  state: GameState;
  sampleInput: () => InputSnapshot;
  render: (state: GameState) => void;
}): GameLoop {
  const { state, sampleInput, render } = options;
  let frameId = 0;
  let lastTimestamp = 0;
  let hasTimestamp = false;
  let accumulator = 0;
  let stopped = false;

  const tick = (timestamp: number): void => {
    if (stopped) return;
    if (!hasTimestamp) {
      lastTimestamp = timestamp;
      hasTimestamp = true;
    }

    const frameSeconds = clampDelta((timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;
    accumulator += frameSeconds;

    const input = sampleInput();
    if (input.reset) resetGame(state);
    else if (input.togglePause) state.paused = !state.paused;

    let substeps = 0;
    while (accumulator >= FIXED_STEP_SECONDS && substeps < MAX_SUBSTEPS) {
      advanceGame(state, input.direction, FIXED_STEP_SECONDS);
      accumulator -= FIXED_STEP_SECONDS;
      substeps += 1;
    }
    if (substeps >= MAX_SUBSTEPS) accumulator = 0;

    render(state);
    frameId = requestAnimationFrame(tick);
  };

  frameId = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frameId);
    },
  };
}

function createPlayer(): GameState['player'] {
  return {
    x: Math.floor(GRID_COLUMNS / 2),
    y: GRID_ROWS - 1,
    direction: null,
    moveProgress: 0,
  };
}

function createEnemy(): GameState['enemy'] {
  return {
    x: Math.floor(GRID_COLUMNS / 2) + 0.5,
    y: Math.floor(GRID_ROWS / 2) + 0.5,
    vx: ENEMY_SPEED_X,
    vy: ENEMY_SPEED_Y,
  };
}

function clampDelta(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, MAX_FRAME_SECONDS);
}

function advancePlayer(state: GameState, direction: Direction | null, dt: number): void {
  const player = state.player;
  if (direction === null) {
    player.direction = null;
    player.moveProgress = 0;
    return;
  }

  if (player.direction !== direction) {
    player.direction = direction;
    // Turn immediately so the finer grid still feels responsive.
    player.moveProgress = 1;
    tryPlayerStep(state, direction);
    return;
  }

  const maxSteps = stepsForDistance(maxPlayerSpeed() * dt, PLAYER_MAX_DISTANCE_PER_STEP);
  let budget = dt;
  let steps = 0;
  while (steps < maxSteps && budget > 0) {
    const speed = playerSpeedForNextCell(state, direction);
    if (player.moveProgress < 1) {
      const secondsToStep = (1 - player.moveProgress) / speed;
      if (secondsToStep > budget) {
        player.moveProgress += budget * speed;
        return;
      }
      budget -= secondsToStep;
      player.moveProgress = 1;
    }

    player.moveProgress = 0;
    if (!tryPlayerStep(state, direction)) return;
    steps += 1;
  }
}

function tryPlayerStep(state: GameState, direction: Direction): boolean {
  const livesBefore = state.lives;
  const moved = movePlayer(state, direction);
  if (!moved || state.gameOver || state.lives !== livesBefore) {
    state.player.moveProgress = 0;
    return false;
  }
  return true;
}

/** Empty cells use the reduced speed. Captured cells, including the initial border, use normal speed. */
function playerSpeedForNextCell(state: GameState, direction: Direction): number {
  const next = neighbor(state.player.x, state.player.y, direction);
  const rows = state.grid.length;
  const columns = state.grid[0]?.length ?? 0;
  if (!inBounds(columns, rows, next.x, next.y)) return PLAYER_CELLS_PER_SECOND;
  if (getCell(state.grid, next.x, next.y) === Cell.Empty) return emptyPlayerSpeed();
  return PLAYER_CELLS_PER_SECOND;
}

function emptyPlayerSpeed(): number {
  const reduction = Math.min(0.99, Math.max(0, EMPTY_SPEED_REDUCTION_PERCENT / 100));
  return PLAYER_CELLS_PER_SECOND * (1 - reduction);
}

function maxPlayerSpeed(): number {
  return Math.max(PLAYER_CELLS_PER_SECOND, emptyPlayerSpeed());
}

/** Advances one cell only after checking that destination. A one-cell step cannot tunnel. */
function movePlayer(state: GameState, direction: Direction): boolean {
  const next = neighbor(state.player.x, state.player.y, direction);
  const rows = state.grid.length;
  const columns = state.grid[0]?.length ?? 0;
  if (!inBounds(columns, rows, next.x, next.y)) return false;

  const destination = getCell(state.grid, next.x, next.y);
  if (destination === Cell.Trail) {
    applyHit(state);
    return false;
  }

  const current = getCell(state.grid, state.player.x, state.player.y);
  if (current === Cell.Empty) {
    setCell(state.grid, state.player.x, state.player.y, Cell.Trail);
  }

  state.player.x = next.x;
  state.player.y = next.y;

  if (destination === Cell.Captured && hasTrail(state.grid)) {
    closeTrail(state);
  }
  return true;
}

function closeTrail(state: GameState): void {
  convertTrailToCaptured(state.grid);
  const seeds = seedCellsForEnemy(state.grid, state.enemy.x, state.enemy.y);
  captureFromSeeds(state.grid, seeds);
  state.capturedPercent = interiorCapturedPercent(state.grid);
}

function applyHit(state: GameState): void {
  clearTrail(state.grid);
  state.lives -= 1;
  state.player = createPlayer();
  state.capturedPercent = interiorCapturedPercent(state.grid);
  if (state.lives <= 0) {
    state.lives = 0;
    state.gameOver = true;
  }
}

function detectHit(state: GameState): boolean {
  if (getCell(state.grid, state.player.x, state.player.y) === Cell.Trail) return true;
  return enemyHitsPlayer(state) || enemyHitsTrail(state);
}

/**
 * Enemy contact uses the drawn radii.
 * Trail painting and capture still use the single cell the player occupies.
 */
function enemyHitsPlayer(state: GameState): boolean {
  const { enemy, player } = state;
  const dx = enemy.x - (player.x + 0.5);
  const dy = enemy.y - (player.y + 0.5);
  const reach = ENEMY_RADIUS + PLAYER_VISUAL_RADIUS;
  return dx * dx + dy * dy <= reach * reach;
}

function enemyHitsTrail(state: GameState): boolean {
  const { enemy, grid } = state;
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  const minX = Math.floor(enemy.x - ENEMY_RADIUS);
  const maxX = Math.floor(enemy.x + ENEMY_RADIUS);
  const minY = Math.floor(enemy.y - ENEMY_RADIUS);
  const maxY = Math.floor(enemy.y + ENEMY_RADIUS);

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (!inBounds(columns, rows, x, y)) continue;
      if (getCell(grid, x, y) !== Cell.Trail) continue;
      if (circleOverlapsCell(enemy.x, enemy.y, ENEMY_RADIUS, x, y)) return true;
    }
  }
  return false;
}

function circleOverlapsCell(cx: number, cy: number, radius: number, cellX: number, cellY: number): boolean {
  const closestX = clamp(cx, cellX, cellX + 1);
  const closestY = clamp(cy, cellY, cellY + 1);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function advanceEnemy(state: GameState, dt: number): void {
  if (dt <= 0) return;
  const enemy = state.enemy;
  const speed = Math.hypot(enemy.vx, enemy.vy);
  const steps = stepsForDistance(speed * dt, ENEMY_MAX_DISTANCE_PER_STEP);
  const slice = dt / steps;

  for (let step = 0; step < steps; step += 1) {
    const nextX = enemy.x + enemy.vx * slice;
    if (circleHitsCaptured(state.grid, nextX, enemy.y, ENEMY_RADIUS)) {
      enemy.vx = -enemy.vx;
    } else {
      enemy.x = nextX;
    }

    const nextY = enemy.y + enemy.vy * slice;
    if (circleHitsCaptured(state.grid, enemy.x, nextY, ENEMY_RADIUS)) {
      enemy.vy = -enemy.vy;
    } else {
      enemy.y = nextY;
    }
  }
}

/** Step count follows the distance traveled this tick, so a higher speed takes more steps. */
function stepsForDistance(distance: number, maxDistancePerStep: number): number {
  if (!(distance > 0) || !(maxDistancePerStep > 0)) return 1;
  return Math.max(1, Math.ceil(distance / maxDistancePerStep));
}

function circleHitsCaptured(grid: Cell[][], x: number, y: number, radius: number): boolean {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  if (x - radius < 0 || y - radius < 0 || x + radius > columns || y + radius > rows) return true;

  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let cellY = minY; cellY <= maxY; cellY += 1) {
    for (let cellX = minX; cellX <= maxX; cellX += 1) {
      if (!inBounds(columns, rows, cellX, cellY)) return true;
      if (getCell(grid, cellX, cellY) !== Cell.Captured) continue;
      if (circleOverlapsCell(x, y, radius, cellX, cellY)) return true;
    }
  }
  return false;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
