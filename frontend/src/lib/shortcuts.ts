const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

function normalizeKeyToken(key: string): string {
  if (!key) return '';
  if (key === ' ') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  if (/^F\d{1,2}$/i.test(key)) return key.toUpperCase();
  if (key === 'Tab') return 'Tab';
  if (key === 'Enter') return 'Enter';
  if (key === 'Escape') return 'Escape';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function eventToShortcutCombo(e: KeyboardEvent): string {
  if (MODIFIER_KEYS.has(e.key)) return '';
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');

  const keyToken = normalizeKeyToken(e.key);
  if (!keyToken) return '';
  // Require either a modifier or a Function key (F1..F12) for safe global shortcuts
  const isFunctionKey = /^F\d{1,2}$/.test(keyToken);
  if (parts.length === 0 && !isFunctionKey) {
    return '';
  }

  parts.push(keyToken);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo || !combo.trim()) return false;
  const parts = combo
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;

  const needCtrl = parts.some((p) => p.toLowerCase() === 'ctrl');
  const needAlt = parts.some((p) => p.toLowerCase() === 'alt');
  const needShift = parts.some((p) => p.toLowerCase() === 'shift');
  const needMeta = parts.some((p) => p.toLowerCase() === 'meta');
  const mainKey = parts.find(
    (p) => !['ctrl', 'alt', 'shift', 'meta'].includes(p.toLowerCase())
  );
  if (!mainKey) return false;

  if (e.ctrlKey !== needCtrl) return false;
  if (e.altKey !== needAlt) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.metaKey !== needMeta) return false;

  return normalizeKeyToken(e.key).toLowerCase() === mainKey.toLowerCase();
}
