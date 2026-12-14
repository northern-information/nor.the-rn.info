import { DateTime } from 'luxon'

// Dates are shown with 5-digit Long Now years ("02025"). Every formatter here
// works in UTC: frontmatter dates are midnight UTC, and a local-time formatter
// shows the day before in a timezone west of UTC.

export const LONG_NOW_YEAR_DIGITS = 5

export const toLongNowYear = (year) =>
  String(year).padStart(LONG_NOW_YEAR_DIGITS, '0')

// Accepts frontmatter Dates (midnight UTC), ISO strings, Long Now strings
// ("02006-01-01") and partial dates ("02006-??-??"). Returns null when the
// value is not a date.
export const parseDate = (date) => {
  if (date instanceof Date) {
    const dt = DateTime.fromJSDate(date, { zone: 'utc' })
    return dt.isValid ? { dt, partial: false } : null
  }
  const str = String(date).replace(/^0(\d{4})/, '$1')
  if (str.includes('??')) {
    const match = str.match(/^(\d{4})/)
    return match ? { year: match[1], partial: true } : null
  }
  const dt = DateTime.fromISO(str, { zone: 'utc' })
  return dt.isValid ? { dt, partial: false } : null
}

// Partial dates sort as January 1st. Unparseable dates sort last (descending).
export const getReleaseTimestamp = (date) => {
  const parsed = parseDate(date)
  if (!parsed) return Number.MIN_SAFE_INTEGER
  if (parsed.partial) return Date.UTC(Number(parsed.year), 0, 1)
  return parsed.dt.toMillis()
}

export const getUTCYear = (date) => {
  const parsed = parseDate(date)
  if (!parsed) return null
  return parsed.partial ? Number(parsed.year) : parsed.dt.year
}

// "November 18, 02025", or "02006" for a partial date. '' when invalid.
export const formatUTCFull = (date) => {
  const parsed = parseDate(date)
  if (!parsed) return ''
  if (parsed.partial) return toLongNowYear(parsed.year)
  return `${parsed.dt.toFormat('LLLL dd')}, ${toLongNowYear(parsed.dt.year)}`
}

// "02025". '' when invalid.
export const formatUTCYear = (date) => {
  const year = getUTCYear(date)
  return year === null ? '' : toLongNowYear(year)
}

// "2025-11-18", or "2006" for a partial date. '' when invalid.
export const formatUTCISO = (date) => {
  const parsed = parseDate(date)
  if (!parsed) return ''
  return parsed.partial ? parsed.year : parsed.dt.toFormat('yyyy-MM-dd')
}
