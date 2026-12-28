export interface CreatePixPaymentInput {
  orderId: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  payerEmail: string;
}

export interface PixPaymentResult {
  providerPaymentId: string;
  status: 'pending' | 'paid';
  pixQrCodeText: string;
  expiresAt: string;
}

export interface PaymentStatusResult {
  providerPaymentId: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded' | 'unknown';
}

export interface PaymentProvider {
  readonly providerName: string;
  createPixPayment(input: CreatePixPaymentInput): Promise<PixPaymentResult>;
  getPaymentStatus(providerPaymentId: string): Promise<PaymentStatusResult>;
}

export class SandboxPaymentProvider implements PaymentProvider {
  readonly providerName = 'sandbox';

  async createPixPayment(input: CreatePixPaymentInput): Promise<PixPaymentResult> {
    const providerPaymentId = `sbx_${input.idempotencyKey.slice(0, 16)}`;
    return {
      providerPaymentId,
      status: 'pending',
      pixQrCodeText: `00020126580014BR.GOV.BCB.PIX0136${providerPaymentId}5204000053039865406${input.amount.toFixed(2)}5802BR`,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };
  }

  async getPaymentStatus(providerPaymentId: string): Promise<PaymentStatusResult> {
    return { providerPaymentId, status: 'pending' };
  }
}
