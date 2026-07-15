import type { SmsProvider, SmsSendRequest, SmsSendResult } from './types';

export type DevSmsProviderOptions = {
  baseUrl: string;
  requestTimeoutMs: number;
  fetchImpl?: typeof fetch;
};

type DevSmsResponse = {
  id?: string;
  provider?: string;
  provider_message_id?: string;
  providerMessageId?: string;
  sid?: string;
  status?: string;
};

const DEVSMS_TWILIO_SEND_PATH = '/api/sms/send/twilio';

const normalizeBaseUrl = (baseUrl: string): string => {
  const trimmed = baseUrl.trim();
  if (!trimmed) {
    throw new Error('DevSmsProvider requires sms.devsms.baseUrl');
  }
  return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
};

const normalizeStatus = (status?: string): SmsSendResult['status'] => {
  if (status === 'queued' || status === 'sent' || status === 'delivered') {
    return status;
  }
  return 'unknown';
};

const getMessageId = (body: DevSmsResponse): string | undefined =>
  body.provider_message_id ?? body.providerMessageId ?? body.sid ?? body.id;

const readErrorBody = async (response: Response): Promise<string> => {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return '';
  }
};

export class DevSmsProvider implements SmsProvider {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: DevSmsProviderOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.requestTimeoutMs = options.requestTimeoutMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async send(request: SmsSendRequest): Promise<SmsSendResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${DEVSMS_TWILIO_SEND_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          ...(request.senderId && { From: request.senderId }),
          To: request.to,
          Body: request.body
        }),
        signal: controller.signal
      });
    } catch (err) {
      const error = err as Error;
      if (error.name === 'AbortError') {
        throw new Error(`DevSmsProvider timed out after ${this.requestTimeoutMs}ms`);
      }
      throw new Error(`DevSmsProvider request failed: ${error.message}`);
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const errorBody = await readErrorBody(response);
      throw new Error(
        `DevSmsProvider request failed with ${response.status}${errorBody ? `: ${errorBody}` : ''}`
      );
    }

    let body: DevSmsResponse;
    try {
      body = await response.json() as DevSmsResponse;
    } catch {
      throw new Error('DevSmsProvider returned invalid JSON');
    }

    const messageId = getMessageId(body);
    if (!messageId) {
      throw new Error('DevSmsProvider response missing message ID');
    }

    return {
      provider: 'devsms',
      messageId,
      status: normalizeStatus(body.status)
    };
  }
}

export { DEVSMS_TWILIO_SEND_PATH };
