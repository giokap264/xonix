import type { Messages } from './messages';

const en: Messages = {
  app: {
    title: 'Xonix',
  },
  menu: {
    title: 'Choose a background',
    hint: 'Select an image to start the game.',
    preview: 'Background preview {name}',
  },
  hud: {
    title: 'Xonix',
    statusPlaying: 'Playing',
    statusPaused: 'Paused',
    statusGameOver: 'Game over',
    captured: 'Captured {percent}%',
    lives: 'Lives {count}',
    controls: 'Move: arrows / WASD    Pause: P    Reset: R    Backgrounds: B    Settings: S',
    enemyControls: 'Empty enemies: +/-    Captured enemies: Shift +/-',
  },
  settings: {
    title: 'Settings',
    closeHint: 'Press S or Esc to close. The game stays paused while this panel is open.',
    emptyEnemies: 'Empty Enemies',
    capturedEnemies: 'Captured Enemies',
    hero: 'Hero',
    emptyHelp: 'Use +/- to add or remove Empty enemies.',
    capturedHelp: 'Hold Shift and use +/- to add or remove Captured enemies.',
  },
};

export default en;
