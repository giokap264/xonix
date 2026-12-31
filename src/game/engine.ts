import {
  captureFromSeeds,
  clearTrail,
  convertTrailToCaptured,
  createGrid,
  getCell,
  inBounds,
  initializeBorder,
  interiorCapturedPercent,
  neighbor,
  seedCellsForEnemy,
  setCell,
} from './grid';
import { FIRST_LEVEL, LAST_LEVEL, getLevelConfig, getTargetCapturePercentage } from './levels';
import {
  BACKGROUND_IDS,
  BORDER_THICKNESS,
  Cell,
  CAPTURED_ENEMY_COUNT,
  EMPTY_SPEED_REDUCTION_PERCENT,
  ENEMY_COUNT,
  ENEMY_RADIUS,
  ENEMY_SPEED_X,
  ENEMY_SPEED_Y,
  GRID_COLUMNS,
  GRID_ROWS,
  CAPTURE_POPUP_SECONDS,
  LEVEL_COMPLETE_SECONDS,
  PLAYER_CELLS_PER_SECOND,
  PLAYER_SHIELD_SECONDS,
  PLAYER_VISUAL_RADIUS,
  STARTING_LIVES,
  type BackgroundId,
  type Direction,
  type EnemyKind,
  type GameMode,
  type GameState,
  type InputSnapshot,
  type RandomSource,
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

/** `random` only picks backgrounds. Enemy placement and movement never use it. */
export function createGameState(mode: GameMode, random: RandomSource): GameState {
  return {
    ...createRound(mode, FIRST_LEVEL, null, random),
    mode,
    gridRevision: 1,
    outlineRevision: 1,
    paused: false,
    pausedBeforeMenuPanel: false,
    menuPanelOpen: false,
  };
}

/** Restarts the current mode from the beginning. Adventure goes back to level 1. */
export function resetGame(state: GameState, random: RandomSource): void {
  startRound(state, FIRST_LEVEL, random);
  state.paused = false;
  state.pausedBeforeMenuPanel = false;
  state.menuPanelOpen = false;
}

function startRound(state: GameState, level: number, random: RandomSource): void {
  Object.assign(state, createRound(state.mode, level, state.backgroundId, random));
  state.gridRevision += 1;
  state.outlineRevision += 1;
}

/** Every field that starts over with a new round. Revisions and pause flags live outside a round. */
type RoundState = Omit<
  GameState,
  'mode' | 'gridRevision' | 'outlineRevision' | 'paused' | 'pausedBeforeMenuPanel' | 'menuPanelOpen'
>;

function createRound(
  mode: GameMode,
  level: number,
  previousBackgroundId: BackgroundId | null,
  random: RandomSource,
): RoundState {
  const grid = createGrid(GRID_COLUMNS, GRID_ROWS, Cell.Empty);
  initializeBorder(grid);
  const config = mode === 'adventure' ? getLevelConfig(level) : null;

  return {
    currentLevel: level,
    targetCapturePct: config ? getTargetCapturePercentage(config.emptyEnemies) : null,
    backgroundId: config ? pickBackgroundId(previousBackgroundId, random) : null,
    levelCompleteSeconds: 0,
    victory: false,
    playerShieldSeconds: PLAYER_SHIELD_SECONDS,
    playSeconds: 0,
    capturePopup: null,
    grid,
    dirtyCells: [],
    trailCount: 0,
    trailDirections: new Uint8Array(GRID_COLUMNS * GRID_ROWS),
    lives: STARTING_LIVES,
    capturedPercent: interiorCapturedPercent(grid),
    gameOver: false,
    player: createPlayer(),
    enemies: config
      ? createEnemies(config.emptyEnemies, config.capturedEnemies)
      : createEnemies(ENEMY_COUNT, CAPTURED_ENEMY_COUNT),
  };
}

/** Picks a random background, skipping the previous one whenever there is another choice. */
export function pickBackgroundId(previous: BackgroundId | null, random: RandomSource): BackgroundId {
  const others = BACKGROUND_IDS.filter((id) => id !== previous);
  const pool = others.length > 0 ? others : BACKGROUND_IDS;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index] ?? BACKGROUND_IDS[0];
}

function toggleMenuPanel(state: GameState): void {
  if (state.menuPanelOpen) {
    state.menuPanelOpen = false;
    state.paused = state.pausedBeforeMenuPanel;
    return;
  }
  state.pausedBeforeMenuPanel = state.paused;
  state.menuPanelOpen = true;
  state.paused = true;
}

