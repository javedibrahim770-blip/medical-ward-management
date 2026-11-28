const formatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Karachi',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Karachi',
});

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Karachi',
});

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  timeZone: 'Asia/Karachi',
});

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  hour12: false,
  timeZone: 'Asia/Karachi',
});

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : timeFormatter.format(date);
}

export function isTodayInKarachi(value: string | null | undefined): boolean {
  if (!value) return false;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? false
    : dayFormatter.format(date) === dayFormatter.format(new Date());
}

export function isKarachiDate(value: string | null | undefined, target: Date): boolean {
  if (!value) return false;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? false
    : dayFormatter.format(date) === dayFormatter.format(target);
}

export function karachiSlot(value: string | null | undefined): 'AM' | 'PM' | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = hourFormatter.formatToParts(date);
  const raw = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const hour = raw % 24;
  return hour < 12 ? 'AM' : 'PM';
}

const marDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Karachi',
});

/** DD-MM-YYYY key for the Asia/Karachi timezone. */
export function karachiDateKey(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return marDateFormatter.format(date).replace(/\//g, '-');
}

/** Current Asia/Karachi time as HH:mm. */
export function karachiTimeNow(): string {
  return timeFormatter.format(new Date());
}

/** Converts a MAR date key + HH:mm value to an ISO timestamp. */
export function marEntryToIso(dateKey: string, time: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3 || !/^\d{2}:\d{2}$/.test(time)) return new Date().toISOString();
  const [day, month, year] = parts;
  return new Date(`${year}-${month}-${day}T${time}:00+05:00`).toISOString();
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : formatter.format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}
