import { expect, it } from 'vitest'
import { isCalendarDate } from './date-input'
import { automaticReviewStart } from './review-fields'

it('validates date-only ISO values and calculates starts across month and DST boundaries',()=>{
  expect(isCalendarDate('2028-02-29')).toBe(true)
  expect(isCalendarDate('2027-02-29')).toBe(false)
  expect(isCalendarDate('2027-06-01T00:00:00Z')).toBe(false)
  expect(automaticReviewStart('2027-03-16')).toBe('2027-03-09')
  expect(automaticReviewStart('2027-01-03')).toBe('2026-12-27')
})
