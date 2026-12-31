import { FIRST_LEVEL, LAST_LEVEL } from './levels';
import type { BackgroundId, Direction, GameState } from './types';
import { CAPTURE_POPUP_SECONDS, Cell, ENEMY_RADIUS, PLAYER_VISUAL_RADIUS } from './types';
import type { Translator } from '../i18n';

const HUD_HEIGHT = 90;
const FIELD_PADDING = 12;

const COLOR_PAGE = '#0e1219';
const COLOR_TRAIL = '#e6b325';
const COLOR_PLAYER = '#f4f7fb';
const COLOR_ENEMY = '#ff4d6d';
const COLOR_CAPTURED_ENEMY = '#39ff14';
const COLOR_HUD = '#d7e0f2';
const COLOR_HUD_MUTED = '#93a0b8';
const COLOR_TERRITORY_EDGE = '#ffffff';

/** The diamond blinks between full and dimmed while protected, and while it is in the Empty area. */
const HERO_BLINKS_PER_SECOND = 5;
const HERO_DIM_ALPHA = 0.3;
/** The gain zooms in during the first part of its life, then fades out. */
const POPUP_ZOOM_SECONDS = 0.28;
const POPUP_FADE_START = 0.4;

export interface Renderer {
  resize: (cssWidth: number, cssHeight: number, devicePixelRatio: number) => void;
  draw: (state: GameState, t: Translator, alpha?: number) => void;
}

/** `backgroundUrl` is the Classic picture. Adventure passes null and paints `state.backgroundId`. */
export function createRenderer(canvas: HTMLCanvasElement, backgroundUrl: string | null): Renderer {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is unavailable');
  }

  if (backgroundUrl !== null) loadBackground(backgroundUrl);

  let width = 0;
  let height = 0;

  return {
    resize(cssWidth: number, cssHeight: number, devicePixelRatio: number) {
      const safeRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
      width = Math.max(0, cssWidth);
      height = Math.max(0, cssHeight);
      const bufferWidth = Math.max(1, Math.round(width * safeRatio));
      const bufferHeight = Math.max(1, Math.round(height * safeRatio));
      if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
        canvas.width = bufferWidth;
        canvas.height = bufferHeight;
      }
      const scaleX = width > 0 ? bufferWidth / width : safeRatio;
      const scaleY = height > 0 ? bufferHeight / height : safeRatio;
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    },

    draw(state: GameState, t: Translator, alpha = 1) {
      if (width <= 0 || height <= 0) return;

      context.fillStyle = COLOR_PAGE;
      context.fillRect(0, 0, width, height);
      drawHud(context, t, state, width);

      const layout = fieldLayout(state, width, height);
      if (!layout) return;
      drawField(context, state, layout, alpha);
      if (state.menuPanelOpen) drawMenuPanel(context, t, state, layout);
      else if (state.gameOver) {
        const detail = state.mode === 'adventure' ? t('adventure.gameOverHint', { level: FIRST_LEVEL }) : '';
        drawStatusOverlay(context, t('hud.statusGameOver'), layout, detail);
      } else if (state.victory) {
        drawStatusOverlay(context, t('adventure.victory'), layout, t('adventure.victoryHint', { total: LAST_LEVEL }));
      } else if (state.paused) drawStatusOverlay(context, t('hud.statusPaused'), layout);
      else if (state.levelCompleteSeconds > 0) {
        drawStatusOverlay(
          context,
          t('adventure.levelComplete', { level: state.currentLevel }),
          layout,
          t('adventure.nextLevel', { level: state.currentLevel + 1 }),
        );
      }
      if (!state.menuPanelOpen) drawCapturePopup(context, t, state, layout);
    },
  };
}

interface FieldLayout {
  originX: number;
  originY: number;
  cellSize: number;
  fieldWidth: number;
  fieldHeight: number;
  columns: number;
  rows: number;
}

function fieldLayout(state: GameState, width: number, height: number): FieldLayout | null {
  const rows = state.grid.length;
  const columns = state.grid[0]?.length ?? 0;
  if (columns === 0 || rows === 0) return null;

  const availableWidth = Math.max(0, width - FIELD_PADDING * 2);
  const availableHeight = Math.max(0, height - HUD_HEIGHT - FIELD_PADDING);
  const cellSize = Math.min(availableWidth / columns, availableHeight / rows);
  if (!(cellSize > 0)) return null;
  const fieldWidth = cellSize * columns;
  const fieldHeight = cellSize * rows;

  return {
    originX: Math.floor((width - fieldWidth) / 2),
    originY: HUD_HEIGHT + Math.floor((height - HUD_HEIGHT - fieldHeight) / 2),
    cellSize,
    fieldWidth,
    fieldHeight,
    columns,
    rows,
  };
}

