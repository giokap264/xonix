import type { Messages } from './messages';

const en: Messages = {
  app: {
    title: 'Xonix',
  },
  menu: {
    title: 'Choose a background',
    hint: 'Select an image to start a Classic game.',
    preview: 'Background preview {name}',
    adventure: 'Adventure Mode',
    adventureHint: '{total} levels with more and more enemies. Capture the target area to move on.',
  },
  hud: {
    title: 'Xonix',
    statusPlaying: 'Playing',
    statusPaused: 'Paused',
    statusGameOver: 'Game over',
    captured: 'Captured {percent}%',
    captureGain: '+{percent}%',
    lives: 'Lives {count}',
    controls: 'Move: arrows / WASD    Pause: P    Reset: R    Backgrounds: B    Menu: M',
    enemyControls: 'Empty enemies: +/-    Captured enemies: Shift +/-',
  },
  adventure: {
    controls: 'Move: arrows / WASD    Pause: P    Restart: R    Start page: B    Menu: M',
    level: 'Level {level} / {total}',
    captured: 'Captured {percent}% / {target}%',
    statusLevelComplete: 'Level complete',
    statusVictory: 'Victory',
    levelComplete: 'Level {level} complete!',
    nextLevel: 'Get ready for level {level}',
    victory: 'Adventure complete!',
    victoryHint: 'You cleared all {total} levels. Press R to play again.',
    gameOverHint: 'Press R to restart from level {level}.',
    goal: 'Level {level}: capture at least {target}% to move on.',
    fixedEnemies: 'Each level sets its own number of enemies.',
  },
  menuPanel: {
    title: 'Menu Panel',
    closeHint: 'Press M or Esc to close. The game stays paused while this panel is open.',
    emptyEnemies: 'Empty Enemies',
    capturedEnemies: 'Captured Enemies',
    hero: 'Hero',
    emptyHelp: 'Use +/- to add or remove Empty enemies.',
    capturedHelp: 'Hold Shift and use +/- to add or remove Captured enemies.',
  },
};

export default en;