/**
 * One simulation step: trail closure, area capture, hit resets, and Adventure level progression.
 * Scoring persistence and audio are intentionally omitted.
 */
export function advanceGame(
  state: GameState,
  direction: Direction | null,
  dt: number,
  random: RandomSource,
): void {
  if (state.paused || state.gameOver || state.victory) return;
  const step = clampDelta(dt);
  if (state.levelCompleteSeconds > 0) {
    ageCapturePopup(state, step);
    state.levelCompleteSeconds = Math.max(0, state.levelCompleteSeconds - step);
    if (state.levelCompleteSeconds === 0) startRound(state, state.currentLevel + 1, random);
    return;
  }

  state.playSeconds += step;
  state.playerShieldSeconds = Math.max(0, state.playerShieldSeconds - step);
  ageCapturePopup(state, step);
  if (detectHit(state)) {
    applyHit(state);
    return;
  }

  advancePlayer(state, direction, step);
  if (isRoundOver(state)) return;
  if (detectHit(state)) {
    applyHit(state);
    return;
  }

  advanceEnemies(state, step);
  if (detectHit(state)) applyHit(state);
}

/** True when play has stopped for a game over, a cleared level, or the final victory. */
function isRoundOver(state: GameState): boolean {
  return state.gameOver || state.victory || state.levelCompleteSeconds > 0;
}

export function startGameLoop(options: {
  state: GameState;
  random: RandomSource;
  sampleInput: () => InputSnapshot;
  render: (state: GameState, alpha: number) => void;
}): GameLoop {
  const { state, random, sampleInput, render } = options;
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
    if (input.reset) resetGame(state, random);
    else if (input.toggleMenuPanel) toggleMenuPanel(state);
    else if (input.togglePause && !state.menuPanelOpen) state.paused = !state.paused;
    // Adventure enemy counts come from the level, so the keys only work in Classic.
    if (state.mode === 'classic' && !state.gameOver) {
      adjustEnemyCount(state, 'empty', input.emptyEnemyDelta);
      adjustEnemyCount(state, 'captured', input.capturedEnemyDelta);
    }

    let substeps = 0;
    while (accumulator >= FIXED_STEP_SECONDS && substeps < MAX_SUBSTEPS) {
      captureRenderPose(state);
      advanceGame(state, input.direction, FIXED_STEP_SECONDS, random);
      accumulator -= FIXED_STEP_SECONDS;
      substeps += 1;
    }
    if (substeps >= MAX_SUBSTEPS) accumulator = 0;

    const alpha = state.paused || isRoundOver(state) ? 1 : accumulator / FIXED_STEP_SECONDS;
    render(state, alpha);
    state.dirtyCells.length = 0;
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
  const x = Math.floor(GRID_COLUMNS / 2);
  const y = GRID_ROWS - 1;
  return {
    x,
    y,
    direction: null,
    moveProgress: 0,
    prevX: x,
    prevY: y,
    prevDirection: null,
    prevMoveProgress: 0,
  };
}

/**
 * Empty enemies spread across the middle of the field.
 * Captured enemies spread along the top border, on the opposite side from the player start.
 */
function createEnemies(requestedEmpty: number, requestedCaptured: number): GameState['enemies'] {
  const enemies: GameState['enemies'] = [];
  const emptyCount = Math.max(1, Math.floor(requestedEmpty));
  const margin = BORDER_THICKNESS + ENEMY_RADIUS + 2;
  const left = margin;
  const right = GRID_COLUMNS - margin;
  const top = margin;
  const bottom = GRID_ROWS - margin;

  for (let index = 0; index < emptyCount; index += 1) {
    const slot = emptyCount === 1 ? 0.5 : index / (emptyCount - 1);
    const x = left + (right - left) * slot;
    const y = top + (bottom - top) * (index % 2 === 0 ? 0.35 : 0.65);
    // Each pair heads a different way, so larger groups do not move as one block.
    const pair = Math.floor(index / 2);
    const vx = pair % 2 === 0 ? ENEMY_SPEED_X : -ENEMY_SPEED_X;
    const vy = pair % 4 < 2 ? ENEMY_SPEED_Y : -ENEMY_SPEED_Y;
    enemies.push(createEnemy(x, y, vx, vy, 'empty'));
  }

  const capturedCount = Math.max(0, Math.floor(requestedCaptured));
  const inset = ENEMY_RADIUS + 1;
  const capturedLeft = inset;
  const capturedRight = GRID_COLUMNS - inset;
  const capturedY = inset;
  for (let index = 0; index < capturedCount; index += 1) {
    const slot = capturedCount === 1 ? 0.5 : index / (capturedCount - 1);
    const x = capturedLeft + (capturedRight - capturedLeft) * slot;
    const vx = index % 2 === 0 ? ENEMY_SPEED_X : -ENEMY_SPEED_X;
    const vy = index % 2 === 0 ? -ENEMY_SPEED_Y : ENEMY_SPEED_Y;
    enemies.push(createEnemy(x, capturedY, vx, vy, 'captured'));
  }
  return enemies;
}

