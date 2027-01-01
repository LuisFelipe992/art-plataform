import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  clearDigitalCart,
  loadDigitalCart,
  removeFromDigitalCart,
  type DigitalCartItem,
} from '@/modules/cart/cartStore';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { supabase } from '@/lib/supabase';
import { saveRecentOrder } from './recentOrdersStore';

interface PublicPaymentMethod {
  id: string;
  provider: string;
  external_account_reference: string | null;
  details: Record<string, string>;
}

const LABELS: Record<string, string> = {
  mercado_pago: 'Pix Instantâneo (Mercado Pago • R$)',
  pix_manual: 'Pix (Chave do Lojista • R$)',
  bank_transfer: 'Transferência Bancária (R$)',
  paypal: 'PayPal',
  lemon_squeezy: 'Cartão Internacional / Apple Pay / PayPal (US$)',
  wise_manual: 'Wise Direto / Transferência Internacional (US$)',
};

export function CheckoutPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const navigate = useNavigate();
  const [items, setItems] = useState<DigitalCartItem[]>(() => loadDigitalCart(store.id));
  const [methods, setMethods] = useState<PublicPaymentMethod[]>([]);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtotal = items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const selectedMethod = methods.find((m) => m.id === selectedMethodId) ?? null;
  const isUsdSelected =
    selectedMethod?.provider === 'lemon_squeezy' || selectedMethod?.provider === 'wise_manual';
  const usdRate = Number(selectedMethod?.details?.usd_rate ?? 5.7) || 5.7;
  const estimatedUsd = Math.max(1, subtotal / usdRate);

  useEffect(() => {
    supabase
      .from('payment_connections')
      .select('id, provider, external_account_reference, details')
      .eq('store_id', store.id)
      .eq('status', 'active')
      .in('provider', ['mercado_pago', 'pix_manual', 'bank_transfer', 'paypal', 'lemon_squeezy', 'wise_manual'])
      .then(({ data }) => {
        const list = (data ?? []) as PublicPaymentMethod[];
        setMethods(list);
        if (list.length > 0) setSelectedMethodId(list[0].id);
      });
  }, [store.id]);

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
          paymentConnectionId: selectedMethodId || undefined,
          redirectBaseUrl: `${window.location.origin}/loja/${store.slug}/pedido`,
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

      saveRecentOrder(store.id, {
        orderId: data.orderId,
        orderNumber: data.orderNumber ?? data.orderId,
        guestToken: data.guestAccessToken,
        createdAt: new Date().toISOString(),
      });

      clearDigitalCart(store.id);
      setItems([]);

      navigate(`/loja/${store.slug}/pedido/${data.orderId}?token=${encodeURIComponent(data.guestAccessToken)}`);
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
              {isUsdSelected && (
                <span className="muted" style={{ display: 'block', fontSize: '0.9rem' }}>
                  Pagamento internacional calculado em USD no servidor (~US$ {estimatedUsd.toFixed(2)} ou preço fixo em USD do item).
                </span>
              )}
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

            {methods.length > 0 && (
              <div className="field">
                <label htmlFor="guest-payment">Forma de pagamento</label>
                <select
                  id="guest-payment"
                  value={selectedMethodId}
                  onChange={(e) => setSelectedMethodId(e.target.value)}
                  style={{ minHeight: '44px', padding: '0.5rem' }}
                >
                  {methods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {LABELS[m.provider] ?? m.provider}
                      {m.details?.holder_name ? ` (${m.details.holder_name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Gerando pedido...' : 'Finalizar pedido'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
