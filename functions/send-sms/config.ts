import { getEnvOptions } from '@constructive-io/graphql-env';

export type SmsProviderName = 'devsms' | 'twilio' | 'sns';

export type SmsOptions = {
  provider?: SmsProviderName;
  senderId?: string;
  requestTimeoutMs?: number;
  dryRun?: boolean;
  devsms?: {
    baseUrl?: string;
  };
};

type ConstructiveOptionsWithSms = {
  sms?: SmsOptions;
};

export const loadSmsOptions = (
  env: Record<string, string | undefined>,
  cwd: string = process.cwd()
): SmsOptions => {
  const options = getEnvOptions({}, cwd, env) as ConstructiveOptionsWithSms;
  return options.sms ?? {};
};
