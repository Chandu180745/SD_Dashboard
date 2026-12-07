import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PROPERTY_STATUSES,
  isValidEmail,
  isValidPhone,
  sanitizeAllowedValue,
  sanitizeAmount,
  sanitizeDateInput,
  sanitizeEmail,
  sanitizeEmailInput,
  sanitizeFilename,
  sanitizeLineTextInput,
  sanitizeMultilineInput,
  sanitizeMultilineText,
  sanitizeNumericInput,
  sanitizePersonNameInput,
  sanitizePhone,
  sanitizePhoneInput,
  sanitizeSearchQuery,
  sanitizeText,
} from '../utils/sanitize';

describe('Input form sanitization utilities', () => {
  it('strips HTML tags, control characters, and normalizes whitespace in single-line text', () => {
    expect(sanitizeText('  <script>alert(1)</script> Ravi   Kumar \u0007 ')).toBe('alert(1) Ravi Kumar');
    expect(sanitizeText('<b>Villa 12</b>\nGachibowli')).toBe('Villa 12 Gachibowli');
    expect(sanitizeText('abc'.repeat(200), 20)).toHaveLength(20);
  });

  it('preserves line breaks in multiline notes while stripping unsafe tags', () => {
    const cleaned = sanitizeMultilineText('Line 1<img src=x onerror=alert(1)>\r\n\r\n\r\nLine 2  ');
    expect(cleaned).toBe('Line 1\n\nLine 2');
  });

  it('normalizes and validates emails', () => {
    expect(sanitizeEmail('  Admin@SDConsulting.IN ')).toBe('admin@sdconsulting.in');
    expect(isValidEmail('admin@sdconsulting.in')).toBe(true);
    expect(isValidEmail('')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
  });

  it('sanitizes phone numbers, dates, filenames, and search queries', () => {
    expect(sanitizePhone('+91 (98490) 55120<script>')).toBe('+91 (98490) 55120');
    expect(sanitizeDateInput('2026-11-15')).toBe('2026-11-15');
    expect(sanitizeDateInput('2026-02-31')).toBeNull();
    expect(sanitizeDateInput('bad-date')).toBeNull();
    expect(sanitizeFilename('../../etc/passwd?bad*name.pdf')).toBe('passwd_bad_name.pdf');
    expect(sanitizeSearchQuery('  <b>SDC-0001</b>  ')).toBe('SDC-0001');
  });

  it('enforces enum allowlists and non-negative numeric amounts', () => {
    expect(sanitizeAllowedValue('Occupied', ALLOWED_PROPERTY_STATUSES, 'Vacant')).toBe('Occupied');
    expect(sanitizeAllowedValue('HackedStatus', ALLOWED_PROPERTY_STATUSES, 'Vacant')).toBe('Vacant');
    expect(sanitizeAmount('-1500')).toBe(0);
    expect(sanitizeAmount('₹24,500.75')).toBe(24500.75);
  });

  it('blocks disallowed characters live during form typing', () => {
    expect(sanitizePhoneInput('+91 abc 98490+55120!')).toBe('+91 9849055120');
    expect(isValidPhone('+91 98490 55120')).toBe(true);
    expect(isValidPhone('123')).toBe(false);
    expect(isValidPhone('')).toBe(true);

    expect(sanitizePersonNameInput('Ravi123 Kumar@#$')).toBe('Ravi Kumar');
    expect(sanitizePersonNameInput('Sanija Dasari · Advisor')).toBe('Sanija Dasari · Advisor');

    expect(sanitizeEmailInput('Admin <Bad>@Example.IN ')).toBe('admin@example.in');
    expect(sanitizeEmailInput('User(name)@Mail@com')).toBe('username@mailcom');

    expect(sanitizeNumericInput('12abc-50.759e+')).toBe('1250.75');
    expect(sanitizeNumericInput('00450')).toBe('450');

    expect(sanitizeLineTextInput('  Flat <402>\nKPHB  ')).toBe('Flat 402 KPHB ');
    expect(sanitizeMultilineInput('Line 1<b>\r\n\r\n\r\nLine 2')).toBe('Line 1\n\nLine 2');
  });
});
