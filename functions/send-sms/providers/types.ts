export type SmsPurpose = 'sign_in_otp' | 'mfa_verification';

export type SmsSendRequest = {
  to: string;
  body: string;
  senderId?: string;
  metadata?: {
    jobId?: string;
    databaseId?: string;
    purpose: SmsPurpose;
  };
};

export type SmsSendResult = {
  provider: string;
  messageId: string;
  status: 'queued' | 'sent' | 'delivered' | 'unknown';
};

export interface SmsProvider {
  send(request: SmsSendRequest): Promise<SmsSendResult>;
}
