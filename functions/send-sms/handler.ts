import type { FunctionHandler } from '@constructive-io/fn-runtime';

import { loadSmsOptions } from './config';
import { maskPhone, normalizePhone, normalizePhoneParts } from './phone';
import { assertProviderAllowed, createSmsProvider } from './providers/factory';
import type { SmsPurpose, SmsSendRequest } from './providers/types';
import { renderSmsBody, type SmsType } from './templates';

type SendSmsParams =
  | {
      sms_type: 'sms_otp_code';
      phone: string;
      code: string;
    }
  | {
      sms_type: 'mfa_verification_code';
      user_id: string;
      phone_cc: string;
      phone_number: string;
      code: string;
    };

type NormalizedSmsJob = {
  smsType: SmsType;
  to: string;
  code: string;
  purpose: SmsPurpose;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const requireSixDigitCode = (value: unknown): string => {
  if (typeof value !== 'string' || !/^\d{6}$/.test(value)) {
    throw new Error('Invalid SMS verification code: code must be a six-digit string');
  }
  return value;
};

const normalizePayload = (params: unknown): NormalizedSmsJob => {
  if (!isRecord(params)) {
    throw new Error('Invalid send-sms payload');
  }

  switch (params.sms_type) {
    case 'sms_otp_code':
      return {
        smsType: 'sms_otp_code',
        to: normalizePhone(params.phone),
        code: requireSixDigitCode(params.code),
        purpose: 'sign_in_otp'
      };
    case 'mfa_verification_code':
      return {
        smsType: 'mfa_verification_code',
        to: normalizePhoneParts(params.phone_cc, params.phone_number),
        code: requireSixDigitCode(params.code),
        purpose: 'mfa_verification'
      };
    default:
      throw new Error(`Unsupported sms_type: ${String(params.sms_type)}`);
  }
};

const buildSmsRequest = (
  normalized: NormalizedSmsJob,
  senderId: string | undefined,
  jobId: string | undefined,
  databaseId: string | undefined
): SmsSendRequest => ({
  to: normalized.to,
  body: renderSmsBody(normalized.smsType, normalized.code),
  ...(senderId && { senderId }),
  metadata: {
    jobId,
    databaseId,
    purpose: normalized.purpose
  }
});

const handler: FunctionHandler<SendSmsParams> = async (params, context) => {
  const normalized = normalizePayload(params);
  const options = loadSmsOptions(context.env);
  const jobId = context.job?.jobId;
  const databaseId = context.job?.databaseId;
  const maskedPhone = maskPhone(normalized.to);
  const providerName = options.provider;

  assertProviderAllowed(options, { nodeEnv: context.env.NODE_ENV });

  context.log.info('[send-sms] Processing request', {
    jobId,
    databaseId,
    smsType: normalized.smsType,
    maskedPhone,
    provider: providerName
  });

  const request = buildSmsRequest(normalized, options.senderId, jobId, databaseId);

  if (options.dryRun) {
    context.log.info('[send-sms] Dry run complete; provider send skipped', {
      jobId,
      databaseId,
      smsType: normalized.smsType,
      maskedPhone,
      provider: providerName,
      dryRun: true
    });
    return {
      complete: true,
      dryRun: true
    };
  }

  const provider = createSmsProvider(options, {
    nodeEnv: context.env.NODE_ENV
  });
  const result = await provider.send(request);

  context.log.info('[send-sms] Provider accepted message', {
    jobId,
    databaseId,
    smsType: normalized.smsType,
    maskedPhone,
    provider: result.provider,
    providerMessageId: result.messageId,
    status: result.status
  });

  return {
    complete: true,
    provider: result.provider,
    messageId: result.messageId,
    status: result.status
  };
};

export { buildSmsRequest, normalizePayload };
export type { SendSmsParams };
export default handler;
