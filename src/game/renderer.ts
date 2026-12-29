import type { GameState } from './types';
import { Cell, ENEMY_RADIUS, PLAYER_VISUAL_RADIUS } from './types';
import type { Translator } from '../i18n';
import fieldBackgroundUrl from '../assets/field-background.jpg';

const HUD_HEIGHT = 72;
const FIELD_PADDING = 12;

const COLOR_PAGE = '#0e1219';
const COLOR_TRAIL = '#e6b325';
const COLOR_PLAYER = '#f4f7fb';
const COLOR_ENEMY = '#ff4d6d';
const COLOR_HUD = '#d7e0f2';
const COLOR_HUD_MUTED = '#93a0b8';

export interface Renderer {
  resize: (cssWidth: number, cssHeight: number, devicePixelRatio: number) => void;
  draw: (state: GameState, t: Translator) => void;
}

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is unavailable');
  }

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

    draw(state: GameState, t: Translator) {
      if (width <= 0 || height <= 0) return;

      context.fillStyle = COLOR_PAGE;
      context.fillRect(0, 0, width, height);
      drawHud(context, t, state, width);

      const layout = fieldLayout(state, width, height);
      if (!layout) return;
      drawField(context, state, layout);
      if (state.gameOver) drawStatusOverlay(context, t('hud.statusGameOver'), layout);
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
  fillFittingText(context, t('hud.controls'), 16, 34, columnWidth, 14, 'left');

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
const trailCells: number[] = [];

function drawField(context: CanvasRenderingContext2D, state: GameState, layout: FieldLayout): void {
  const { originX, originY, cellSize, columns, rows, fieldWidth, fieldHeight } = layout;
  paintFieldBuffer(state, columns, rows);
  if (fieldBuffer) {
    context.imageSmoothingEnabled = true;
    context.drawImage(fieldBuffer, originX, originY, fieldWidth, fieldHeight);
  }

  // The simulation trail stays one cell wide. When the grid is scaled below one
  // screen pixel per cell, drawImage can skip that column or row, so the trail is
  // redrawn at a minimum of one screen pixel. Collision still uses the grid cell.
  drawVisibleTrail(context, layout);

  const playerCenter = playerDrawCenter(state);
  const playerRadius = Math.max(5, cellSize * PLAYER_VISUAL_RADIUS);
  drawDiamond(
    context,
    originX + playerCenter.x * cellSize,
    originY + playerCenter.y * cellSize,
    playerRadius,
  );

  context.fillStyle = COLOR_ENEMY;
  context.beginPath();
  context.arc(
    originX + state.enemy.x * cellSize,
    originY + state.enemy.y * cellSize,
    Math.max(5, cellSize * ENEMY_RADIUS),
    0,
    Math.PI * 2,
  );
  context.fill();
}

/**
 * Visual interpolation only. Collision and trail rules use the simulated cell,
 * while the diamond is drawn larger than that cell so it stays wider than the trail.
 */
function playerDrawCenter(state: GameState): { x: number; y: number } {
  const player = state.player;
  let x = player.x + 0.5;
  let y = player.y + 0.5;
  if (!player.direction || player.moveProgress <= 0 || player.moveProgress >= 1) {
    return { x, y };
  }

  const back = 1 - player.moveProgress;
  switch (player.direction) {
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

function paintFieldBuffer(state: GameState, columns: number, rows: number): void {
  if (!fieldBuffer || !fieldContext || !fieldPixels || fieldBuffer.width !== columns || fieldBuffer.height !== rows) {
    fieldBuffer = document.createElement('canvas');
    fieldBuffer.width = columns;
    fieldBuffer.height = rows;
    fieldContext = fieldBuffer.getContext('2d', { willReadFrequently: true });
    fieldPixels = fieldContext ? fieldContext.createImageData(columns, rows) : null;
  }
  if (!fieldContext || !fieldPixels) return;

  ensureBackgroundPixels(columns, rows);

  const words = new Uint32Array(fieldPixels.data.buffer, fieldPixels.data.byteOffset, fieldPixels.data.length / 4);
  trailCells.length = 0;
  for (let y = 0; y < rows; y += 1) {
    const row = state.grid[y];
    const rowOffset = y * columns;
    for (let x = 0; x < columns; x += 1) {
      const cell = row?.[x] ?? Cell.Empty;
      const index = rowOffset + x;
      words[index] = pixelForCell(cell, index);
      if (cell === Cell.Trail) {
        trailCells.push(x, y);
      }
    }
  }

  fieldContext.putImageData(fieldPixels, 0, 0);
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
backgroundImage.src = fieldBackgroundUrl;

let originalPixels: Uint32Array | null = null;
let darkPixels: Uint32Array | null = null;
let backgroundColumns = 0;
let backgroundRows = 0;

/** Lightness multiplier for Empty cells. Captured cells keep the picture's original lightness. */
const EMPTY_LIGHTNESS = 0.28;

function ensureBackgroundPixels(columns: number, rows: number): void {
  if (originalPixels && darkPixels && backgroundColumns === columns && backgroundRows === rows) return;
  if (!backgroundImage.complete || backgroundImage.naturalWidth === 0 || backgroundImage.naturalHeight === 0) return;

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
