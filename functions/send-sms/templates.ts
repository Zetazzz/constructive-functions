export type SmsType = 'sms_otp_code' | 'mfa_verification_code';

const SMS_TEMPLATES: Record<SmsType, string> = {
  sms_otp_code: 'Your sign-in code is {code}. Do not share this code.',
  mfa_verification_code: 'Your verification code is {code}. Do not share this code.'
};

export const renderSmsBody = (smsType: SmsType, code: string): string =>
  SMS_TEMPLATES[smsType].replace('{code}', code);
