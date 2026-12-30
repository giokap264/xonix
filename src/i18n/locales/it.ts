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
    controls: 'Muovi: frecce / WASD    Pausa: P    Reset: R    Sfondi: B',
  },
};

export default it;
