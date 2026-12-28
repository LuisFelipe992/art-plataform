export interface TransactionalEmailInput {
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
}

export interface EmailProvider {
  readonly providerName: string;
  sendTransactionalEmail(input: TransactionalEmailInput): Promise<{ messageId: string }>;
}

export interface WhatsAppTemplateMessageInput {
  toPhoneE164: string;
  templateName: string;
  variables: string[];
  hasMarketingConsent: boolean;
  isTransactional: boolean;
}

export interface WhatsAppProvider {
  readonly providerName: string;
  sendTemplateMessage(input: WhatsAppTemplateMessageInput): Promise<{ messageId: string }>;
}

export class SandboxEmailProvider implements EmailProvider {
  readonly providerName = 'sandbox-email';

  async sendTransactionalEmail(input: TransactionalEmailInput): Promise<{ messageId: string }> {
    return {
      messageId: `sbx-mail-${input.to.length}-${Date.now()}`,
    };
  }
}
