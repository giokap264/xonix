import { findBackground, listBackgrounds } from './backgrounds';
import { createGameState, startGameLoop, type GameLoop } from './game/engine';
import { createRenderer } from './game/renderer';
import type { Direction, GameMode, InputSnapshot } from './game/types';
import { createI18n } from './i18n';
import { BACKGROUND_STORAGE_KEY, MODE_STORAGE_KEY, showStartPage } from './menu';
import './style.css';

const root = document.querySelector('#app');
if (!(root instanceof HTMLElement)) {
  throw new Error('Missing #app root');
}
const app: HTMLElement = root;

const i18n = createI18n();
document.documentElement.lang = i18n.locale;
document.title = i18n.t('app.title');

const selectedBackground = findBackground(sessionStorage.getItem(BACKGROUND_STORAGE_KEY));
const adventureMode: GameMode = 'adventure';
if (sessionStorage.getItem(MODE_STORAGE_KEY) === adventureMode) {
  startGame(adventureMode, null);
} else if (selectedBackground) {
  startGame('classic', selectedBackground.url);
} else {
  showStartPage(app, listBackgrounds(), i18n.t, {
    onSelectAdventure: () => {
      sessionStorage.setItem(MODE_STORAGE_KEY, adventureMode);
      window.location.reload();
    },
    onSelectBackground: (background) => {
      sessionStorage.setItem(BACKGROUND_STORAGE_KEY, background.id);
      window.location.reload();
    },
  });
}

function startGame(mode: GameMode, backgroundUrl: string | null): void {
  document.body.classList.remove('menu-open');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', i18n.t('app.title'));
  app.append(canvas);

  const renderer = createRenderer(canvas, backgroundUrl);
  const state = createGameState(mode, Math.random);

  const directionCounts: Record<Direction, number> = {
    up: 0,
    down: 0,
    left: 0,
    right: 0,
  };
  const directionStack: Direction[] = [];
  let pauseQueued = false;
  let resetQueued = false;
  let menuPanelQueued = false;
  let emptyEnemyDelta = 0;
  let capturedEnemyDelta = 0;

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearHeldInput);
  window.addEventListener('resize', syncCanvasSize);
  document.addEventListener('fullscreenchange', syncCanvasSize);

  syncCanvasSize();

  const loop: GameLoop = startGameLoop({
    state,
    random: Math.random,
    sampleInput,
    render: (current, alpha) => {
      syncCanvasSize();
      renderer.draw(current, i18n.t, alpha);
    },
  });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      loop.stop();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeldInput);
      window.removeEventListener('resize', syncCanvasSize);
      document.removeEventListener('fullscreenchange', syncCanvasSize);
    });
  }

  function syncCanvasSize(): void {
    const rect = app.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    renderer.resize(rect.width, rect.height, ratio);
  }

  function sampleInput(): InputSnapshot {
    const snapshot: InputSnapshot = {
      direction: directionStack[directionStack.length - 1] ?? null,
      togglePause: pauseQueued,
      reset: resetQueued,
      toggleMenuPanel: menuPanelQueued,
      emptyEnemyDelta,
      capturedEnemyDelta,
    };
    pauseQueued = false;
    resetQueued = false;
    menuPanelQueued = false;
    emptyEnemyDelta = 0;
    capturedEnemyDelta = 0;
    return snapshot;
  }

  function onKeyDown(event: KeyboardEvent): void {
    const direction = directionFromCode(event.code);
    if (direction) {
      event.preventDefault();
      if (!event.repeat) pushDirection(direction);
      return;
    }
    if (event.repeat) return;
    if (event.code === 'KeyP') pauseQueued = true;
    if (event.code === 'KeyR') resetQueued = true;
    if (event.code === 'KeyB') openStartPage();
    if (event.code === 'KeyM' || (event.code === 'Escape' && state.menuPanelOpen)) {
      event.preventDefault();
      menuPanelQueued = true;
    }
    const enemyStep = enemyCountStep(event.code);
    if (enemyStep !== 0) {
      event.preventDefault();
      if (event.shiftKey) capturedEnemyDelta += enemyStep;
      else emptyEnemyDelta += enemyStep;
    }
  }

  function enemyCountStep(code: string): number {
    switch (code) {
      case 'Equal':
      case 'NumpadAdd':
      case 'BracketRight':
        return 1;
      case 'Minus':
      case 'NumpadSubtract':
      case 'Slash':
        return -1;
      default:
        return 0;
    }
  }

  function openStartPage(): void {
    loop.stop();
    sessionStorage.removeItem(MODE_STORAGE_KEY);
    sessionStorage.removeItem(BACKGROUND_STORAGE_KEY);
    window.location.reload();
  }

  function onKeyUp(event: KeyboardEvent): void {
    const direction = directionFromCode(event.code);
    if (direction) releaseDirection(direction);
  }

  function directionFromCode(code: string): Direction | null {
    switch (code) {
      case 'ArrowUp':
      case 'KeyW':
        return 'up';
      case 'ArrowDown':
      case 'KeyS':
        return 'down';
      case 'ArrowLeft':
      case 'KeyA':
        return 'left';
      case 'ArrowRight':
      case 'KeyD':
        return 'right';
      default:
        return null;
    }
  }

  function pushDirection(direction: Direction): void {
    if (directionCounts[direction] === 0) directionStack.push(direction);
    directionCounts[direction] += 1;
  }

  function releaseDirection(direction: Direction): void {
    if (directionCounts[direction] === 0) return;
    directionCounts[direction] -= 1;
    if (directionCounts[direction] === 0) {
      const index = directionStack.lastIndexOf(direction);
      if (index >= 0) directionStack.splice(index, 1);
    }
  }

  function clearHeldInput(): void {
    directionStack.length = 0;
    directionCounts.up = 0;
    directionCounts.down = 0;
    directionCounts.left = 0;
    directionCounts.right = 0;
    pauseQueued = false;
    resetQueued = false;
    menuPanelQueued = false;
    emptyEnemyDelta = 0;
    capturedEnemyDelta = 0;
  }
}
