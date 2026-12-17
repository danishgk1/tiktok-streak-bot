export const WIB_TIMEZONE = 'Asia/Jakarta';

/**
 * Mengembalikan tanggal kalender saat ini dalam zona waktu Asia/Jakarta (format YYYY-MM-DD).
 * Konsisten meskipun OS server menggunakan UTC atau zona waktu lain.
 */
export function getWibDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Format timestamp lengkap dalam zona waktu WIB untuk log dan notifikasi.
 */
export function formatWibDateTime(dateInput: Date | string | number = new Date()): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '-';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} WIB`;
}

/**
 * Mengambil jam dan menit saat ini di zona waktu WIB.
 */
export function getWibTimeParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = getNum('hour');
  return {
    year: getNum('year'),
    month: getNum('month'),
    day: getNum('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: getNum('minute'),
    second: getNum('second'),
  };
}

/**
 * Parse cron expression harian "M H * * *" menjadi jam & menit.
 */
export function parseDailyCron(cronExpr: string): { hour: number; minute: number } {
  const tokens = cronExpr.trim().split(/\s+/);
  if (tokens.length < 2) return { hour: 3, minute: 0 };
  const minute = Number.parseInt(tokens[0], 10);
  const hour = Number.parseInt(tokens[1], 10);
  if (
    Number.isNaN(minute) ||
    Number.isNaN(hour) ||
    minute < 0 ||
    minute > 59 ||
    hour < 0 ||
    hour > 23
  ) {
    return { hour: 3, minute: 0 };
  }
  return { hour, minute };
}

/**
 * Menghitung Date eksekusi berikutnya untuk jadwal harian WIB (UTC+7 tanpa DST).
 */
export function getNextDailyWibRun(cronExpr: string, now: Date = new Date()): Date {
  const { hour, minute } = parseDailyCron(cronExpr);
  const wibNow = getWibTimeParts(now);

  // Asia/Jakarta adalah UTC+7 permanen (tanpa Daylight Saving Time)
  const todayTargetUtcMs =
    Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day, hour, minute, 0, 0) - 7 * 60 * 60 * 1000;

  if (todayTargetUtcMs > now.getTime()) {
    return new Date(todayTargetUtcMs);
  }
  return new Date(todayTargetUtcMs + 24 * 60 * 60 * 1000);
}
