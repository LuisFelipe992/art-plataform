import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  clearDigitalCart,
  loadDigitalCart,
  removeFromDigitalCart,
  type DigitalCartItem,
} from '@/modules/cart/cartStore';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { SandboxPaymentProvider } from '@/modules/payments/paymentProvider';
import { supabase } from '@/lib/supabase';

export function CheckoutPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const navigate = useNavigate();
  const [items, setItems] = useState<DigitalCartItem[]>(() => loadDigitalCart(store.id));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pixCode, setPixCode] = useState<string | null>(null);

  const subtotal = items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);

  function handleRemove(productId: string) {
    setItems(removeFromDigitalCart(store.id, productId));
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { data, error: fnErr } = await supabase.functions.invoke('create-digital-checkout', {
        body: {
          storeId: store.id,
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          customerName: name,
          customerEmail: email,
        },
      });

      if (fnErr || !data?.orderId) {
        let msg = fnErr?.message ?? data?.error ?? 'Erro ao criar pedido.';
        if (fnErr && typeof (fnErr as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function') {
          try {
            const errBody = await (fnErr as { context: { json: () => Promise<{ error?: string }> } }).context.json();
            if (errBody?.error) msg = errBody.error;
          } catch {
            // fallback
          }
        }
        throw new Error(msg);
      }

      const sandbox = new SandboxPaymentProvider();
      const pix = await sandbox.createPixPayment({
        orderId: data.orderId,
        amount: Number(data.total),
        currency: store.default_currency,
        idempotencyKey: data.orderId,
        payerEmail: email,
      });

      setPixCode(data.pixQrCodeText ?? pix.pixQrCodeText);
      clearDigitalCart(store.id);
      setItems([]);

      navigate(`/loja/${store.slug}/pedido/${data.orderId}?token=${encodeURIComponent(data.guestAccessToken)}`, {
        state: { pixQrCodeText: data.pixQrCodeText ?? pix.pixQrCodeText },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao finalizar checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="checkout-title">
      <h1 id="checkout-title">Carrinho & Checkout de Produtos Digitais</h1>
      <p className="muted">
        Compra sem necessidade de cadastro prévio. O valor final é recalculado no servidor.
      </p>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      )}

      {pixCode && (
        <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
          <strong>Pix Sandbox gerado:</strong> <code>{pixCode}</code>
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ marginTop: '1.5rem' }}>
          <p className="muted">Seu carrinho de produtos digitais está vazio.</p>
          <Link to={`/loja/${store.slug}/catalogo`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            Explorar catálogo
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <div>
            <h2>Itens no Carrinho</h2>
            <ul className="store-list">
              {items.map((item) => (
                <li key={item.productId} className="store-item">
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">
                      {item.quantity}x R$ {item.unitPrice.toFixed(2)}
                    </div>
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => handleRemove(item.productId)}>
                    Remover
                  </button>
                </li>
              ))}
            </ul>
            <p style={{ marginTop: '1rem', fontSize: '1.125rem' }}>
              <strong>Subtotal estimado: R$ {subtotal.toFixed(2)}</strong>
            </p>
          </div>

          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleCheckout}>
            <h2>Dados para Entrega Digital</h2>
            <div className="field">
              <label htmlFor="guest-name">Nome completo</label>
              <input id="guest-name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="guest-email">E-mail para recebimento do link seguro</label>
              <input id="guest-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Processando...' : 'Gerar pedido e Pix'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
