import { describe, expect, it } from 'vitest';
import { errorKey, passwordProblem } from '../src/lib/errors';
import { T } from '../src/lib/strings';

describe('Arabic error mapping', () => {
  const cases: [string, string][] = [
    ['duplicate key value violates unique constraint "students_name_birth_unique"', 'err.dupStudent'],
    ['duplicate key value violates unique constraint "class_students_one_class"', 'err.oneClass'],
    ['duplicate key value violates unique constraint "parent_students_pkey"', 'err.dupLink'],
    ['The last administrator cannot be demoted or blocked', 'err.lastAdminDemote'],
    ['The last administrator cannot be deleted', 'err.lastAdminDelete'],
    ['new row violates row-level security policy for table "lessons"', 'err.denied'],
    ['Invalid login credentials', 'err.badLogin'],
    ['Email not confirmed', 'err.notConfirmed'],
    ['User already registered', 'err.emailTaken'],
    ['Failed to fetch', 'err.network'],
    ['email rate limit exceeded', 'err.rateLimit'],
    ['New password should be different from the old password.', 'err.samePassword'],
  ];
  for (const [msg, key] of cases) it(`${msg.slice(0, 50)} -> ${key}`, () => expect(errorKey(msg)).toBe(key));
  it('every mapped key has Arabic and English text', () => {
    for (const [, key] of cases) { const v = (T as Record<string, readonly [string, string]>)[key]; expect(v?.[0]).toMatch(/[؀-ۿ]/); expect(v?.[1].length).toBeGreaterThan(5); }
  });
  it('unknown messages are left alone', () => expect(errorKey('something odd')).toBeNull());
});
describe('password rule', () => {
  it('rejects short', () => expect(passwordProblem('abc123')).toBe('short'));
  it('rejects no digit', () => expect(passwordProblem('abcdefghijkl')).toBe('letters'));
  it('accepts letters+digits', () => expect(passwordProblem('quran2026ok')).toBeNull());
});
