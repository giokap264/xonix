import type { BackgroundImage } from './backgrounds';
import type { Translator } from './i18n';

export const BACKGROUND_STORAGE_KEY = 'xonix.background';

export function showBackgroundMenu(
  app: HTMLElement,
  backgrounds: BackgroundImage[],
  t: Translator,
  onSelect: (background: BackgroundImage) => void,
): void {
  document.body.classList.add('menu-open');
  app.replaceChildren();

  const menu = document.createElement('main');
  menu.className = 'menu';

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
    button.addEventListener('click', () => onSelect(background));
    item.append(button);
    gallery.append(item);
  }

  menu.append(title, hint, gallery);
  app.append(menu);
}