function adjustEnemyCount(state: GameState, kind: EnemyKind, delta: number): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const steps = Math.trunc(delta);
  if (steps > 0) {
    for (let index = 0; index < steps; index += 1) addEnemy(state, kind);
    return;
  }
  for (let index = 0; index < -steps; index += 1) removeEnemy(state, kind);
}

function addEnemy(state: GameState, kind: EnemyKind): void {
  const spawn = findEnemySpawn(state, kind);
  if (!spawn) return;
  const count = state.enemies.filter((enemy) => enemy.kind === kind).length;
  const vx = count % 2 === 0 ? ENEMY_SPEED_X : -ENEMY_SPEED_X;
  const vy = count % 2 === 0 ? ENEMY_SPEED_Y : -ENEMY_SPEED_Y;
  state.enemies.push(createEnemy(spawn.x, spawn.y, vx, vy, kind));
}

function removeEnemy(state: GameState, kind: EnemyKind): void {
  for (let index = state.enemies.length - 1; index >= 0; index -= 1) {
    if (state.enemies[index]?.kind === kind) {
      state.enemies.splice(index, 1);
      return;
    }
  }
}

function findEnemySpawn(state: GameState, kind: EnemyKind): { x: number; y: number } | null {
  const columns = state.grid[0]?.length ?? 0;
  const rows = state.grid.length;
  if (columns === 0 || rows === 0) return null;

  const count = state.enemies.filter((enemy) => enemy.kind === kind).length;
  for (let attempt = 0; attempt < 48; attempt += 1) {
    const point = kind === 'captured'
      ? capturedSpawnCandidate(columns, rows, count + attempt)
      : emptySpawnCandidate(columns, rows, count + attempt);
    if (circleBlocked(state.grid, point.x, point.y, ENEMY_RADIUS, kind)) continue;
    if (spawnHitsPlayer(state, point.x, point.y)) continue;
    return point;
  }
  return null;
}

function emptySpawnCandidate(columns: number, rows: number, index: number): { x: number; y: number } {
  const margin = BORDER_THICKNESS + ENEMY_RADIUS + 2;
  const width = Math.max(1, columns - margin * 2);
  const height = Math.max(1, rows - margin * 2);
  return {
    x: margin + ((index * 97) % width) + 0.5,
    y: margin + ((index * 53) % height) + 0.5,
  };
}

function capturedSpawnCandidate(columns: number, rows: number, index: number): { x: number; y: number } {
  const inset = ENEMY_RADIUS + 1;
  const horizontal = Math.max(1, columns - inset * 2);
  const vertical = Math.max(1, rows - inset * 2);
  switch (index % 4) {
    case 1:
      return { x: inset + ((index * 67) % horizontal) + 0.5, y: rows - inset };
    case 2:
      return { x: inset, y: inset + ((index * 67) % vertical) + 0.5 };
    case 3:
      return { x: columns - inset, y: inset + ((index * 67) % vertical) + 0.5 };
    default:
      return { x: inset + ((index * 67) % horizontal) + 0.5, y: inset };
  }
}

function spawnHitsPlayer(state: GameState, x: number, y: number): boolean {
  const reach = ENEMY_RADIUS + PLAYER_VISUAL_RADIUS;
  const dx = x - (state.player.x + 0.5);
  const dy = y - (state.player.y + 0.5);
  return dx * dx + dy * dy <= reach * reach;
}

function createEnemy(
  x: number,
  y: number,
  vx: number,
  vy: number,
  kind: EnemyKind,
): GameState['enemies'][number] {
  return {
    x,
    y,
    vx,
    vy,
    kind,
    prevX: x,
    prevY: y,
  };
}

function isReverseTrailStep(state: GameState, x: number, y: number, direction: Direction): boolean {
  const columns = state.grid[0]?.length ?? 0;
  const drawn = decodeDirection(state.trailDirections[y * columns + x] ?? 0);
  return drawn !== null && direction === oppositeDirection(drawn);
}

