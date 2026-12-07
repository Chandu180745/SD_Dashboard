import type {
  DocumentType,
  ExpensePaymentStatus,
  PropertyStatus,
  TenantStatus,
} from '../types/domain';
import { sanitizePositiveAmount } from './financials';

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<\/?[a-zA-Z][^>]*>/g;
const ANGLE_BRACKETS_RE = /[<>]/g;
const MULTI_SPACE_RE = /[ \t]{2,}/g;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_CHARS_RE = /[^a-zA-Z0-9.!#$%&'*+/=?^_`{|}~@-]/g;
const PERSON_NAME_DISALLOWED_RE = /[^\p{L}\s.'&,\-·]/gu;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Strips control characters, HTML tags, and excessive horizontal whitespace
 * from single-line text inputs before persistence or rendering.
 */
export function sanitizeText(value: unknown, maxLength = 300): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Live-typing filter for single-line text inputs: strips control chars, angle
 * brackets, and line breaks while allowing natural spaces between words.
 */
export function sanitizeLineTextInput(value: unknown, maxLength = 300): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trimStart();
  return cleaned.slice(0, maxLength);
}

/**
 * Live-typing filter for person/signatory names: keeps letters, spaces, and
 * standard name punctuation (.'&,-·) while blocking digits and symbols.
 */
export function sanitizePersonNameInput(value: unknown, maxLength = 150): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(PERSON_NAME_DISALLOWED_RE, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trimStart();
  return cleaned.slice(0, maxLength);
}

/**
 * Live-typing filter for multi-line notes: strips control chars and angle
 * brackets while preserving trailing spaces/newlines mid-typing.
 */
export function sanitizeMultilineInput(value: unknown, maxLength = 2000): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  return cleaned.slice(0, maxLength);
}

/**
 * Sanitizes multi-line notes while preserving intentional line breaks.
 */
export function sanitizeMultilineText(value: unknown, maxLength = 2000): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Live-typing filter and normalizer for email inputs: strips whitespace and
 * disallowed email characters and allows at most one @ symbol.
 */
export function sanitizeEmailInput(value: unknown): string {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(EMAIL_CHARS_RE, '')
    .toLowerCase();
  const atIndex = cleaned.indexOf('@');
  const singleAt =
    atIndex >= 0
      ? `${cleaned.slice(0, atIndex + 1)}${cleaned.slice(atIndex + 1).replace(/@/g, '')}`
      : cleaned;
  return singleAt.slice(0, 254);
}

/**
 * Normalizes and cleans an email address.
 */
export function sanitizeEmail(value: unknown): string {
  return String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .slice(0, 254);
}

export function isValidEmail(email: string): boolean {
  if (!email) return true; // optional email fields
  return EMAIL_RE.test(email);
}

/**
 * Live-typing filter for phone inputs: blocks alphabets/symbols immediately,
 * keeping only digits, leading +, hyphens, parentheses, and single spaces.
 */
export function sanitizePhoneInput(value: unknown): string {
  const filtered = String(value ?? '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/[^0-9+\-()\s]/g, '');
  const singleLeadingPlus = filtered.startsWith('+')
    ? `+${filtered.slice(1).replace(/\+/g, '')}`
    : filtered.replace(/\+/g, '');
  return singleLeadingPlus.replace(MULTI_SPACE_RE, ' ').trimStart().slice(0, 30);
}

/**
 * Keeps only phone-safe characters (+, digits, spaces, parentheses, hyphens).
 */
export function sanitizePhone(value: unknown): string {
  return sanitizePhoneInput(value).trim();
}

export function isValidPhone(phone: string): boolean {
  const clean = sanitizePhone(phone);
  if (!clean) return true; // optional phone fields
  const digits = clean.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Live-typing filter for non-negative currency/numeric inputs: blocks letters
 * (including e/E), negative signs, and extra decimal points.
 */
export function sanitizeNumericInput(
  value: unknown,
  options?: { allowDecimal?: boolean; maxLength?: number }
): string {
  const allowDecimal = options?.allowDecimal ?? true;
  const maxLength = options?.maxLength ?? 12;
  const raw = String(value ?? '');
  const stripped = allowDecimal ? raw.replace(/[^0-9.]/g, '') : raw.replace(/[^0-9]/g, '');
  let result = stripped;
  if (allowDecimal && stripped.includes('.')) {
    const dotIdx = stripped.indexOf('.');
    const intPart = stripped.slice(0, dotIdx).replace(/^0+(\d)/, '$1') || '0';
    const fracPart = stripped.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
    result = `${intPart}.${fracPart}`;
  } else {
    result = stripped.replace(/^0+(\d)/, '$1');
  }
  return result.slice(0, maxLength);
}

/**
 * Validates YYYY-MM-DD calendar date strings; returns null when empty or invalid.
 */
export function sanitizeDateInput(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw || !DATE_ISO_RE.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === raw ? raw : null;
}

export function sanitizeFilename(value: unknown, fallback = 'document'): string {
  const base = String(value ?? '')
    .split(/[/\\]/)
    .pop() ?? '';
  const cleaned = base
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\.\.+/g, '.')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 160);
  return cleaned || fallback;
}

export function sanitizeSearchQuery(value: unknown): string {
  return sanitizeText(value, 120);
}

export function sanitizeAllowedValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  const candidate = String(value ?? '').trim() as T;
  return allowed.includes(candidate) ? candidate : fallback;
}

export function sanitizeAmount(value: unknown): number {
  return sanitizePositiveAmount(typeof value === 'number' ? value : String(value ?? '0'));
}

export const ALLOWED_PROPERTY_STATUSES: readonly PropertyStatus[] = [
  'Occupied',
  'Vacant',
  'Under Maintenance',
  'Inactive',
];

export const ALLOWED_PROPERTY_TYPES: readonly string[] = [
  'Apartment',
  'Villa',
  'Independent House',
  'Commercial',
  'Plot / Other',
];

export const ALLOWED_TENANT_STATUSES: readonly TenantStatus[] = [
  'Active',
  'Notice Period',
  'Past',
];

export const ALLOWED_PAYMENT_MODES: readonly string[] = [
  'UPI',
  'NEFT',
  'Bank Transfer',
  'Cheque',
  'Cash',
];

export const ALLOWED_EXPENSE_CATEGORIES: readonly string[] = [
  'Repairs',
  'Society Charges',
  'Plumbing & Appliances',
  'Upkeep',
  'Painting',
  'Property Tax',
  'Utilities',
  'Other',
];

export const ALLOWED_EXPENSE_STATUSES: readonly ExpensePaymentStatus[] = ['Paid', 'Pending'];

export const ALLOWED_DOCUMENT_TYPES: readonly DocumentType[] = [
  'Rental Agreement',
  'Expense Receipt',
  'Maintenance Bill',
  'Other',
];
