import type { BackgroundImage } from './backgrounds';
import { LAST_LEVEL } from './game/levels';
import type { Translator } from './i18n';

export const BACKGROUND_STORAGE_KEY = 'xonix.background';
export const MODE_STORAGE_KEY = 'xonix.mode';

export interface StartPageHandlers {
  onSelectAdventure: () => void;
  onSelectBackground: (background: BackgroundImage) => void;
}

/** Start page: Adventure Mode on top, then the picture gallery that starts a Classic game. */
export function showStartPage(
  app: HTMLElement,
  backgrounds: BackgroundImage[],
  t: Translator,
  handlers: StartPageHandlers,
): void {
  document.body.classList.add('menu-open');
  app.replaceChildren();

  const menu = document.createElement('main');
  menu.className = 'menu';

  const adventure = document.createElement('button');
  adventure.type = 'button';
  adventure.className = 'adventure-button';
  const adventureTitle = document.createElement('span');
  adventureTitle.className = 'adventure-title';
  adventureTitle.textContent = t('menu.adventure');
  const adventureHint = document.createElement('span');
  adventureHint.className = 'adventure-hint';
  adventureHint.textContent = t('menu.adventureHint', { total: LAST_LEVEL });
  adventure.append(adventureTitle, adventureHint);
  adventure.addEventListener('click', () => handlers.onSelectAdventure());

  const title = document.createElement('h1');
  title.textContent = t('menu.title');

  const hint = document.createElement('p');
  hint.className = 'menu-hint';
  hint.textContent = t('menu.hint');

  const gallery = document.createElement('div');
  gallery.className = 'gallery';
  gallery.setAttribute('role', 'list');

  for (const background of backgrounds) {
    const item = document.createElement('div');
    item.setAttribute('role', 'listitem');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-item';
    button.setAttribute('aria-label', t('menu.preview', { name: background.id }));

    const image = document.createElement('img');
    image.src = background.url;
    image.alt = t('menu.preview', { name: background.id });
    button.append(image);
    button.addEventListener('click', () => handlers.onSelectBackground(background));
    item.append(button);
    gallery.append(item);
  }

  menu.append(adventure, title, hint, gallery);
  app.append(menu);
}
