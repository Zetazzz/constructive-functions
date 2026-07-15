import { normalizePhone, normalizePhoneParts } from '../phone';

describe('phone normalization', () => {
  it('normalizes international phone strings to E.164', () => {
    expect(normalizePhone('+1 (415) 555-0123')).toBe('+14155550123');
  });

  it('normalizes phone_cc + national phone_number with trunk prefix', () => {
    expect(normalizePhoneParts('+44', '020 7946 0018')).toBe('+442079460018');
  });

  it('normalizes another country code with a leading national zero', () => {
    expect(normalizePhoneParts('81', '03-1234-5678')).toBe('+81312345678');
  });

  it('rejects empty phone values', () => {
    expect(() => normalizePhone('')).toThrow('Missing required field: phone');
    expect(() => normalizePhoneParts('1', '')).toThrow('Missing required field: phone_number');
  });

  it('rejects invalid phone characters', () => {
    expect(() => normalizePhone('+1 415 CALL NOW')).toThrow('Invalid phone number');
    expect(() => normalizePhoneParts('1', '415-555-ABCD')).toThrow('Invalid phone number');
  });
});
