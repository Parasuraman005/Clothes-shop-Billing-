/**
 * Unified local-date and display formatting utilities shared across
 * backend, database, and frontend layers.
 */

export function getLocalTodayISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftLocalDaysISO(daysOffset: number, baseDate?: string | Date): string {
  let dt: Date;
  if (typeof baseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
    const [y, m, d] = baseDate.split('-').map(Number);
    dt = new Date(y, m - 1, d);
  } else if (baseDate instanceof Date) {
    dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  } else {
    const now = new Date();
    dt = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  dt.setDate(dt.getDate() + daysOffset);
  return getLocalTodayISO(dt);
}

/** Formats YYYY-MM-DD into DD/MM/YYYY */
export function formatDateDDMMYYYY(isoDate: string): string {
  if (!isoDate) return '';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/** Parses DD/MM/YYYY into YYYY-MM-DD if valid, otherwise returns null */
export function parseDDMMYYYYToISO(ddmmyyyy: string): string | null {
  const trimmed = ddmmyyyy.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatTimeFromISO(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}
