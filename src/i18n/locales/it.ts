import type { Messages } from './messages';

const it: Messages = {
  app: {
    title: 'Xonix',
  },
  menu: {
    title: 'Scegli uno sfondo',
    hint: 'Seleziona un\'immagine per iniziare una partita Classica.',
    preview: 'Anteprima sfondo {name}',
    adventure: 'Modalità Avventura',
    adventureHint: '{total} livelli con sempre più nemici. Cattura l\'area richiesta per proseguire.',
  },
  hud: {
    title: 'Xonix',
    statusPlaying: 'In gioco',
    statusPaused: 'In pausa',
    statusGameOver: 'Fine partita',
    captured: 'Catturato {percent}%',
    captureGain: '+{percent}%',
    lives: 'Vite {count}',
    controls: 'Muovi: frecce / WASD    Pausa: P    Reset: R    Sfondi: B    Menu: M',
    enemyControls: 'Nemici vuoti: +/-    Nemici catturati: Shift +/-',
  },
  adventure: {
    controls: 'Muovi: frecce / WASD    Pausa: P    Ricomincia: R    Pagina iniziale: B    Menu: M',
    level: 'Livello {level} / {total}',
    captured: 'Catturato {percent}% / {target}%',
    statusLevelComplete: 'Livello completato',
    statusVictory: 'Vittoria',
    levelComplete: 'Livello {level} completato!',
    nextLevel: 'Preparati per il livello {level}',
    victory: 'Avventura completata!',
    victoryHint: 'Hai superato tutti i {total} livelli. Premi R per giocare ancora.',
    gameOverHint: 'Premi R per ricominciare dal livello {level}.',
    goal: 'Livello {level}: cattura almeno il {target}% per proseguire.',
    fixedEnemies: 'Ogni livello ha un numero di nemici prestabilito.',
  },
  menuPanel: {
    title: 'Pannello Menu',
    closeHint: 'Premi M o Esc per chiudere. Il gioco resta in pausa mentre questo pannello è aperto.',
    emptyEnemies: 'Nemici vuoti',
    capturedEnemies: 'Nemici catturati',
    hero: 'Eroe',
    emptyHelp: 'Usa +/- per aggiungere o togliere i nemici vuoti.',
    capturedHelp: 'Tieni premuto Shift e usa +/- per aggiungere o togliere i nemici catturati.',
  },
};

export default it;
