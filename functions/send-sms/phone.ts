import type { CountryCode } from 'libphonenumber-js';
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString
} from 'libphonenumber-js';

const hasInvalidPhoneCharacters = (value: string): boolean =>
  /[^\d+().\s-]/.test(value);

const normalizeCountryCallingCode = (phoneCc: unknown): string => {
  if (typeof phoneCc !== 'string' || phoneCc.trim().length === 0) {
    throw new Error('Missing required field: phone_cc');
  }

  const digits = phoneCc.replace(/\D/g, '');
  if (!/^[1-9]\d{0,2}$/.test(digits)) {
    throw new Error('Invalid phone country code');
  }
  return digits;
};

const countryForCallingCode = (callingCode: string): CountryCode | undefined =>
  getCountries().find((country) => getCountryCallingCode(country) === callingCode);

const ensureValidE164 = (value: string): string => {
  if (!/^\+[1-9]\d{7,14}$/.test(value)) {
    throw new Error('Invalid phone number');
  }
  return value;
};

export const normalizePhone = (phone: unknown): string => {
  if (typeof phone !== 'string' || phone.trim().length === 0) {
    throw new Error('Missing required field: phone');
  }
  if (hasInvalidPhoneCharacters(phone)) {
    throw new Error('Invalid phone number');
  }

  const parsed = parsePhoneNumberFromString(phone);
  if (parsed?.isValid()) {
    return parsed.number;
  }

  const compact = phone.replace(/[().\s-]/g, '');
  return ensureValidE164(compact);
};

export const normalizePhoneParts = (phoneCc: unknown, phoneNumber: unknown): string => {
  const callingCode = normalizeCountryCallingCode(phoneCc);
  if (typeof phoneNumber !== 'string' || phoneNumber.trim().length === 0) {
    throw new Error('Missing required field: phone_number');
  }
  if (hasInvalidPhoneCharacters(phoneNumber) || phoneNumber.includes('+')) {
    throw new Error('Invalid phone number');
  }

  const country = countryForCallingCode(callingCode);
  if (country) {
    const parsedNational = parsePhoneNumberFromString(phoneNumber, country);
    if (parsedNational?.isValid() && parsedNational.countryCallingCode === callingCode) {
      return parsedNational.number;
    }
  }

  const nationalDigits = phoneNumber.replace(/\D/g, '');
  const candidates = [nationalDigits, nationalDigits.replace(/^0+/, '')]
    .filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);

  for (const candidate of candidates) {
    const parsed = parsePhoneNumberFromString(`+${callingCode}${candidate}`);
    if (parsed?.isValid()) {
      return parsed.number;
    }
  }

  return ensureValidE164(`+${callingCode}${candidates[0] ?? ''}`);
};

export const maskPhone = (phone: string): string => {
  if (phone.length <= 8) {
    return `${phone.slice(0, 2)}***${phone.slice(-2)}`;
  }
  return `${phone.slice(0, 5)}***${phone.slice(-4)}`;
};
