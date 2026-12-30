export interface BackgroundImage {
  id: string;
  url: string;
}

const modules = import.meta.glob('./assets/*.{jpg,jpeg,png,webp}', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

/** Every image in `src/assets`, sorted by file name for a stable gallery order. */
export function listBackgrounds(): BackgroundImage[] {
  return Object.entries(modules)
    .map(([path, url]) => ({
      id: path.slice(path.lastIndexOf('/') + 1),
      url,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function findBackground(id: string | null): BackgroundImage | undefined {
  if (!id) return undefined;
  return listBackgrounds().find((background) => background.id === id);
}
