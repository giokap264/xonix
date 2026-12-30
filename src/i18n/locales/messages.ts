export interface Messages {
  app: {
    title: string;
  };
  menu: {
    title: string;
    hint: string;
    preview: string;
  };
  hud: {
    title: string;
    statusPlaying: string;
    statusPaused: string;
    statusGameOver: string;
    captured: string;
    lives: string;
    controls: string;
    enemyControls: string;
  };
  settings: {
    title: string;
    closeHint: string;
    emptyEnemies: string;
    capturedEnemies: string;
    hero: string;
    emptyHelp: string;
    capturedHelp: string;
  };
}
