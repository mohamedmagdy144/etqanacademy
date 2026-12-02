import { describe, it, expect } from 'vitest';
import { daysUntil, endDate } from '../src/lib/academy';
import { errorKey } from '../src/lib/errors';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 15, 0, 0);

describe('subscription dates', () => {
  it('counts whole days from today', () => {
    expect(daysUntil('2026-12-11', day(2026, 12, 1))).toBe(10);
    expect(daysUntil('2026-12-01', day(2026, 12, 1))).toBe(0);
  });
  it('is negative once the date has passed', () => {
    expect(daysUntil('2026-11-28', day(2026, 12, 1))).toBe(-3);
  });
  it('handles a missing date and month/year boundaries', () => {
    expect(daysUntil(null, day(2026, 12, 1))).toBeNull();
    expect(daysUntil('2027-01-01', day(2026, 12, 31))).toBe(1);
  });
  it('uses the trial date during a trial and the period end when active', () => {
    expect(endDate({ status: 'trial', trial_ends_at: '2026-12-30', current_period_end: '2027-02-01' })).toBe('2026-12-30');
    expect(endDate({ status: 'active', trial_ends_at: '2026-12-30', current_period_end: '2027-02-01' })).toBe('2027-02-01');
  });
});

describe('academy error messages', () => {
  it('maps database refusals to friendly keys', () => {
    expect(errorKey('The academy subscription is not active')).toBe('err.subscription');
    expect(errorKey('The student limit of the plan has been reached')).toBe('err.studentLimit');
    expect(errorKey('The parent and the student must belong to the same academy')).toBe('err.otherAcademy');
    expect(errorKey('The class and the student must belong to the same academy')).toBe('err.otherAcademy');
    expect(errorKey('A record cannot be moved to another academy')).toBe('err.moveAcademy');
    expect(errorKey('An account cannot change its academy')).toBe('err.moveAcademy');
  });
});