function oppositeDirection(direction: Direction): Direction {
  switch (direction) {
    case 'up':
      return 'down';
    case 'down':
      return 'up';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
    default:
      return unexpectedDirection(direction);
  }
}

function unexpectedDirection(direction: never): Direction {
  throw new Error(`Unknown direction: ${String(direction)}`);
}

/** Steps back onto the trail and clears that cell, so the Hero can retrace without dying. */
function eraseTrailStep(state: GameState, x: number, y: number): void {
  const columns = state.grid[0]?.length ?? 0;
  setCell(state.grid, x, y, Cell.Empty);
  state.trailDirections[y * columns + x] = 0;
  state.dirtyCells.push(y * columns + x);
  state.trailCount = Math.max(0, state.trailCount - 1);
  state.gridRevision += 1;
  state.player.x = x;
  state.player.y = y;
}

function markTrailCell(state: GameState, x: number, y: number, direction: Direction): void {
  const columns = state.grid[0]?.length ?? 0;
  state.trailDirections[y * columns + x] = encodeDirection(direction);
  state.dirtyCells.push(y * columns + x);
  state.trailCount += 1;
  state.gridRevision += 1;
}

function encodeDirection(direction: Direction): number {
  switch (direction) {
    case 'up':
      return 1;
    case 'down':
      return 2;
    case 'left':
      return 3;
    case 'right':
      return 4;
    default:
      throw new Error(`Unknown direction: ${String(direction)}`);
  }
}

function decodeDirection(code: number): Direction | null {
  switch (code) {
    case 1:
      return 'up';
    case 2:
      return 'down';
    case 3:
      return 'left';
    case 4:
      return 'right';
    default:
      return null;
  }
}

function captureRenderPose(state: GameState): void {
  const player = state.player;
  player.prevX = player.x;
  player.prevY = player.y;
  player.prevDirection = player.direction;
  player.prevMoveProgress = player.moveProgress;
  for (const enemy of state.enemies) {
    enemy.prevX = enemy.x;
    enemy.prevY = enemy.y;
  }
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
  if (!moved || isRoundOver(state) || state.lives !== livesBefore) {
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
    // Reversing along the trail rubs that cell out. Hitting it from the side still costs a life.
    if (isReverseTrailStep(state, next.x, next.y, direction)) {
      eraseTrailStep(state, next.x, next.y);
      return true;
    }
    applyHit(state);
    return false;
  }

  const current = getCell(state.grid, state.player.x, state.player.y);
  if (current === Cell.Empty) {
    setCell(state.grid, state.player.x, state.player.y, Cell.Trail);
    markTrailCell(state, state.player.x, state.player.y, direction);
  }

  state.player.x = next.x;
  state.player.y = next.y;

  if (destination === Cell.Captured && state.trailCount > 0) {
    // Closing over an enemy that touches the trail would wall that enemy in, so it counts as a hit.
    if (enemyHitsTrail(state)) {
      applyHit(state);
      return false;
    }
    closeTrail(state);
  }
  return true;
}

function closeTrail(state: GameState): void {
  state.trailDirections.fill(0);
  const before = state.capturedPercent;
  const columns = state.grid[0]?.length ?? 0;
  const claimed: number[] = [];
  const visit = (x: number, y: number): void => {
    claimed.push(y * columns + x);
  };
  convertTrailToCaptured(state.grid, visit);
  const seeds = state.enemies
    .filter((enemy) => enemy.kind === 'empty')
    .flatMap((enemy) => seedCellsForEnemy(state.grid, enemy.x, enemy.y));
  captureFromSeeds(state.grid, seeds, visit);
  state.capturedPercent = interiorCapturedPercent(state.grid);
  state.trailCount = 0;
  state.gridRevision += 1;
  state.outlineRevision += 1;
  const increment = state.capturedPercent - before;
  if (increment > 0 && claimed.length > 0) {
    const center = centerOfClaim(claimed, columns);
    state.capturePopup = {
      incrementPercent: increment,
      x: center.x,
      y: center.y,
      ageSeconds: 0,
    };
  }
  if (state.targetCapturePct !== null && state.capturedPercent >= state.targetCapturePct) {
    if (state.currentLevel < LAST_LEVEL) state.levelCompleteSeconds = LEVEL_COMPLETE_SECONDS;
    else state.victory = true;
  }
}

function ageCapturePopup(state: GameState, step: number): void {
  const popup = state.capturePopup;
  if (!popup) return;
  popup.ageSeconds += step;
  if (popup.ageSeconds >= CAPTURE_POPUP_SECONDS) state.capturePopup = null;
}