function drawHud(
  context: CanvasRenderingContext2D,
  t: Translator,
  state: GameState,
  width: number,
): void {
  context.textBaseline = 'top';
  context.textAlign = 'left';
  context.fillStyle = COLOR_HUD;
  context.font = '600 18px system-ui, sans-serif';
  context.fillText(t('hud.title'), 16, 10);

  const adventure = state.mode === 'adventure';
  const captured =
    state.targetCapturePct === null
      ? t('hud.captured', { percent: Math.round(state.capturedPercent) })
      : t('adventure.captured', {
          percent: formatPercent(state.capturedPercent),
          target: formatPercent(state.targetCapturePct),
        });
  const metrics = `${captured}    ${t('hud.lives', { count: state.lives })}`;
  const columnWidth = Math.max(0, (width - 48) / 2);
  context.fillStyle = COLOR_HUD_MUTED;
  const metricsWidth = fillFittingText(context, metrics, width - 16, 34, columnWidth, 14, 'right');
  const controlsWidth = Math.max(0, width - 48 - metricsWidth);
  fillFittingText(context, t(adventure ? 'adventure.controls' : 'hud.controls'), 16, 34, controlsWidth, 14, 'left');
  if (adventure) {
    const level = t('adventure.level', { level: state.currentLevel, total: LAST_LEVEL });
    fillFittingText(context, level, width - 16, 52, columnWidth, 14, 'right');
  } else {
    fillFittingText(context, t('hud.enemyControls'), 16, 52, Math.max(0, width - 32), 14, 'left');
  }

  context.textAlign = 'right';
  context.fillStyle = COLOR_HUD;
  context.font = '600 16px system-ui, sans-serif';
  context.fillText(t(statusKey(state)), width - 16, 10);
}

/** One decimal, rounded down so the display never shows a target as reached too early. */
function formatPercent(percent: number): string {
  return (Math.floor(percent * 10 + 1e-9) / 10).toFixed(1);
}

function statusKey(state: GameState): string {
  if (state.gameOver) return 'hud.statusGameOver';
  if (state.victory) return 'adventure.statusVictory';
  if (state.paused) return 'hud.statusPaused';
  if (state.levelCompleteSeconds > 0) return 'adventure.statusLevelComplete';
  return 'hud.statusPlaying';
}

let fieldBuffer: HTMLCanvasElement | null = null;
let fieldContext: CanvasRenderingContext2D | null = null;
let fieldPixels: ImageData | null = null;
let fieldWords: Uint32Array | null = null;
let lastCells: Uint8Array | null = null;
let paintedRevision = -1;
let paintedOutlineRevision = -1;
let paintedBackgroundVersion = -1;
const trailCells: number[] = [];
const outlineVertical: number[] = [];
const outlineHorizontal: number[] = [];

