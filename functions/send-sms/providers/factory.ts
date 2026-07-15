import type { SmsOptions } from '../config';
import { DevSmsProvider } from './devsms';
import type { SmsProvider } from './types';

export type SmsProviderFactoryOptions = {
  nodeEnv?: string;
  fetchImpl?: typeof fetch;
};

const getRequestTimeoutMs = (options: SmsOptions): number =>
  options.requestTimeoutMs ?? 5000;

export const assertProviderAllowed = (
  options: SmsOptions,
  factoryOptions: SmsProviderFactoryOptions = {}
): void => {
  if (factoryOptions.nodeEnv === 'production' && options.provider === 'devsms') {
    throw new Error('SMS_PROVIDER=devsms is not allowed when NODE_ENV=production');
  }
};

export const createSmsProvider = (
  options: SmsOptions,
  factoryOptions: SmsProviderFactoryOptions = {}
): SmsProvider => {
  assertProviderAllowed(options, factoryOptions);

  if (!options.provider) {
    throw new Error('Missing SMS provider configuration: options.sms.provider');
  }

  switch (options.provider) {
    case 'devsms': {
      const baseUrl = options.devsms?.baseUrl;
      if (!baseUrl) {
        throw new Error('Missing DevSms base URL configuration: options.sms.devsms.baseUrl');
      }
      return new DevSmsProvider({
        baseUrl,
        requestTimeoutMs: getRequestTimeoutMs(options),
        fetchImpl: factoryOptions.fetchImpl
      });
    }
    case 'twilio':
    case 'sns':
      throw new Error(`Unsupported SMS provider: ${options.provider}`);
    default:
      throw new Error(`Unsupported SMS provider: ${String(options.provider)}`);
  }
};