/**
 * Center of the newly captured cells.
 * A bent region can put the average outside the claim, so the nearest claimed cell is used then.
 */
function centerOfClaim(claimed: number[], columns: number): { x: number; y: number } {
  let sumX = 0;
  let sumY = 0;
  for (const packed of claimed) {
    sumX += packed % columns;
    sumY += Math.floor(packed / columns);
  }
  const meanX = sumX / claimed.length;
  const meanY = sumY / claimed.length;
  const cellX = Math.floor(meanX);
  const cellY = Math.floor(meanY);
  if (claimed.includes(cellY * columns + cellX)) {
    return { x: meanX + 0.5, y: meanY + 0.5 };
  }

  let best = claimed[0] ?? 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const packed of claimed) {
    const dx = (packed % columns) - meanX;
    const dy = Math.floor(packed / columns) - meanY;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = packed;
    }
  }
  return { x: (best % columns) + 0.5, y: Math.floor(best / columns) + 0.5 };
}

function applyHit(state: GameState): void {
  clearTrail(state.grid);
  state.trailDirections.fill(0);
  state.capturePopup = null;
  state.trailCount = 0;
  state.gridRevision += 1;
  state.outlineRevision += 1;
  state.lives -= 1;
  state.player = createPlayer();
  state.playerShieldSeconds = PLAYER_SHIELD_SECONDS;
  state.capturedPercent = interiorCapturedPercent(state.grid);
  if (state.lives <= 0) {
    state.lives = 0;
    state.gameOver = true;
  }
}

function detectHit(state: GameState): boolean {
  if (getCell(state.grid, state.player.x, state.player.y) === Cell.Trail) return true;
  if (state.playerShieldSeconds <= 0 && enemyHitsPlayer(state)) return true;
  return enemyHitsTrail(state);
}

/**
 * Enemy contact uses the drawn radii.
 * Trail painting and capture still use the single cell the player occupies.
 */
function enemyHitsPlayer(state: GameState): boolean {
  const { player } = state;
  const reach = ENEMY_RADIUS + PLAYER_VISUAL_RADIUS;
  // On Captured land the diamond can overhang into Empty. Empty enemies still cannot take a life there.
  const safeFromEmpty = getCell(state.grid, player.x, player.y) === Cell.Captured;
  return state.enemies.some((enemy) => {
    if (safeFromEmpty && enemy.kind === 'empty') return false;
    const dx = enemy.x - (player.x + 0.5);
    const dy = enemy.y - (player.y + 0.5);
    return dx * dx + dy * dy <= reach * reach;
  });
}

function enemyHitsTrail(state: GameState): boolean {
  return state.enemies.some((enemy) => enemyCircleHitsTrail(state.grid, enemy));
}

function enemyCircleHitsTrail(grid: Cell[][], enemy: GameState['enemies'][number]): boolean {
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

function advanceEnemies(state: GameState, dt: number): void {
  if (dt <= 0) return;
  for (const enemy of state.enemies) {
    advanceEnemy(state.grid, enemy, dt);
  }
}

function advanceEnemy(grid: Cell[][], enemy: GameState['enemies'][number], dt: number): void {
  const speed = Math.hypot(enemy.vx, enemy.vy);
  const steps = stepsForDistance(speed * dt, ENEMY_MAX_DISTANCE_PER_STEP);
  const slice = dt / steps;

  for (let step = 0; step < steps; step += 1) {
    const nextX = enemy.x + enemy.vx * slice;
    if (circleBlocked(grid, nextX, enemy.y, ENEMY_RADIUS, enemy.kind)) {
      enemy.vx = -enemy.vx;
    } else {
      enemy.x = nextX;
    }

    const nextY = enemy.y + enemy.vy * slice;
    if (circleBlocked(grid, enemy.x, nextY, ENEMY_RADIUS, enemy.kind)) {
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

function circleBlocked(
  grid: Cell[][],
  x: number,
  y: number,
  radius: number,
  kind: EnemyKind,
): boolean {
  return kind === 'captured'
    ? circleLeavesCaptured(grid, x, y, radius)
    : circleHitsCaptured(grid, x, y, radius);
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

/** Captured-area enemies bounce off Empty cells, Trail cells, and the outer edge. */
function circleLeavesCaptured(grid: Cell[][], x: number, y: number, radius: number): boolean {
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
      if (getCell(grid, cellX, cellY) === Cell.Captured) continue;
      if (circleOverlapsCell(x, y, radius, cellX, cellY)) return true;
    }
  }
  return false;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
