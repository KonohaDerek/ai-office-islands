const PIXEL_CHARACTERS = ['engineer', 'mage', 'tactical', 'train', 'wolf'];
const STORAGE_KEY = 'office-avatar-styles';

function pixelPreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, style]) => style === 'pixel'));
}

export function readAvatarStyles(storage) {
  try {
    return pixelPreferences(JSON.parse((storage ?? globalThis.localStorage).getItem(STORAGE_KEY)));
  } catch {
    return {};
  }
}

export function saveAvatarStyle(styles, id, style, storage) {
  const next = pixelPreferences({...styles, [id]: style});
  try {
    (storage ?? globalThis.localStorage).setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
  return next;
}

export function pixelAvatarAsset(bot) {
  const match = /^character-([a-z]+)\.png$/.exec(bot?.avatar || '');
  if (match && PIXEL_CHARACTERS.includes(match[1])) {
    return `assets/pixel-character-${match[1]}.png`;
  }
  let hash = 0;
  for (const character of String(bot?.id || '')) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return `assets/pixel-character-${PIXEL_CHARACTERS[hash % PIXEL_CHARACTERS.length]}.png`;
}
