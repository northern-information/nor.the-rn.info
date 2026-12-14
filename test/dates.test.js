import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatUTCFull,
  formatUTCISO,
  formatUTCYear,
  getReleaseTimestamp,
  getUTCYear,
  parseDate,
  toLongNowYear,
} from '../lib/dates.js'

test('toLongNowYear pads to five digits', () => {
  assert.equal(toLongNowYear(2025), '02025')
  assert.equal(toLongNowYear('2006'), '02006')
})

test('parseDate accepts Dates, ISO, Long Now and partial dates', () => {
  assert.equal(
    parseDate(new Date('2025-12-31T00:00:00Z')).dt.toISODate(),
    '2025-12-31'
  )
  assert.equal(parseDate('2025-12-31').dt.toISODate(), '2025-12-31')
  assert.equal(parseDate('02025-12-31').dt.toISODate(), '2025-12-31')
  assert.deepEqual(parseDate('02006-??-??'), { year: '2006', partial: true })
  assert.equal(parseDate('not a date'), null)
  assert.equal(parseDate(new Date('invalid')), null)
})

test('getReleaseTimestamp sorts partial dates as January 1 and invalid last', () => {
  const sorted = ['02006-??-??', 'nonsense', '02006-06-01', '02005-12-31'].sort(
    (a, b) => getReleaseTimestamp(b) - getReleaseTimestamp(a)
  )
  assert.deepEqual(sorted, [
    '02006-06-01',
    '02006-??-??',
    '02005-12-31',
    'nonsense',
  ])
})

test('getUTCYear', () => {
  assert.equal(getUTCYear('02006-??-??'), 2006)
  assert.equal(getUTCYear(new Date('2026-01-01T00:00:00Z')), 2026)
  assert.equal(getUTCYear('nonsense'), null)
})

test('formatters return an empty string for invalid dates', () => {
  for (const format of [formatUTCFull, formatUTCISO, formatUTCYear]) {
    assert.equal(format('nonsense'), '')
  }
})
