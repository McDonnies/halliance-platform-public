import type { DailySnapshotWindow } from '../domain/daily-deal-snapshot.types';

type DateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function buildFormatter(timezone: string, withTime: boolean): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(withTime
      ? {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
          hourCycle: 'h23',
        }
      : {}),
  });
}

function getDateParts(date: Date, timezone: string): DateParts {
  const parts = buildFormatter(timezone, true).formatToParts(date);
  const lookup = new Map(parts.map((part) => [part.type, part.value]));

  return {
    year: Number.parseInt(lookup.get('year') || '0', 10),
    month: Number.parseInt(lookup.get('month') || '0', 10),
    day: Number.parseInt(lookup.get('day') || '0', 10),
    hour: Number.parseInt(lookup.get('hour') || '0', 10),
    minute: Number.parseInt(lookup.get('minute') || '0', 10),
    second: Number.parseInt(lookup.get('second') || '0', 10),
  };
}

function formatDateFromParts(parts: Pick<DateParts, 'year' | 'month' | 'day'>): string {
  return `${parts.year.toString().padStart(4, '0')}-${parts.month.toString().padStart(2, '0')}-${parts.day.toString().padStart(2, '0')}`;
}

function getOffsetMs(date: Date, timezone: string): number {
  const parts = getDateParts(date, timezone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}

function zonedTimeToUtc(snapshotDate: string, timezone: string, hour: number, minute = 0, second = 0): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(snapshotDate);
  if (!match) {
    throw new Error(`Invalid snapshot date: ${snapshotDate}`);
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstOffset = getOffsetMs(new Date(utcGuess), timezone);
  let resolvedTimestamp = utcGuess - firstOffset;
  const secondOffset = getOffsetMs(new Date(resolvedTimestamp), timezone);

  if (secondOffset !== firstOffset) {
    resolvedTimestamp = utcGuess - secondOffset;
  }

  return new Date(resolvedTimestamp);
}

export function resolveSnapshotDate(timezone: string, now: Date = new Date()): string {
  return formatDateFromParts(getDateParts(now, timezone));
}

export function resolveDailySnapshotWindow(
  snapshotDate: string,
  timezone: string,
  workShiftStartHour: number,
  workShiftEndHour: number,
): DailySnapshotWindow {
  const workShiftStart = zonedTimeToUtc(snapshotDate, timezone, workShiftStartHour);
  const workShiftEnd = zonedTimeToUtc(snapshotDate, timezone, workShiftEndHour);

  return {
    snapshotDate,
    workShiftStart,
    workShiftEnd,
  };
}

export function parseHubSpotDatetime(value: string | null | undefined): Date | null {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (!normalized) {
    return null;
  }

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}
