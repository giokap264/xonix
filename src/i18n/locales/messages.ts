export interface Messages {
  app: {
    title: string;
  };
  menu: {
    title: string;
    hint: string;
    preview: string;
    adventure: string;
    adventureHint: string;
  };
  hud: {
    title: string;
    statusPlaying: string;
    statusPaused: string;
    statusGameOver: string;
    captured: string;
    captureGain: string;
    lives: string;
    controls: string;
    enemyControls: string;
  };
  adventure: {
    controls: string;
    level: string;
    captured: string;
    statusLevelComplete: string;
    statusVictory: string;
    levelComplete: string;
    nextLevel: string;
    victory: string;
    victoryHint: string;
    gameOverHint: string;
    goal: string;
    fixedEnemies: string;
  };
  menuPanel: {
    title: string;
    closeHint: string;
    emptyEnemies: string;
    capturedEnemies: string;
    hero: string;
    emptyHelp: string;
    capturedHelp: string;
  };
}
