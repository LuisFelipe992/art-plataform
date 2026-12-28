import { describe, it, expect, beforeEach } from 'vitest';
import { addToDigitalCart, clearDigitalCart, loadDigitalCart, removeFromDigitalCart } from '@/modules/cart/cartStore';
import { SandboxPaymentProvider } from '@/modules/payments/paymentProvider';

describe('Sprint 4 — Carrinho Isolado e PaymentProvider Sandbox', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('isola carrinhos por store_id e calcula quantidades corretamente', () => {
    addToDigitalCart('store-a', {
      productId: 'p1',
      title: 'Arte A',
      slug: 'arte-a',
      unitPrice: 50,
      currency: 'BRL',
    });
    addToDigitalCart('store-a', {
      productId: 'p1',
      title: 'Arte A',
      slug: 'arte-a',
      unitPrice: 50,
      currency: 'BRL',
    });
    addToDigitalCart('store-b', {
      productId: 'p2',
      title: 'Arte B',
      slug: 'arte-b',
      unitPrice: 80,
      currency: 'BRL',
    });

    expect(loadDigitalCart('store-a')).toHaveLength(1);
    expect(loadDigitalCart('store-a')[0].quantity).toBe(2);
    expect(loadDigitalCart('store-b')).toHaveLength(1);

    removeFromDigitalCart('store-a', 'p1');
    expect(loadDigitalCart('store-a')).toHaveLength(0);
    expect(loadDigitalCart('store-b')).toHaveLength(1);

    clearDigitalCart('store-b');
    expect(loadDigitalCart('store-b')).toHaveLength(0);
  });

  it('SandboxPaymentProvider gera Pix dinâmico com idempotencyKey', async () => {
    const provider = new SandboxPaymentProvider();
    const res = await provider.createPixPayment({
      orderId: 'ord-1',
      amount: 120,
      currency: 'BRL',
      idempotencyKey: 'idem-1234567890abcdef',
      payerEmail: 'cliente@teste.com',
    });
    expect(res.status).toBe('pending');
    expect(res.pixQrCodeText).toContain('120.00');
  });
});