function drawField(context: CanvasRenderingContext2D, state: GameState, layout: FieldLayout, alpha: number): void {
  const { originX, originY, cellSize, columns, rows, fieldWidth, fieldHeight } = layout;
  syncFieldCache(state, columns, rows);
  if (fieldBuffer) {
    context.imageSmoothingEnabled = true;
    context.drawImage(fieldBuffer, originX, originY, fieldWidth, fieldHeight);
  }

  // The simulation trail stays one cell wide. When the grid is scaled below one
  // screen pixel per cell, drawImage can skip that column or row, so the trail is
  // redrawn at a minimum of one screen pixel. Collision still uses the grid cell.
  drawVisibleTrail(context, layout);
  drawCapturedEmptyBorder(context, layout);

  const blend = Math.min(1, Math.max(0, alpha));
  const playerCenter = playerDrawCenter(state, blend);
  const playerRadius = Math.max(5, cellSize * PLAYER_VISUAL_RADIUS);
  // Pausing freezes the blink, so the diamond stays solid then.
  // Protection blink follows the shield countdown, so every respawn starts the same pattern.
  // Empty-area blink uses round time, because the shield is already at 0 then.
  const inEmpty = (state.grid[state.player.y]?.[state.player.x] ?? Cell.Captured) === Cell.Empty;
  const shielded = state.playerShieldSeconds > 0;
  const blinking = shielded || inEmpty;
  const blinkClock = shielded ? state.playerShieldSeconds : state.playSeconds;
  const dimmed =
    blinking && !state.paused && Math.floor(blinkClock * HERO_BLINKS_PER_SECOND * 2) % 2 === 1;
  context.globalAlpha = dimmed ? HERO_DIM_ALPHA : 1;
  drawDiamond(
    context,
    originX + playerCenter.x * cellSize,
    originY + playerCenter.y * cellSize,
    playerRadius,
  );
  context.globalAlpha = 1;

  for (const enemy of state.enemies) {
    const x = enemy.prevX + (enemy.x - enemy.prevX) * blend;
    const y = enemy.prevY + (enemy.y - enemy.prevY) * blend;
    context.fillStyle = enemy.kind === 'captured' ? COLOR_CAPTURED_ENEMY : COLOR_ENEMY;
    context.beginPath();
    context.arc(
      originX + x * cellSize,
      originY + y * cellSize,
      Math.max(5, cellSize * ENEMY_RADIUS),
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function drawCapturePopup(
  context: CanvasRenderingContext2D,
  t: Translator,
  state: GameState,
  layout: FieldLayout,
): void {
  const popup = state.capturePopup;
  if (!popup) return;

  const zoom = Math.min(1, popup.ageSeconds / POPUP_ZOOM_SECONDS);
  const eased = 1 - (1 - zoom) ** 3;
  const scale = 0.35 + 0.65 * eased;
  const life = popup.ageSeconds / CAPTURE_POPUP_SECONDS;
  const alpha = life <= POPUP_FADE_START ? 1 : Math.max(0, 1 - (life - POPUP_FADE_START) / (1 - POPUP_FADE_START));
  if (alpha <= 0) return;

  const text = t('hud.captureGain', { percent: formatGain(popup.incrementPercent) });
  const x = layout.originX + popup.x * layout.cellSize;
  const y = layout.originY + popup.y * layout.cellSize;

  context.save();
  context.globalAlpha = alpha;
  context.translate(x, y);
  context.scale(scale, scale);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '700 28px system-ui, sans-serif';
  context.lineWidth = 4;
  context.strokeStyle = 'rgba(8, 10, 16, 0.85)';
  context.strokeText(text, 0, 0);
  context.fillStyle = COLOR_TRAIL;
  context.fillText(text, 0, 0);
  context.restore();
}

/** One decimal, or two when one decimal would hide a gain smaller than 0.1. */
function formatGain(percent: number): string {
  const oneDecimal = Math.round(percent * 10) / 10;
  if (oneDecimal > 0) return oneDecimal.toFixed(1);
  return percent.toFixed(2);
}

/** White one-pixel edges wherever Captured territory, including the initial border, meets Empty. */
function drawCapturedEmptyBorder(context: CanvasRenderingContext2D, layout: FieldLayout): void {
  const { originX, originY, cellSize } = layout;
  context.save();
  context.strokeStyle = COLOR_TERRITORY_EDGE;
  context.lineWidth = 1;
  context.beginPath();

  for (let index = 0; index < outlineVertical.length; index += 3) {
    const x = outlineVertical[index] ?? 0;
    const y0 = outlineVertical[index + 1] ?? 0;
    const y1 = outlineVertical[index + 2] ?? 0;
    const px = originX + x * cellSize;
    context.moveTo(px, originY + y0 * cellSize);
    context.lineTo(px, originY + y1 * cellSize);
  }

  for (let index = 0; index < outlineHorizontal.length; index += 3) {
    const y = outlineHorizontal[index] ?? 0;
    const x0 = outlineHorizontal[index + 1] ?? 0;
    const x1 = outlineHorizontal[index + 2] ?? 0;
    const py = originY + y * cellSize;
    context.moveTo(originX + x0 * cellSize, py);
    context.lineTo(originX + x1 * cellSize, py);
  }

  context.stroke();
  context.restore();
}

function isCapturedEmptyPair(first: number, second: number): boolean {
  return (
    (first === Cell.Captured && second === Cell.Empty) ||
    (first === Cell.Empty && second === Cell.Captured)
  );
}

function rebuildOutline(grid: Cell[][], columns: number, rows: number): void {
  outlineVertical.length = 0;
  outlineHorizontal.length = 0;

  for (let x = 0; x < columns - 1; x += 1) {
    let runStart = -1;
    for (let y = 0; y <= rows; y += 1) {
      const left = grid[y]?.[x] ?? Cell.Empty;
      const right = grid[y]?.[x + 1] ?? Cell.Empty;
      const edge = y < rows && isCapturedEmptyPair(left, right);
      if (edge && runStart < 0) runStart = y;
      if (!edge && runStart >= 0) {
        outlineVertical.push(x + 1, runStart, y);
        runStart = -1;
      }
    }
  }

  for (let y = 0; y < rows - 1; y += 1) {
    const row = grid[y];
    const next = grid[y + 1];
    let runStart = -1;
    for (let x = 0; x <= columns; x += 1) {
      const edge = x < columns && isCapturedEmptyPair(row?.[x] ?? Cell.Empty, next?.[x] ?? Cell.Empty);
      if (edge && runStart < 0) runStart = x;
      if (!edge && runStart >= 0) {
        outlineHorizontal.push(y + 1, runStart, x);
        runStart = -1;
      }
    }
  }
}

/**
 * Visual interpolation only. Collision and trail rules use the simulated cell,
 * while the diamond is drawn larger than that cell so it stays wider than the trail.
 */
function playerDrawCenter(state: GameState, alpha: number): { x: number; y: number } {
  const player = state.player;
  const from = playerPoseCenter(player.prevX, player.prevY, player.prevDirection, player.prevMoveProgress);
  const to = playerPoseCenter(player.x, player.y, player.direction, player.moveProgress);
  return {
    x: from.x + (to.x - from.x) * alpha,
    y: from.y + (to.y - from.y) * alpha,
  };
}

function playerPoseCenter(
  cellX: number,
  cellY: number,
  direction: Direction | null,
  moveProgress: number,
): { x: number; y: number } {
  let x = cellX + 0.5;
  let y = cellY + 0.5;
  if (!direction || moveProgress <= 0 || moveProgress >= 1) {
    return { x, y };
  }

  const back = 1 - moveProgress;
  switch (direction) {
    case 'up':
      y += back;
      break;
    case 'down':
      y -= back;
      break;
    case 'left':
      x += back;
      break;
    case 'right':
      x -= back;
      break;
  }
  return { x, y };
}

function drawVisibleTrail(context: CanvasRenderingContext2D, layout: FieldLayout): void {
  const { originX, originY, cellSize } = layout;
  const size = Math.max(1, cellSize);
  const half = size / 2;
  context.fillStyle = COLOR_TRAIL;

  for (let index = 0; index < trailCells.length; index += 2) {
    const x = trailCells[index] ?? 0;
    const y = trailCells[index + 1] ?? 0;
    const cx = originX + (x + 0.5) * cellSize;
    const cy = originY + (y + 0.5) * cellSize;
    context.fillRect(cx - half, cy - half, size, size);
  }
}

function drawDiamond(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  context.fillStyle = COLOR_PLAYER;
  context.beginPath();
  context.moveTo(cx, cy - radius);
  context.lineTo(cx + radius, cy);
  context.lineTo(cx, cy + radius);
  context.lineTo(cx - radius, cy);
  context.closePath();
  context.fill();
}

function removeTrailCell(x: number, y: number): void {
  for (let index = 0; index < trailCells.length; index += 2) {
    if (trailCells[index] === x && trailCells[index + 1] === y) {
      trailCells.splice(index, 2);
      return;
    }
  }
}

function drawMenuPanel(
  context: CanvasRenderingContext2D,
  t: Translator,
  state: GameState,
  layout: FieldLayout,
): void {
  context.fillStyle = 'rgba(8, 10, 16, 0.62)';
  context.fillRect(layout.originX, layout.originY, layout.fieldWidth, layout.fieldHeight);

  const panelWidth = Math.min(420, layout.fieldWidth - 32);
  const panelHeight = Math.min(460, layout.fieldHeight - 24);
  const panelX = layout.originX + (layout.fieldWidth - panelWidth) / 2;
  const panelY = layout.originY + (layout.fieldHeight - panelHeight) / 2;

  context.fillStyle = '#151b27';
  context.strokeStyle = '#2a3548';
  context.lineWidth = 2;
  roundRect(context, panelX, panelY, panelWidth, panelHeight, 12);
  context.fill();
  context.stroke();

  context.fillStyle = COLOR_HUD;
  context.textAlign = 'center';
  context.textBaseline = 'top';
  fillFittingText(context, t('menuPanel.title'), panelX + panelWidth / 2, panelY + 16, panelWidth - 32, 22, 'center');

  context.fillStyle = COLOR_HUD_MUTED;
  const help =
    state.targetCapturePct === null
      ? [t('menuPanel.emptyHelp'), t('menuPanel.capturedHelp')]
      : [
          t('adventure.goal', { level: state.currentLevel, target: formatPercent(state.targetCapturePct) }),
          t('adventure.fixedEnemies'),
        ];
  help.forEach((line, index) => {
    fillFittingText(context, line, panelX + panelWidth / 2, panelY + 48 + index * 20, panelWidth - 32, 14, 'center');
  });

  const emptyCount = state.enemies.filter((enemy) => enemy.kind === 'empty').length;
  const capturedCount = state.enemies.filter((enemy) => enemy.kind === 'captured').length;
  const cardWidth = panelWidth - 40;
  const cardHeight = 78;
  const cardX = panelX + 20;
  drawEnemyCard(
    context,
    t('menuPanel.emptyEnemies'),
    emptyCount,
    COLOR_ENEMY,
    cardX,
    panelY + 100,
    cardWidth,
    cardHeight,
  );
  drawEnemyCard(
    context,
    t('menuPanel.capturedEnemies'),
    capturedCount,
    COLOR_CAPTURED_ENEMY,
    cardX,
    panelY + 190,
    cardWidth,
    cardHeight,
  );

  const heroSize = 110;
  const heroX = panelX + (panelWidth - heroSize) / 2;
  const heroY = panelY + 286;
  context.fillStyle = '#101722';
  context.strokeStyle = '#2a3548';
  context.lineWidth = 2;
  roundRect(context, heroX, heroY, heroSize, heroSize, 10);
  context.fill();
  context.stroke();
  context.fillStyle = COLOR_HUD;
  fillFittingText(context, t('menuPanel.hero'), heroX + heroSize / 2, heroY + 10, heroSize - 16, 14, 'center');
  drawDiamond(context, heroX + heroSize / 2, heroY + 68, 18);

  context.fillStyle = COLOR_HUD_MUTED;
  fillFittingText(
    context,
    t('menuPanel.closeHint'),
    panelX + panelWidth / 2,
    panelY + panelHeight - 28,
    panelWidth - 32,
    13,
    'center',
  );
}

function drawEnemyCard(
  context: CanvasRenderingContext2D,
  title: string,
  count: number,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  context.fillStyle = '#101722';
  context.strokeStyle = '#2a3548';
  context.lineWidth = 2;
  roundRect(context, x, y, width, height, 10);
  context.fill();
  context.stroke();

  context.fillStyle = COLOR_HUD;
  context.textAlign = 'left';
  context.textBaseline = 'top';
  fillFittingText(context, title, x + 16, y + 12, width - 32, 15, 'left');

  context.fillStyle = color;
  context.beginPath();
  context.arc(x + 36, y + 50, 14, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = COLOR_HUD;
  context.font = '600 28px system-ui, sans-serif';
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillText(String(count), x + 64, y + 50);
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.arcTo(x + width, y, x + width, y + height, safeRadius);
  context.arcTo(x + width, y + height, x, y + height, safeRadius);
  context.arcTo(x, y + height, x, y, safeRadius);
  context.arcTo(x, y, x + width, y, safeRadius);
  context.closePath();
}

function drawStatusOverlay(
  context: CanvasRenderingContext2D,
  label: string,
  layout: FieldLayout,
  detail = '',
): void {
  context.fillStyle = 'rgba(8, 10, 16, 0.45)';
  context.fillRect(layout.originX, layout.originY, layout.fieldWidth, layout.fieldHeight);
  context.fillStyle = COLOR_PLAYER;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const centerX = layout.originX + layout.fieldWidth / 2;
  const centerY = layout.originY + layout.fieldHeight / 2;
  fillFittingText(context, label, centerX, centerY, layout.fieldWidth - 16, 28, 'center');
  if (detail) fillFittingText(context, detail, centerX, centerY + 34, layout.fieldWidth - 16, 16, 'center');
}

function syncFieldCache(state: GameState, columns: number, rows: number): void {
  if (!fieldBuffer || !fieldContext || !fieldPixels || fieldBuffer.width !== columns || fieldBuffer.height !== rows) {
    fieldBuffer = document.createElement('canvas');
    fieldBuffer.width = columns;
    fieldBuffer.height = rows;
    fieldContext = fieldBuffer.getContext('2d', { willReadFrequently: true });
    fieldPixels = fieldContext ? fieldContext.createImageData(columns, rows) : null;
    fieldWords = fieldPixels
      ? new Uint32Array(fieldPixels.data.buffer, fieldPixels.data.byteOffset, fieldPixels.data.length / 4)
      : null;
    lastCells = new Uint8Array(columns * rows);
    paintedRevision = -1;
    paintedOutlineRevision = -1;
  }
  if (!fieldContext || !fieldPixels || !fieldWords || !lastCells) return;

  ensureBackgroundPixels(columns, rows, state.backgroundId);
  const backgroundChanged = paintedBackgroundVersion !== backgroundVersion;
  if (
    paintedRevision === state.gridRevision &&
    paintedOutlineRevision === state.outlineRevision &&
    !backgroundChanged
  ) {
    return;
  }

  const fullRepaint =
    paintedRevision < 0 || paintedOutlineRevision !== state.outlineRevision || backgroundChanged;
  let dirtyMinX = columns;
  let dirtyMinY = rows;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  const markDirty = (x: number, y: number): void => {
    if (x < dirtyMinX) dirtyMinX = x;
    if (y < dirtyMinY) dirtyMinY = y;
    if (x > dirtyMaxX) dirtyMaxX = x;
    if (y > dirtyMaxY) dirtyMaxY = y;
  };

  if (fullRepaint) {
    trailCells.length = 0;
    for (let y = 0; y < rows; y += 1) {
      const row = state.grid[y];
      const rowOffset = y * columns;
      for (let x = 0; x < columns; x += 1) {
        const cell = row?.[x] ?? Cell.Empty;
        const index = rowOffset + x;
        if (lastCells[index] !== cell || paintedRevision < 0 || backgroundChanged) {
          fieldWords[index] = pixelForCell(cell, index);
          lastCells[index] = cell;
          markDirty(x, y);
        }
        if (cell === Cell.Trail) trailCells.push(x, y);
      }
    }
    rebuildOutline(state.grid, columns, rows);
  } else {
    for (const packed of state.dirtyCells) {
      const x = packed % columns;
      const y = Math.floor(packed / columns);
      const cell = state.grid[y]?.[x] ?? Cell.Empty;
      const previous = lastCells[packed] ?? Cell.Empty;
      if (previous === cell) continue;
      fieldWords[packed] = pixelForCell(cell, packed);
      lastCells[packed] = cell;
      markDirty(x, y);
      if (previous === Cell.Trail && cell !== Cell.Trail) removeTrailCell(x, y);
      if (cell === Cell.Trail) trailCells.push(x, y);
    }
  }

  if (dirtyMaxX >= 0) {
    if (fullRepaint) fieldContext.putImageData(fieldPixels, 0, 0);
    else {
      fieldContext.putImageData(
        fieldPixels,
        0,
        0,
        dirtyMinX,
        dirtyMinY,
        dirtyMaxX - dirtyMinX + 1,
        dirtyMaxY - dirtyMinY + 1,
      );
    }
  }

  paintedRevision = state.gridRevision;
  paintedOutlineRevision = state.outlineRevision;
  paintedBackgroundVersion = backgroundVersion;
}

function pixelForCell(cell: Cell, index: number): number {
  if (cell === Cell.Trail) return TRAIL_PIXEL;
  if (originalPixels && darkPixels) {
    return cell === Cell.Captured ? (originalPixels[index] ?? EMPTY_PIXEL) : (darkPixels[index] ?? EMPTY_PIXEL);
  }
  return cell === Cell.Captured ? CAPTURED_PIXEL : EMPTY_PIXEL;
}

const backgroundImage = new Image();
backgroundImage.decoding = 'async';

let backgroundDecoded = false;
let originalPixels: Uint32Array | null = null;
let darkPixels: Uint32Array | null = null;
let backgroundColumns = 0;
let backgroundRows = 0;
/** Which background the pixel buffers hold. Null stands for the Classic picture. */
let pixelsBackgroundId: BackgroundId | null = null;
/** Increments whenever the pixel buffers are rebuilt or dropped, so the field repaints once. */
let backgroundVersion = 0;

function dropBackgroundPixels(): void {
  originalPixels = null;
  darkPixels = null;
  backgroundVersion += 1;
}

function loadBackground(backgroundUrl: string): void {
  backgroundDecoded = false;
  dropBackgroundPixels();
  backgroundImage.onload = () => {
    backgroundDecoded = backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0;
    dropBackgroundPixels();
  };
  backgroundImage.src = backgroundUrl;
  if (backgroundImage.complete && backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0) {
    backgroundDecoded = true;
  }
}

/** Lightness multiplier for Empty cells. Captured cells keep the picture's original lightness. */
const EMPTY_LIGHTNESS = 0.28;

function ensureBackgroundPixels(columns: number, rows: number, backgroundId: BackgroundId | null): void {
  const sameSource =
    pixelsBackgroundId === backgroundId && backgroundColumns === columns && backgroundRows === rows;
  if (originalPixels && darkPixels) {
    if (sameSource) return;
    dropBackgroundPixels();
  }
  const pictureReady =
    backgroundDecoded && backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0;
  if (backgroundId === null && !pictureReady) return;

  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;

  context.imageSmoothingEnabled = true;
  if (backgroundId === null) context.drawImage(backgroundImage, 0, 0, columns, rows);
  else paintBackgroundTheme(context, BACKGROUND_THEMES[backgroundId], columns, rows);
  const pixels = context.getImageData(0, 0, columns, rows);
  const source = new Uint32Array(pixels.data.buffer, pixels.data.byteOffset, pixels.data.length / 4);
  const original = new Uint32Array(source.length);
  const darkened = new Uint32Array(source.length);
  for (let index = 0; index < source.length; index += 1) {
    const pixel = source[index] ?? 0;
    original[index] = pixel;
    darkened[index] = darkenPixel(pixel, EMPTY_LIGHTNESS);
  }

  originalPixels = original;
  darkPixels = darkened;
  backgroundColumns = columns;
  backgroundRows = rows;
  pixelsBackgroundId = backgroundId;
  backgroundVersion += 1;
}

type PatternPainter = (context: CanvasRenderingContext2D, columns: number, rows: number) => void;

interface BackgroundTheme {
  /** Diagonal gradient, top left to bottom right. */
  from: string;
  to: string;
  /** Pattern color. */
  accent: string;
  pattern: PatternPainter;
}

/**
 * Captured cells show these colors as they are, and Empty cells show them darkened.
 * Every color stays dark enough for the white diamond, the green enemies, and the white edges,
 * so avoid light tones and strong greens here.
 */
const BACKGROUND_THEMES: Record<BackgroundId, BackgroundTheme> = {
  midnightGrid: { from: '#1d3a8a', to: '#2a4fb0', accent: '#4276d6', pattern: paintGrid },
  violetWaves: { from: '#4a1f8c', to: '#7a35b8', accent: '#9a58d6', pattern: paintWaves },
  rustBricks: { from: '#7a2e12', to: '#a8481c', accent: '#4f1b09', pattern: paintBricks },
  tealHexes: { from: '#0d5560', to: '#12777f', accent: '#07343b', pattern: paintHexes },
  plumDiamonds: { from: '#6b1450', to: '#a02878', accent: '#c04a98', pattern: paintDiamonds },
  amberDunes: { from: '#5f3f0c', to: '#8a6016', accent: '#a3741f', pattern: paintDunes },
  oceanRings: { from: '#0b4a7a', to: '#126a9a', accent: '#2282b8', pattern: paintRings },
  slateChecks: { from: '#2f3b4c', to: '#4a5a70', accent: '#5f7188', pattern: paintChecks },
};

function paintBackgroundTheme(
  context: CanvasRenderingContext2D,
  theme: BackgroundTheme,
  columns: number,
  rows: number,
): void {
  const gradient = context.createLinearGradient(0, 0, columns, rows);
  gradient.addColorStop(0, theme.from);
  gradient.addColorStop(1, theme.to);
  context.fillStyle = gradient;
  context.fillRect(0, 0, columns, rows);
  context.fillStyle = theme.accent;
  context.strokeStyle = theme.accent;
  context.lineWidth = 5;
  theme.pattern(context, columns, rows);
}

function paintGrid(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const spacing = 64;
  context.beginPath();
  for (let x = spacing / 2; x < columns; x += spacing) {
    context.moveTo(x, 0);
    context.lineTo(x, rows);
  }
  for (let y = spacing / 2; y < rows; y += spacing) {
    context.moveTo(0, y);
    context.lineTo(columns, y);
  }
  context.stroke();
}

function paintWaves(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const spacing = 48;
  const amplitude = 18;
  context.beginPath();
  for (let baseline = 0; baseline <= rows + amplitude; baseline += spacing) {
    context.moveTo(0, baseline);
    for (let x = 8; x <= columns; x += 8) {
      context.lineTo(x, baseline + Math.sin(x / 40) * amplitude);
    }
  }
  context.stroke();
}

function paintBricks(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const brickWidth = 128;
  const brickHeight = 48;
  context.beginPath();
  for (let row = 0; row * brickHeight < rows; row += 1) {
    const y = row * brickHeight;
    context.moveTo(0, y);
    context.lineTo(columns, y);
    for (let x = row % 2 === 0 ? 0 : brickWidth / 2; x < columns; x += brickWidth) {
      context.moveTo(x, y);
      context.lineTo(x, y + brickHeight);
    }
  }
  context.stroke();
}

function paintHexes(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const radius = 44;
  const stepX = radius * 1.5;
  const stepY = radius * Math.sqrt(3);
  context.beginPath();
  for (let column = 0; column * stepX < columns + radius; column += 1) {
    const offsetY = column % 2 === 0 ? 0 : stepY / 2;
    for (let y = offsetY; y < rows + radius; y += stepY) {
      for (let corner = 0; corner <= 6; corner += 1) {
        const angle = (corner * Math.PI) / 3;
        const px = column * stepX + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;
        if (corner === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
    }
  }
  context.stroke();
}

function paintDiamonds(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const spacing = 96;
  const half = 22;
  context.beginPath();
  for (let row = 0; row * spacing < (rows + spacing) * 2; row += 1) {
    const y = (row * spacing) / 2;
    for (let x = row % 2 === 0 ? 0 : spacing / 2; x < columns + half; x += spacing) {
      context.moveTo(x, y - half);
      context.lineTo(x + half, y);
      context.lineTo(x, y + half);
      context.lineTo(x - half, y);
      context.closePath();
    }
  }
  context.fill();
}

function paintDunes(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const radius = 64;
  context.beginPath();
  for (let row = 0; row * radius < rows + radius; row += 1) {
    const y = row * radius;
    for (let x = row % 2 === 0 ? 0 : radius; x < columns + radius; x += radius * 2) {
      for (const scale of [1, 0.6]) {
        context.moveTo(x - radius * scale, y);
        context.arc(x, y, radius * scale, Math.PI, Math.PI * 2);
      }
    }
  }
  context.stroke();
}

function paintRings(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const centerX = columns * 0.35;
  const centerY = rows * 0.4;
  const reach = Math.hypot(columns, rows);
  context.beginPath();
  for (let radius = 28; radius < reach; radius += 44) {
    context.moveTo(centerX + radius, centerY);
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
  }
  context.stroke();
}

function paintChecks(context: CanvasRenderingContext2D, columns: number, rows: number): void {
  const size = 64;
  for (let y = 0; y < rows; y += size) {
    for (let x = (y / size) % 2 === 0 ? 0 : size; x < columns; x += size * 2) {
      context.fillRect(x, y, size, size);
    }
  }
}

function darkenPixel(pixel: number, lightnessScale: number): number {
  const red = pixel & 0xff;
  const green = (pixel >> 8) & 0xff;
  const blue = (pixel >> 16) & 0xff;
  const alpha = (pixel >> 24) & 0xff;
  const hsl = rgbToHsl(red, green, blue);
  const rgb = hslToRgb(hsl.h, hsl.s, hsl.l * lightnessScale);
  return ((alpha << 24) | (rgb.b << 16) | (rgb.g << 8) | rgb.r) >>> 0;
}

function rgbToHsl(red: number, green: number, blue: number): { h: number; s: number; l: number } {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l: lightness };

  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return { h: hue / 6, s: saturation, l: lightness };
}

function hslToRgb(hue: number, saturation: number, lightness: number): { r: number; g: number; b: number } {
  if (saturation === 0) {
    const value = Math.round(lightness * 255);
    return { r: value, g: value, b: value };
  }

  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
  const p = 2 * lightness - q;
  return {
    r: Math.round(hueToRgb(p, q, hue + 1 / 3) * 255),
    g: Math.round(hueToRgb(p, q, hue) * 255),
    b: Math.round(hueToRgb(p, q, hue - 1 / 3) * 255),
  };
}

function hueToRgb(p: number, q: number, t: number): number {
  let tone = t;
  if (tone < 0) tone += 1;
  if (tone > 1) tone -= 1;
  if (tone < 1 / 6) return p + (q - p) * 6 * tone;
  if (tone < 1 / 2) return q;
  if (tone < 2 / 3) return p + (q - p) * (2 / 3 - tone) * 6;
  return p;
}

/** Little-endian canvas pixels: A in the high byte, then B, G, R. */
const EMPTY_PIXEL = 0xff2a1d17;
const CAPTURED_PIXEL = 0xffe06f2f;
const TRAIL_PIXEL = 0xff25b3e6;

/** Shrinks the font until the text fits, then draws it. Returns the drawn width. */
function fillFittingText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  align: CanvasTextAlign,
): number {
  let size = fontSize;
  context.textAlign = align;
  context.font = `600 ${size}px system-ui, sans-serif`;
  while (size > 10 && context.measureText(text).width > maxWidth) {
    size -= 1;
    context.font = `600 ${size}px system-ui, sans-serif`;
  }
  context.fillText(text, x, y);
  return context.measureText(text).width;
}
