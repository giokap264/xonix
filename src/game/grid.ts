import { BORDER_THICKNESS, Cell, type Direction } from './types';

export interface GridPoint {
  x: number;
  y: number;
}

export function createGrid(columns: number, rows: number, fill: Cell = Cell.Empty): Cell[][] {
  const grid: Cell[][] = [];
  for (let y = 0; y < rows; y += 1) {
    const row: Cell[] = [];
    for (let x = 0; x < columns; x += 1) {
      row.push(fill);
    }
    grid.push(row);
  }
  return grid;
}

/** Marks the outer frame as captured territory. Thickness comes from `BORDER_THICKNESS`. */
export function initializeBorder(grid: Cell[][]): void {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  if (columns === 0 || rows === 0) return;

  const thickness = borderThickness(columns, rows);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (isBorderCell(x, y, columns, rows, thickness)) {
        setCell(grid, x, y, Cell.Captured);
      }
    }
  }
}

export function borderThickness(columns: number, rows: number): number {
  const requested = Math.max(1, Math.floor(BORDER_THICKNESS));
  const limit = Math.max(1, Math.floor(Math.min(columns, rows) / 2));
  return Math.min(requested, limit);
}

export function isBorderCell(
  x: number,
  y: number,
  columns: number,
  rows: number,
  thickness: number = borderThickness(columns, rows),
): boolean {
  return x < thickness || y < thickness || x >= columns - thickness || y >= rows - thickness;
}

export function inBounds(columns: number, rows: number, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < columns && y < rows;
}

export function getCell(grid: Cell[][], x: number, y: number): Cell {
  const row = grid[y];
  if (!row || x < 0 || x >= row.length) {
    throw new Error(`Cannot read cell outside the grid (${x}, ${y})`);
  }
  return row[x] ?? Cell.Empty;
}

export function setCell(grid: Cell[][], x: number, y: number, value: Cell): void {
  const row = grid[y];
  if (!row || x < 0 || x >= row.length) {
    throw new Error(`Cannot write cell outside the grid (${x}, ${y})`);
  }
  row[x] = value;
}

export function neighbor(x: number, y: number, direction: Direction): { x: number; y: number } {
  switch (direction) {
    case 'up':
      return { x, y: y - 1 };
    case 'down':
      return { x, y: y + 1 };
    case 'left':
      return { x: x - 1, y };
    case 'right':
      return { x: x + 1, y };
    default:
      return unexpectedDirection(direction);
  }
}

export function hasTrail(grid: Cell[][]): boolean {
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === Cell.Trail) return true;
    }
  }
  return false;
}

/** Called for each cell that a capture turns into Captured territory. */
export type CellVisitor = (x: number, y: number) => void;

/** Converts every trail cell into captured territory. Returns how many cells changed. */
export function convertTrailToCaptured(grid: Cell[][], visit?: CellVisitor): number {
  let converted = 0;
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === Cell.Trail) {
        row[x] = Cell.Captured;
        converted += 1;
        visit?.(x, y);
      }
    }
  }
  return converted;
}

/** Clears an unfinished trail back to open cells after a hit. */
export function clearTrail(grid: Cell[][]): void {
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === Cell.Trail) row[x] = Cell.Empty;
    }
  }
}

/**
 * Resolves flood-fill seeds for one enemy.
 * Uses the cell under the enemy center when it is open; otherwise adjacent open cells.
 * If the enemy sits on a boundary with no open neighbor, falls back to the nearest open cell.
 */
export function seedCellsForEnemy(grid: Cell[][], x: number, y: number): GridPoint[] {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  if (inBounds(columns, rows, cellX, cellY) && getCell(grid, cellX, cellY) === Cell.Empty) {
    return [{ x: cellX, y: cellY }];
  }

  const seeds: GridPoint[] = [];
  const offsets: ReadonlyArray<GridPoint> = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  for (const offset of offsets) {
    const nextX = cellX + offset.x;
    const nextY = cellY + offset.y;
    if (inBounds(columns, rows, nextX, nextY) && getCell(grid, nextX, nextY) === Cell.Empty) {
      seeds.push({ x: nextX, y: nextY });
    }
  }
  if (seeds.length > 0) return seeds;

  const nearest = nearestEmptyCell(grid, cellX, cellY);
  return nearest ? [nearest] : [];
}

/**
 * Iterative 4-connected flood fill.
 * Empty cells reachable from `seeds` stay open. Every other Empty cell becomes Captured.
 * Seeds from every Empty-area enemy are combined so each of those enemies keeps its own open region.
 * An empty seed list captures every remaining Empty cell, which is the no-enemy fallback.
 * Trail cells should already have been converted to Captured so they block the fill.
 */
export function captureFromSeeds(
  grid: Cell[][],
  seeds: ReadonlyArray<GridPoint>,
  visit?: CellVisitor,
): void {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  if (columns === 0 || rows === 0) return;

  const total = columns * rows;
  const reachable = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number): void => {
    if (!inBounds(columns, rows, x, y)) return;
    const index = y * columns + x;
    if (reachable[index] === 1) return;
    if (getCell(grid, x, y) !== Cell.Empty) return;
    reachable[index] = 1;
    queue[tail] = index;
    tail += 1;
  };

  for (const seed of seeds) enqueue(seed.x, seed.y);

  while (head < tail) {
    const index = queue[head] ?? 0;
    head += 1;
    const x = index % columns;
    const y = Math.floor(index / columns);
    enqueue(x + 1, y);
    enqueue(x - 1, y);
    enqueue(x, y + 1);
    enqueue(x, y - 1);
  }

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const index = y * columns + x;
      if (getCell(grid, x, y) === Cell.Empty && reachable[index] === 0) {
        setCell(grid, x, y, Cell.Captured);
        visit?.(x, y);
      }
    }
  }
}

/**
 * Interior captured percentage. The initial border frame is excluded so a fresh field reads 0
 * and a fully claimed interior reads 100. Trail cells do not count as captured.
 */
export function interiorCapturedPercent(grid: Cell[][]): number {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  const thickness = borderThickness(columns, rows);
  if (columns <= thickness * 2 || rows <= thickness * 2) return 0;

  let captured = 0;
  let total = 0;
  for (let y = thickness; y < rows - thickness; y += 1) {
    for (let x = thickness; x < columns - thickness; x += 1) {
      total += 1;
      if (getCell(grid, x, y) === Cell.Captured) captured += 1;
    }
  }
  if (total === 0) return 0;
  return (captured / total) * 100;
}

function nearestEmptyCell(grid: Cell[][], originX: number, originY: number): GridPoint | null {
  const rows = grid.length;
  const columns = grid[0]?.length ?? 0;
  let best: GridPoint | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (getCell(grid, x, y) !== Cell.Empty) continue;
      const distance = Math.abs(x - originX) + Math.abs(y - originY);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { x, y };
      }
    }
  }
  return best;
}

function unexpectedDirection(direction: never): { x: number; y: number } {
  throw new Error(`Unknown direction: ${String(direction)}`);
}
