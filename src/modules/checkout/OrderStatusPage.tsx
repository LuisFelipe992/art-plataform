import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth/AuthContext';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { saveRecentOrder } from './recentOrdersStore';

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
    status: string;
    amount: number;
    currency: string;
    pix_qr_code?: string | null;
    pix_qr_code_base64?: string | null;
    checkout_url?: string | null;
  }>;
  connections: Array<{
    id: string;
    provider: string;
    external_account_reference: string | null;
    details: Record<string, string>;
  }>;
}

export function OrderStatusPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const { user, loading: authLoading } = useAuth();
  const { orderId } = useParams<{ orderId: string }>();
  const [searchParams] = useSearchParams();
  const guestToken = searchParams.get('token') ?? '';

  const [data, setData] = useState<GuestOrderResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(guestToken));
  const [error, setError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [packLinks, setPackLinks] = useState<Array<{ fileName: string; signedUrl: string }>>([]);
  const [busy, setBusy] = useState(false);

  function handleCopy(text: string, label: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 2500);
  }

  async function loadOrder(showSpinner = false) {
    if (!orderId || (!guestToken && !user)) return;
    if (showSpinner) setLoading(true);
    setError(null);
    const { data: res, error: fnErr } = await supabase.functions.invoke('get-guest-order', {
      body: { orderId, guestAccessToken: guestToken || undefined },
    });
    if (showSpinner) setLoading(false);
    if (fnErr || !res?.order) {
      setError(fnErr?.message ?? res?.error ?? 'Não foi possível carregar o pedido.');
      return;
    }
    const orderData = res as GuestOrderResponse;
    setData(orderData);
    if (guestToken) {
      saveRecentOrder(store.id, {
        orderId: orderData.order.id,
        orderNumber: orderData.order.order_number,
        guestToken,
        createdAt: new Date().toISOString(),
      });
    }
  }

  useEffect(() => {
    if (!authLoading) {
      void loadOrder(true);
    }
  }, [orderId, guestToken, user?.id, authLoading]);

  async function handleDownload(grantId: string) {
    setBusy(true);
    setError(null);
    const { data: dl, error: dlErr } = await supabase.functions.invoke('issue-download-url', {
      body: { grantId, guestAccessToken: guestToken || undefined },
    });
    setBusy(false);
    if (dlErr || !dl?.signedUrl) {
      let msg = dlErr?.message ?? dl?.error ?? 'Falha ao gerar link de download.';
      if (dlErr && typeof (dlErr as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function') {
        try {
          const body = await (dlErr as { context: { json: () => Promise<{ error?: string }> } }).context.json();
          if (body?.error) msg = body.error;
        } catch {
          // fallback
        }
      }
      setError(msg);
      return;
    }
    if (Array.isArray(dl.files) && dl.files.length > 1) {
      setPackLinks(dl.files);
    } else {
      window.open(dl.signedUrl, '_blank', 'noopener,noreferrer');
    }
    await loadOrder();
  }

  const activeConn = data?.connections?.[0] ?? null;
  const activePayment = data?.payments?.[0] ?? null;

  // Atualiza silenciosamente em segundo plano a cada 5s enquanto aguarda confirmação do Pix
  useEffect(() => {
    if (data?.order.status !== 'pending_payment') return;
    const timer = setInterval(() => {
      void loadOrder(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [data?.order.status]);

  return (
    <section className="card" aria-labelledby="order-status-title">
      <h1 id="order-status-title">Acompanhamento do Pedido</h1>
      <p className="muted">
        Referência: <code>{data?.order.order_number ?? orderId}</code>
      </p>

      {!guestToken && !user && !authLoading && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          Token de acesso ausente. Use o link completo do pedido ou{' '}
          <Link to={`/loja/${store.slug}/meus-pedidos`}>recupere seu acesso pelo e-mail em Meus pedidos</Link>.
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      )}

      {copiedMsg && (
        <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
          {copiedMsg}
        </div>
      )}

      {loading ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Consultando status do pedido...</p>
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginTop: '1rem' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge">Status: {data.order.status}</span>
            <strong>
              Total: {data.order.currency === 'USD' ? 'US$' : 'R$'} {Number(data.order.total).toFixed(2)} (Pago:{' '}
              {data.order.currency === 'USD' ? 'US$' : 'R$'} {Number(data.order.paid_amount).toFixed(2)})
            </strong>
          </div>

          {data.order.status === 'pending_payment' && (
            <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1.25rem' }}>
              <h2 style={{ fontSize: '1.1rem' }}>Dados para Pagamento</h2>
              {!activeConn ? (
                <p className="muted">
                  Esta loja ainda não cadastrou uma forma de pagamento (Pix, Conta Bancária ou PayPal).
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {activeConn.provider === 'mercado_pago' && activePayment?.pix_qr_code && (
                    <>
                      <p style={{ margin: 0 }}>
                        <strong>Pix Automático (Mercado Pago):</strong> escaneie o QR Code ou copie o código abaixo. A liberação do download é automática em segundos após o pagamento!
                      </p>
                      {activePayment.pix_qr_code_base64 && (
                        <img
                          src={`data:image/png;base64,${activePayment.pix_qr_code_base64}`}
                          alt="QR Code Pix"
                          width={220}
                          height={220}
                          style={{ borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: '#fff', padding: '0.5rem' }}
                        />
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <code style={{ wordBreak: 'break-all', fontSize: '0.8rem' }}>{activePayment.pix_qr_code}</code>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => handleCopy(activePayment.pix_qr_code ?? '', 'Código Pix Copia e Cola copiado!')}
                        >
                          Copiar Pix Copia e Cola
                        </button>
                      </div>
                    </>
                  )}
                  {activeConn.provider === 'pix_manual' && (
                    <>
                      <p style={{ margin: 0 }}><strong>Pix — Titular:</strong> {activeConn.details?.holder_name || 'Loja'}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <span><strong>Chave Pix:</strong> <code>{activeConn.details?.pix_key}</code></span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleCopy(activeConn.details?.pix_key ?? '', 'Chave Pix copiada!')}
                        >
                          Copiar chave Pix
                        </button>
                      </div>
                    </>
                  )}
                  {activeConn.provider === 'bank_transfer' && (
                    <>
                      <p style={{ margin: 0 }}><strong>Transferência Bancária — Titular:</strong> {activeConn.details?.holder_name}</p>
                      <p style={{ margin: 0 }}>
                        <strong>Banco:</strong> {activeConn.details?.bank_name} • <strong>Agência:</strong> {activeConn.details?.agency} • <strong>Conta:</strong> {activeConn.details?.account}
                      </p>
                    </>
                  )}
                  {activeConn.provider === 'paypal' && (
                    <>
                      <p style={{ margin: 0 }}><strong>PayPal — Titular:</strong> {activeConn.details?.holder_name}</p>
                      <p style={{ margin: 0 }}><strong>E-mail / Link PayPal:</strong> <code>{activeConn.details?.paypal_email}</code></p>
                    </>
                  )}
                  {activeConn.provider === 'lemon_squeezy' && activePayment?.checkout_url && (
                    <>
                      <p style={{ margin: 0 }}>
                        <strong>Checkout Internacional Seguro (Cartão, Apple Pay, Google Pay & PayPal):</strong> clique no botão abaixo para pagar em Dólar (US$). Assim que aprovado, o download libera automaticamente aqui!
                      </p>
                      <a
                        href={activePayment.checkout_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary"
                        style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                      >
                        Pagar US$ {Number(data.order.total).toFixed(2)} com Cartão / PayPal →
                      </a>
                    </>
                  )}
                  {activeConn.provider === 'wise_manual' && (
                    <>
                      <p style={{ margin: 0 }}><strong>Wise Internacional — Titular:</strong> {activeConn.details?.holder_name}</p>
                      {activeConn.details?.wisetag && (
                        <p style={{ margin: 0 }}>
                          <strong>Wisetag / Link Wise:</strong>{' '}
                          <code>{activeConn.details.wisetag}</code>{' '}
                          {activeConn.details.wisetag.startsWith('http') ? (
                            <a href={activeConn.details.wisetag} target="_blank" rel="noopener noreferrer">
                              Abrir link Wise →
                            </a>
                          ) : (
                            <a
                              href={`https://wise.com/pay/me/${activeConn.details.wisetag.replace(/^@/, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Abrir wise.com/pay/me →
                            </a>
                          )}
                        </p>
                      )}
                      {activeConn.details?.wise_email && (
                        <p style={{ margin: 0 }}><strong>E-mail Wise:</strong> <code>{activeConn.details.wise_email}</code></p>
                      )}
                      {activeConn.details?.wise_bank_details && (
                        <p style={{ margin: 0 }}><strong>Dados USD / IBAN:</strong> {activeConn.details.wise_bank_details}</p>
                      )}
                    </>
                  )}
                  <p className="muted" style={{ marginTop: '0.5rem', marginBottom: 0 }}>
                    Após realizar o pagamento, aguarde a confirmação do lojista no painel — os downloads serão liberados automaticamente nesta página.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ alignSelf: 'flex-start', marginTop: '0.5rem' }}
                    onClick={() => void loadOrder()}
                  >
                    Atualizar status do pedido
                  </button>
                </div>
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
                        {grant?.revoked_at ? 'Acesso revogado' : 'Aguardando confirmação do pagamento'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {packLinks.length > 0 && (
              <div className="alert alert-success" style={{ marginTop: '1rem' }}>
                <strong>Arquivos do Pack liberados (links válidos por 60s):</strong>
                <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem' }}>
                  {packLinks.map((f, idx) => (
                    <li key={idx}>
                      <a href={f.signedUrl} target="_blank" rel="noopener noreferrer">
                        Baixar {f.fileName}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1.5rem' }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => handleCopy(window.location.href, 'Link do pedido copiado!')}
        >
          Copiar link deste pedido
        </button>
        <Link to={`/loja/${store.slug}/meus-pedidos`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          Meus pedidos
        </Link>
        <Link to={`/loja/${store.slug}/catalogo`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          Voltar ao catálogo
        </Link>
      </div>
    </section>
  );
}
