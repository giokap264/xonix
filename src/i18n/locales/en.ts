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
    controls: 'Move: arrows / WASD    Pause: P    Reset: R    Backgrounds: B',
  },
};

export default en;
