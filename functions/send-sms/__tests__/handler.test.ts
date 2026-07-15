let handler: any;
import { createMockContext } from '../../../tests/helpers/mock-context';

const mockGetEnvOptions = jest.fn();

jest.mock('@constructive-io/graphql-env', () => ({
  getEnvOptions: mockGetEnvOptions
}), { virtual: true });

const smsConfig = (overrides: Record<string, unknown> = {}) => ({
  provider: 'devsms',
  senderId: 'TestSender',
  requestTimeoutMs: 5000,
  dryRun: false,
  devsms: {
    baseUrl: 'http://devsms:4000'
  },
  ...overrides
});

const mockSuccessfulFetch = () => {
  const fetchMock = jest.fn().mockResolvedValue(
    new Response(JSON.stringify({
      id: 'row_123',
      provider: 'twilio',
      provider_message_id: 'SM123',
      status: 'queued'
    }), {
      status: 201,
      headers: { 'content-type': 'application/json' }
    })
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
};

describe('send-sms handler', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockGetEnvOptions.mockReturnValue({ sms: smsConfig() });
    mockSuccessfulFetch();
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- reload after jest.resetModules() so the env mock is applied per test.
    handler = require('../handler').default;
  });

  it('sends sms_otp_code payloads through DevSmsProvider', async () => {
    const ctx = createMockContext({
      env: {
        SMS_PROVIDER: 'devsms',
        DEVSMS_BASE_URL: 'http://devsms:4000'
      }
    });

    const result = await handler({
      sms_type: 'sms_otp_code',
      phone: '+1 (415) 555-0123',
      code: '123456'
    }, ctx as any);

    expect(result).toEqual({
      complete: true,
      provider: 'devsms',
      messageId: 'SM123',
      status: 'queued'
    });
    expect(mockGetEnvOptions).toHaveBeenCalledWith({}, expect.any(String), ctx.env);
    expect(global.fetch).toHaveBeenCalledWith(
      'http://devsms:4000/api/sms/send/twilio',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          From: 'TestSender',
          To: '+14155550123',
          Body: 'Your sign-in code is 123456. Do not share this code.'
        })
      })
    );
  });

  it('sends mfa_verification_code payloads through DevSmsProvider', async () => {
    const result = await handler({
      sms_type: 'mfa_verification_code',
      user_id: 'user-1',
      phone_cc: '44',
      phone_number: '020 7946 0018',
      code: '654321'
    }, createMockContext() as any);

    expect(result).toEqual(expect.objectContaining({
      complete: true,
      provider: 'devsms',
      messageId: 'SM123'
    }));
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({
          From: 'TestSender',
          To: '+442079460018',
          Body: 'Your verification code is 654321. Do not share this code.'
        })
      })
    );
  });

  it('preserves a six-digit code with leading zero', async () => {
    await handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123',
      code: '012345'
    }, createMockContext() as any);

    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: expect.stringContaining('012345')
      })
    );
  });

  it('throws for unknown sms_type', async () => {
    await expect(handler({
      sms_type: 'unknown',
      phone: '+14155550123',
      code: '123456'
    } as any, createMockContext() as any)).rejects.toThrow('Unsupported sms_type: unknown');
  });

  it('throws for missing code', async () => {
    await expect(handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123'
    } as any, createMockContext() as any)).rejects.toThrow('code must be a six-digit string');
  });

  it('throws for invalid phone numbers', async () => {
    await expect(handler({
      sms_type: 'sms_otp_code',
      phone: 'not-a-phone',
      code: '123456'
    }, createMockContext() as any)).rejects.toThrow('Invalid phone number');
  });

  it('throws when provider is missing outside dry-run', async () => {
    mockGetEnvOptions.mockReturnValue({ sms: { requestTimeoutMs: 5000, dryRun: false } });

    await expect(handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123',
      code: '123456'
    }, createMockContext() as any)).rejects.toThrow('Missing SMS provider configuration');
  });

  it('rejects devsms in production', async () => {
    const ctx = createMockContext({ env: { NODE_ENV: 'production' } });

    await expect(handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123',
      code: '123456'
    }, ctx as any)).rejects.toThrow('SMS_PROVIDER=devsms is not allowed');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('dry-run validates and renders without sending', async () => {
    mockGetEnvOptions.mockReturnValue({ sms: { dryRun: true } });

    const result = await handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123',
      code: '123456'
    }, createMockContext() as any);

    expect(result).toEqual({ complete: true, dryRun: true });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does not log code, body, or full phone number', async () => {
    mockGetEnvOptions.mockReturnValue({ sms: { dryRun: true } });
    const ctx = createMockContext();

    await handler({
      sms_type: 'sms_otp_code',
      phone: '+14155550123',
      code: '012345'
    }, ctx as any);

    const logOutput = JSON.stringify((ctx.log.info as jest.Mock).mock.calls);
    expect(logOutput).not.toContain('012345');
    expect(logOutput).not.toContain('Your sign-in code');
    expect(logOutput).not.toContain('+14155550123');
    expect(logOutput).toContain('+1415***0123');
  });
});
