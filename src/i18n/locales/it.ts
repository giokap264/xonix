import type { Messages } from './messages';

const it: Messages = {
  app: {
    title: 'Xonix',
  },
  menu: {
    title: 'Scegli uno sfondo',
    hint: 'Seleziona un\'immagine per iniziare la partita.',
    preview: 'Anteprima sfondo {name}',
  },
  hud: {
    title: 'Xonix',
    statusPlaying: 'In gioco',
    statusPaused: 'In pausa',
    statusGameOver: 'Fine partita',
    captured: 'Catturato {percent}%',
    lives: 'Vite {count}',
    controls: 'Muovi: frecce / WASD    Pausa: P    Reset: R    Sfondi: B    Impostazioni: S',
    enemyControls: 'Nemici vuoti: +/-    Nemici catturati: Shift +/-',
  },
  settings: {
    title: 'Impostazioni',
    closeHint: 'Premi S o Esc per chiudere. Il gioco resta in pausa mentre questo pannello è aperto.',
    emptyEnemies: 'Nemici vuoti',
    capturedEnemies: 'Nemici catturati',
    hero: 'Eroe',
    emptyHelp: 'Usa +/- per aggiungere o togliere i nemici vuoti.',
    capturedHelp: 'Tieni premuto Shift e usa +/- per aggiungere o togliere i nemici catturati.',
  },
};

export default it;
