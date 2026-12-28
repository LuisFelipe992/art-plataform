import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';

interface GuestOrderResponse {
  order: {
    id: string;
    store_id: string;
    order_number: string;
    status: string;
    total: number;
    paid_amount: number;
    currency: string;
  };
  items: Array<{ id: string; title_snapshot: string; quantity: number; line_total: number }>;
  grants: Array<{
    id: string;
    order_item_id: string;
    max_downloads: number;
    download_count: number;
    expires_at: string;
    revoked_at: string | null;
  }>;
  payments: Array<{
    id: string;
    payment_connection_id: string;
    provider: string;
    provider_payment_id: string;
    status: string;
    amount: number;
    currency: string;
  }>;
}

export function OrderStatusPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const { orderId } = useParams<{ orderId: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const guestToken = searchParams.get('token') ?? '';
  const initialPix = (location.state as { pixQrCodeText?: string } | null)?.pixQrCodeText ?? null;

  const [data, setData] = useState<GuestOrderResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(guestToken));
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadOrder() {
    if (!orderId || !guestToken) return;
    setLoading(true);
    setError(null);
    const { data: res, error: fnErr } = await supabase.functions.invoke('get-guest-order', {
      body: { orderId, guestAccessToken: guestToken },
    });
    setLoading(false);
    if (fnErr || !res?.order) {
      setError(fnErr?.message ?? res?.error ?? 'Não foi possível carregar o pedido.');
      return;
    }
    setData(res as GuestOrderResponse);
  }

  useEffect(() => {
    void loadOrder();
  }, [orderId, guestToken]);

  async function handleSimulateSandboxPayment() {
    if (!data?.payments[0]) return;
    setBusy(true);
    setError(null);
    setActionMsg(null);
    const pay = data.payments[0];
    const { error: whErr } = await supabase.functions.invoke('payment-webhook', {
      body: {
        storeId: data.order.store_id,
        connectionId: pay.payment_connection_id,
        provider: pay.provider,
        providerEventId: `sbx_evt_${Date.now()}`,
        providerPaymentId: pay.provider_payment_id,
        eventType: 'payment.paid',
        targetStatus: 'paid',
        amount: Number(pay.amount),
        currency: pay.currency,
      },
    });
    setBusy(false);
    if (whErr) {
      setError(whErr.message);
      return;
    }
    setActionMsg('Pagamento Pix Sandbox confirmado via webhook! Downloads liberados abaixo.');
    await loadOrder();
  }

  async function handleDownload(grantId: string) {
    setBusy(true);
    setError(null);
    const { data: dl, error: dlErr } = await supabase.functions.invoke('issue-download-url', {
      body: { grantId, guestAccessToken: guestToken },
    });
    setBusy(false);
    if (dlErr || !dl?.signedUrl) {
      let msg = dlErr?.message ?? dl?.error ?? 'Falha ao gerar link de download.';
      if (dlErr && typeof (dlErr as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function') {
        try {
          const body = await (dlErr as { context: { json: () => Promise<{ error?: string }> } }).context.json();
          if (body?.error) msg = body.error;
        } catch {
          // fallback para mensagem padrão
        }
      }
      setError(msg);
      return;
    }
    window.open(dl.signedUrl, '_blank', 'noopener,noreferrer');
    await loadOrder();
  }

  const sandboxPendingPayment = data?.payments.find(
    (p) => p.provider === 'sandbox' && p.status === 'pending'
  );

  return (
    <section className="card" aria-labelledby="order-status-title">
      <h1 id="order-status-title">Acompanhamento do Pedido</h1>
      <p className="muted">
        Referência: <code>{data?.order.order_number ?? orderId}</code>
      </p>

      {!guestToken && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          Token de acesso convidado ausente. Utilize o link seguro enviado ao seu e-mail ou faça login.
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      )}

      {actionMsg && (
        <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
          {actionMsg}
        </div>
      )}

      {loading ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Consultando status do pedido...</p>
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginTop: '1rem' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge">Status: {data.order.status}</span>
            <strong>
              Total: R$ {Number(data.order.total).toFixed(2)} (Pago: R$ {Number(data.order.paid_amount).toFixed(2)})
            </strong>
          </div>

          {data.order.status === 'pending_payment' && (
            <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1rem' }}>
              <h2 style={{ fontSize: '1.05rem' }}>Pagamento via Pix</h2>
              {initialPix && (
                <p style={{ wordBreak: 'break-all', fontSize: '0.85rem' }}>
                  <strong>Pix Copia e Cola:</strong> <code>{initialPix}</code>
                </p>
              )}
              {data.payments.length === 0 ? (
                <p className="muted">
                  Esta loja ainda não ativou uma conexão de pagamento (Sandbox ou Gateway) na aba "Pagamentos & Pix" do painel.
                </p>
              ) : sandboxPendingPayment ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void handleSimulateSandboxPayment()}
                >
                  {busy ? 'Confirmando...' : 'Simular confirmação Pix (Sandbox)'}
                </button>
              ) : (
                <p className="muted">Aguardando confirmação automática do gateway via webhook.</p>
              )}
            </div>
          )}

          <div>
            <h2 style={{ fontSize: '1.1rem' }}>Itens e Downloads</h2>
            <ul className="store-list">
              {data.items.map((item) => {
                const grant = data.grants.find((g) => g.order_item_id === item.id);
                return (
                  <li key={item.id} className="store-item">
                    <div>
                      <strong>{item.title_snapshot}</strong>
                      <div className="muted">
                        {item.quantity}x • R$ {Number(item.line_total).toFixed(2)}
                        {grant ? ` • Downloads: ${grant.download_count}/${grant.max_downloads}` : ''}
                      </div>
                    </div>
                    {grant && !grant.revoked_at ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy || grant.download_count >= grant.max_downloads}
                        onClick={() => void handleDownload(grant.id)}
                      >
                        {grant.download_count >= grant.max_downloads ? 'Limite atingido' : 'Baixar original'}
                      </button>
                    ) : (
                      <span className="muted">
                        {grant?.revoked_at ? 'Acesso revogado' : 'Aguardando pagamento'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}

      <div style={{ marginTop: '1.5rem' }}>
        <Link to={`/loja/${store.slug}/catalogo`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          Voltar ao catálogo
        </Link>
      </div>
    </section>
  );
}
