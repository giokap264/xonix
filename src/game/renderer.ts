import type { Direction, GameState } from './types';
import { Cell, ENEMY_RADIUS, PLAYER_VISUAL_RADIUS } from './types';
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

export interface Renderer {
  resize: (cssWidth: number, cssHeight: number, devicePixelRatio: number) => void;
  draw: (state: GameState, t: Translator, alpha?: number) => void;
}

export function createRenderer(canvas: HTMLCanvasElement, backgroundUrl: string): Renderer {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is unavailable');
  }

  loadBackground(backgroundUrl);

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
      if (state.settingsOpen) drawSettingsPanel(context, t, state, layout);
      else if (state.gameOver) drawStatusOverlay(context, t('hud.statusGameOver'), layout);
      else if (state.paused) drawStatusOverlay(context, t('hud.statusPaused'), layout);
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

  const columnWidth = Math.max(0, (width - 48) / 2);
  context.fillStyle = COLOR_HUD_MUTED;
  fillFittingText(context, t('hud.controls'), 16, 34, Math.max(0, width - 32), 14, 'left');
  fillFittingText(context, t('hud.enemyControls'), 16, 52, Math.max(0, width - 32), 14, 'left');

  context.textAlign = 'right';
  context.fillStyle = COLOR_HUD;
  context.font = '600 16px system-ui, sans-serif';
  context.fillText(t(statusKey(state)), width - 16, 10);

  context.fillStyle = COLOR_HUD_MUTED;
  const metrics = `${t('hud.captured', { percent: Math.round(state.capturedPercent) })}    ${t('hud.lives', { count: state.lives })}`;
  fillFittingText(context, metrics, width - 16, 34, columnWidth, 14, 'right');
}

function statusKey(state: GameState): string {
  if (state.gameOver) return 'hud.statusGameOver';
  if (state.paused) return 'hud.statusPaused';
  return 'hud.statusPlaying';
}

let fieldBuffer: HTMLCanvasElement | null = null;
let fieldContext: CanvasRenderingContext2D | null = null;
let fieldPixels: ImageData | null = null;
let fieldWords: Uint32Array | null = null;
let lastCells: Uint8Array | null = null;
let paintedRevision = -1;
let paintedOutlineRevision = -1;
let paintedBackgroundReady = false;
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
  drawDiamond(
    context,
    originX + playerCenter.x * cellSize,
    originY + playerCenter.y * cellSize,
    playerRadius,
  );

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

function drawSettingsPanel(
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
  fillFittingText(context, t('settings.title'), panelX + panelWidth / 2, panelY + 16, panelWidth - 32, 22, 'center');

  context.fillStyle = COLOR_HUD_MUTED;
  fillFittingText(context, t('settings.emptyHelp'), panelX + panelWidth / 2, panelY + 48, panelWidth - 32, 14, 'center');
  fillFittingText(context, t('settings.capturedHelp'), panelX + panelWidth / 2, panelY + 68, panelWidth - 32, 14, 'center');

  const emptyCount = state.enemies.filter((enemy) => enemy.kind === 'empty').length;
  const capturedCount = state.enemies.filter((enemy) => enemy.kind === 'captured').length;
  const cardWidth = panelWidth - 40;
  const cardHeight = 78;
  const cardX = panelX + 20;
  drawEnemySettingCard(
    context,
    t('settings.emptyEnemies'),
    emptyCount,
    COLOR_ENEMY,
    cardX,
    panelY + 100,
    cardWidth,
    cardHeight,
  );
  drawEnemySettingCard(
    context,
    t('settings.capturedEnemies'),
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
  fillFittingText(context, t('settings.hero'), heroX + heroSize / 2, heroY + 10, heroSize - 16, 14, 'center');
  drawDiamond(context, heroX + heroSize / 2, heroY + 68, 18);

  context.fillStyle = COLOR_HUD_MUTED;
  fillFittingText(
    context,
    t('settings.closeHint'),
    panelX + panelWidth / 2,
    panelY + panelHeight - 28,
    panelWidth - 32,
    13,
    'center',
  );
}

function drawEnemySettingCard(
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

function drawStatusOverlay(context: CanvasRenderingContext2D, label: string, layout: FieldLayout): void {
  context.fillStyle = 'rgba(8, 10, 16, 0.45)';
  context.fillRect(layout.originX, layout.originY, layout.fieldWidth, layout.fieldHeight);
  context.fillStyle = COLOR_PLAYER;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  fillFittingText(
    context,
    label,
    layout.originX + layout.fieldWidth / 2,
    layout.originY + layout.fieldHeight / 2,
    layout.fieldWidth - 16,
    28,
    'center',
  );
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

  const backgroundWasReady = paintedBackgroundReady;
  ensureBackgroundPixels(columns, rows);
  const backgroundReady = Boolean(originalPixels && darkPixels);
  if (
    paintedRevision === state.gridRevision &&
    paintedOutlineRevision === state.outlineRevision &&
    backgroundWasReady === backgroundReady
  ) {
    return;
  }

  const fullRepaint =
    paintedRevision < 0 ||
    paintedOutlineRevision !== state.outlineRevision ||
    backgroundWasReady !== backgroundReady;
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
        if (lastCells[index] !== cell || paintedRevision < 0 || backgroundWasReady !== backgroundReady) {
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
      if (lastCells[packed] === cell) continue;
      fieldWords[packed] = pixelForCell(cell, packed);
      lastCells[packed] = cell;
      markDirty(x, y);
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
  paintedBackgroundReady = backgroundReady;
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

function loadBackground(backgroundUrl: string): void {
  backgroundDecoded = false;
  originalPixels = null;
  darkPixels = null;
  backgroundColumns = 0;
  backgroundRows = 0;
  backgroundImage.onload = () => {
    backgroundDecoded = backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0;
    originalPixels = null;
    darkPixels = null;
  };
  backgroundImage.src = backgroundUrl;
  if (backgroundImage.complete && backgroundImage.naturalWidth > 0 && backgroundImage.naturalHeight > 0) {
    backgroundDecoded = true;
  }
}

/** Lightness multiplier for Empty cells. Captured cells keep the picture's original lightness. */
const EMPTY_LIGHTNESS = 0.28;

function ensureBackgroundPixels(columns: number, rows: number): void {
  if (originalPixels && darkPixels && backgroundColumns === columns && backgroundRows === rows) return;
  if (!backgroundDecoded || backgroundImage.naturalWidth === 0 || backgroundImage.naturalHeight === 0) return;

  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;

  context.imageSmoothingEnabled = true;
  context.drawImage(backgroundImage, 0, 0, columns, rows);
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

function fillFittingText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  align: CanvasTextAlign,
): void {
  let size = fontSize;
  context.textAlign = align;
  context.font = `600 ${size}px system-ui, sans-serif`;
  while (size > 10 && context.measureText(text).width > maxWidth) {
    size -= 1;
    context.font = `600 ${size}px system-ui, sans-serif`;
  }
  context.fillText(text, x, y);
}
