import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Copy, Download, ExternalLink, MessageSquare, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth/AuthContext';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import {
  acceptGuestCommissionQuote,
  approveGuestCommissionDelivery,
  COMMISSION_STATUS_LABELS,
  fetchGuestCommissionDetail,
  requestGuestCommissionRevision,
  saveRecentCommission,
  sendGuestCommissionMessage,
  type GuestCommissionPortalData,
} from './commissionService';

const PROVIDER_NAMES: Record<string, string> = {
  mercado_pago: 'Pix Instantâneo (Mercado Pago • R$)',
  pix_manual: 'Pix (Chave do Lojista • R$)',
  bank_transfer: 'Transferência Bancária (R$)',
  paypal: 'PayPal',
  lemon_squeezy: 'Cartão Internacional / Apple Pay / PayPal (US$)',
  wise_manual: 'Wise Direto / Transferência Internacional (US$)',
};

export function CommissionDetailPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const { user, loading: authLoading } = useAuth();
  const { requestId } = useParams<{ requestId: string }>();
  const [searchParams] = useSearchParams();
  const guestToken = searchParams.get('token') ?? '';

  const [data, setData] = useState<GuestCommissionPortalData | null>(null);
  const [loading, setLoading] = useState(Boolean(guestToken));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [chatBody, setChatBody] = useState('');
  const [selectedConnId, setSelectedConnId] = useState('');
  const [revisionText, setRevisionText] = useState('');
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  async function loadPortal(showSpinner = false) {
    if (!requestId || (!guestToken && !user)) return;
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const res = await fetchGuestCommissionDetail(requestId, guestToken || undefined);
      setData(res);
      if (res.connections.length > 0 && !selectedConnId) {
        setSelectedConnId(res.connections[0].id);
      }
      if (guestToken) {
        saveRecentCommission(store.id, {
          requestId: res.request.id,
          serviceTitle: res.service?.title ?? res.request.briefing_data?.service_title ?? 'Encomenda',
          guestToken,
          createdAt: res.request.created_at,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar encomenda.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }

  useEffect(() => {
    if (!authLoading) {
      void loadPortal(true);
    }
  }, [requestId, guestToken, user?.id, authLoading]);

  // Atualização automática do chat + verificação de Pix pendente
  useEffect(() => {
    if (!requestId || (!guestToken && !user)) return;
    const timer = setInterval(() => {
      void loadPortal(false);
    }, 8000);
    return () => clearInterval(timer);
  }, [requestId, guestToken, user?.id]);

  async function handleSendMessage(e: FormEvent) {
    e.preventDefault();
    if (!requestId || (!guestToken && !user) || !chatBody.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await sendGuestCommissionMessage(requestId, guestToken || undefined, chatBody);
      setChatBody('');
      await loadPortal(false);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptQuote(quoteId: string) {
    if (!requestId || (!guestToken && !user)) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await acceptGuestCommissionQuote(
        requestId,
        guestToken || undefined,
        quoteId,
        selectedConnId || undefined,
        window.location.href
      );
      setFeedback('Orçamento aceito! Realize o pagamento abaixo para iniciar a produção.');
      await loadPortal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aceitar orçamento.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadDeliverable(grantId: string) {
    setError(null);
    setBusy(true);
    try {
      const { data: dl, error: dlErr } = await supabase.functions.invoke('issue-download-url', {
        body: { grantId, guestAccessToken: guestToken || undefined },
      });
      if (dlErr || !dl?.signedUrl) {
        throw new Error(dlErr?.message ?? dl?.error ?? 'Não foi possível gerar o download.');
      }
      window.open(dl.signedUrl as string, '_blank', 'noopener,noreferrer');
      await loadPortal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao baixar arquivo final.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestRevision(e: FormEvent) {
    e.preventDefault();
    if (!requestId || (!guestToken && !user)) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await requestGuestCommissionRevision(requestId, guestToken || undefined, revisionText);
      setRevisionText('');
      setShowRevisionForm(false);
      setFeedback('Pedido de revisão enviado ao artista!');
      await loadPortal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar revisão.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveDelivery() {
    if (!requestId || (!guestToken && !user)) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await approveGuestCommissionDelivery(requestId, guestToken || undefined);
      setFeedback('Entrega aprovada! Obrigado pela encomenda.');
      await loadPortal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aprovar entrega.');
    } finally {
      setBusy(false);
    }
  }

  if (!guestToken && !user && !authLoading) {
    return (
      <section className="card">
        <h1>Acesso protegido</h1>
        <p className="muted">
          Use o link completo salvo ao criar sua encomenda, ou recupere o acesso pelo e-mail usado no pedido (sem precisar de senha).
        </p>
        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginTop: '1rem' }}>
          <Link to={`/loja/${store.slug}/meus-pedidos`} className="btn btn-primary" style={{ textDecoration: 'none' }}>
            Recuperar pelo meu e-mail
          </Link>
          <Link to={`/loja/${store.slug}/encomendas`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            Voltar para encomendas
          </Link>
        </div>
      </section>
    );
  }

  if (loading) return <p className="muted">Carregando sua encomenda e chat...</p>;
  if (!data) {
    return (
      <section className="card">
        <h1>Encomenda não encontrada</h1>
        {error && <div className="alert alert-error">{error}</div>}
        <Link to={`/loja/${store.slug}/encomendas`} className="btn btn-secondary">
          Voltar para encomendas
        </Link>
      </section>
    );
  }

  const activeQuote = data.quotes.find((q) => q.status === 'sent' || q.status === 'accepted') ?? data.quotes[0] ?? null;
  const activePayment = data.payments[0] ?? null;
  const activeConn = activePayment
    ? data.connections.find((c) => c.id === activePayment.payment_connection_id)
    : data.connections[0];
  const latestDeliverable = data.deliverables[0] ?? null;
  const latestGrant = latestDeliverable
    ? data.grants.find((g) => g.commission_deliverable_id === latestDeliverable.id)
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div>
            <p className="brand-eyebrow" style={{ marginBottom: '0.2rem' }}>Acompanhamento de Encomenda</p>
            <h1 style={{ margin: 0 }}>{data.service?.title ?? data.request.briefing_data?.service_title ?? 'Encomenda'}</h1>
            <p className="muted" style={{ margin: '0.25rem 0 0' }}>
              Protocolo: <code>{data.request.id.slice(0, 8)}</code> • Cliente: <strong>{data.customer?.name}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="badge" style={{ fontSize: '0.9rem' }}>
              {COMMISSION_STATUS_LABELS[data.request.status] ?? data.request.status}
            </span>
            <button type="button" className="btn btn-secondary" onClick={() => void loadPortal(false)}>
              <RefreshCw size={15} />
              Atualizar
            </button>
          </div>
        </div>

        {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
        {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

        <div className="info-panel" style={{ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ fontSize: '0.88rem' }}>
            <strong>Quer continuar de outro aparelho ou não perder a conversa?</strong>
            <div className="muted">
              Neste navegador sua encomenda já fica salva automaticamente. Para abrir em outro celular/PC, copie o link abaixo ou recupere pelo e-mail.
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ minHeight: '36px', fontSize: '0.84rem' }}
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.href);
                setFeedback('Link seguro da conversa copiado! Guarde com você.');
              }}
            >
              <Copy size={14} />
              Copiar link da conversa
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Acompanhar minha encomenda em ${store.name}: ${window.location.href}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ minHeight: '36px', fontSize: '0.84rem', textDecoration: 'none' }}
            >
              Salvar no WhatsApp
            </a>
            <Link
              to={`/loja/${store.slug}/meus-pedidos`}
              className="btn btn-secondary"
              style={{ minHeight: '36px', fontSize: '0.84rem', textDecoration: 'none' }}
            >
              Recuperar por e-mail
            </Link>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem', alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Orçamento aguardando aceite */}
          {data.request.status === 'awaiting_acceptance' && activeQuote && activeQuote.status === 'sent' && (
            <section className="card" style={{ borderColor: 'var(--color-accent)' }}>
              <h2 style={{ marginTop: 0 }}>Orçamento Recebido (v{activeQuote.version})</h2>
              <p style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0.25rem 0' }}>
                R$ {Number(activeQuote.price).toFixed(2)}
              </p>
              <p className="muted" style={{ margin: '0 0 0.75rem' }}>
                Prazo de entrega: <strong>{activeQuote.delivery_days} dia(s)</strong> • Revisões inclusas:{' '}
                <strong>{activeQuote.included_revisions}</strong>
              </p>
              {activeQuote.scope_snapshot?.notes && (
                <p style={{ margin: '0 0 1rem', fontSize: '0.92rem' }}>{activeQuote.scope_snapshot.notes}</p>
              )}

              {data.connections.length > 0 && (
                <div className="field" style={{ marginBottom: '0.85rem' }}>
                  <label htmlFor="comm-pay-method">Forma de pagamento</label>
                  <select
                    id="comm-pay-method"
                    value={selectedConnId}
                    onChange={(e) => setSelectedConnId(e.target.value)}
                  >
                    {data.connections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {PROVIDER_NAMES[c.provider] ?? c.provider}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleAcceptQuote(activeQuote.id)}
              >
                <CheckCircle2 size={16} />
                {busy ? 'Gerando pedido...' : 'Aceitar Orçamento e Pagar'}
              </button>
            </section>
          )}

          {/* Pagamento pendente */}
          {data.request.status === 'awaiting_payment' && data.order && (
            <section className="card" style={{ background: 'var(--color-surface-alt)' }}>
              <h2 style={{ marginTop: 0 }}>Pagamento da Encomenda ({data.order.order_number})</h2>
              <p style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0.25rem 0 0.75rem' }}>
                Valor: {data.order.currency === 'USD' ? 'US$' : 'R$'} {Number(data.order.total).toFixed(2)}
              </p>

              {activePayment?.provider === 'lemon_squeezy' && activePayment.checkout_url ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <p style={{ margin: 0 }}>
                    <strong>Checkout Internacional Seguro (Cartão, Apple Pay & PayPal):</strong> pague em Dólar (US$). A produção inicia automaticamente após confirmação!
                  </p>
                  <a
                    href={activePayment.checkout_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                    style={{ textDecoration: 'none' }}
                  >
                    Pagar US$ {Number(data.order.total).toFixed(2)} via Lemon Squeezy →
                  </a>
                  <button type="button" className="btn btn-secondary" onClick={() => void loadPortal(false)}>
                    <RefreshCw size={15} />
                    Já paguei — atualizar status
                  </button>
                </div>
              ) : activePayment?.provider === 'mercado_pago' && activePayment.pix_qr_code ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'flex-start' }}>
                  {activePayment.pix_qr_code_base64 && (
                    <img
                      src={`data:image/png;base64,${activePayment.pix_qr_code_base64}`}
                      alt="QR Code Pix"
                      style={{ width: '190px', height: '190px', background: '#fff', padding: '0.4rem', borderRadius: 'var(--radius-sm)' }}
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activePayment.pix_qr_code ?? '');
                      setFeedback('Código Pix Copia e Cola copiado!');
                    }}
                  >
                    <Copy size={15} />
                    Copiar Pix Copia e Cola
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => void loadPortal(false)}>
                    <RefreshCw size={15} />
                    Já paguei — verificar agora
                  </button>
                </div>
              ) : activeConn ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <p style={{ margin: 0 }}>
                    <strong>{PROVIDER_NAMES[activeConn.provider] ?? activeConn.provider}</strong>
                  </p>
                  {activeConn.details?.pix_key && (
                    <p style={{ margin: 0 }}>
                      Chave Pix: <code>{activeConn.details.pix_key}</code>{' '}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ minHeight: '32px', padding: '0.2rem 0.6rem', fontSize: '0.82rem' }}
                        onClick={() => {
                          void navigator.clipboard?.writeText(activeConn.details.pix_key);
                          setFeedback('Chave Pix copiada!');
                        }}
                      >
                        Copiar
                      </button>
                    </p>
                  )}
                  {activeConn.details?.holder_name && (
                    <p className="muted" style={{ margin: 0 }}>Titular: {activeConn.details.holder_name}</p>
                  )}
                  {activeConn.details?.bank_name && (
                    <p className="muted" style={{ margin: 0 }}>
                      {activeConn.details.bank_name} • Ag: {activeConn.details.agency} • Conta: {activeConn.details.account}
                    </p>
                  )}
                  {activeConn.details?.paypal_email && (
                    <p className="muted" style={{ margin: 0 }}>PayPal: {activeConn.details.paypal_email}</p>
                  )}
                  {activeConn.details?.wisetag && (
                    <p style={{ margin: 0 }}>
                      Wisetag: <code>{activeConn.details.wisetag}</code>
                    </p>
                  )}
                  {activeConn.details?.wise_email && (
                    <p className="muted" style={{ margin: 0 }}>E-mail Wise: {activeConn.details.wise_email}</p>
                  )}
                  {activeConn.details?.wise_bank_details && (
                    <p className="muted" style={{ margin: 0 }}>Dados USD / IBAN: {activeConn.details.wise_bank_details}</p>
                  )}
                  <p className="muted" style={{ marginTop: '0.4rem', fontSize: '0.88rem' }}>
                    Após transferir, envie uma mensagem no chat ou aguarde o lojista confirmar o recebimento para iniciar a produção.
                  </p>
                </div>
              ) : (
                <p className="muted">Combine o pagamento diretamente pelo chat com a loja.</p>
              )}
            </section>
          )}

          {/* Entrega final e download */}
          {latestDeliverable && (
            <section className="card" style={{ borderColor: '#1a7f4b' }}>
              <h2 style={{ marginTop: 0 }}>Arte Final Entregue (v{latestDeliverable.version})</h2>
              <p className="muted" style={{ margin: '0 0 0.75rem' }}>
                Arquivo: <strong>{latestDeliverable.file_name}</strong>
                {latestGrant ? ` • Downloads usados: ${latestGrant.download_count}/${latestGrant.max_downloads}` : ''}
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {latestGrant && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void handleDownloadDeliverable(latestGrant.id)}
                  >
                    <Download size={16} />
                    Baixar Arte Final
                  </button>
                )}
                {data.request.status === 'delivered' && (
                  <>
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void handleApproveDelivery()}>
                      <CheckCircle2 size={16} />
                      Aprovar entrega
                    </button>
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setShowRevisionForm((v) => !v)}>
                      <RotateCcw size={16} />
                      Solicitar revisão
                    </button>
                  </>
                )}
              </div>

              {showRevisionForm && data.request.status === 'delivered' && (
                <form onSubmit={handleRequestRevision} className="form-stack" style={{ marginTop: '1rem' }}>
                  <div className="field">
                    <label htmlFor="rev-desc">Descreva o ajuste necessário</label>
                    <textarea
                      id="rev-desc"
                      required
                      minLength={5}
                      rows={3}
                      value={revisionText}
                      onChange={(e) => setRevisionText(e.target.value)}
                      placeholder="Ex.: Ajustar o tom do fundo e aumentar o contraste..."
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    Enviar solicitação de revisão
                  </button>
                </form>
              )}
            </section>
          )}

          {/* Resumo do briefing */}
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Briefing Enviado</h2>
            <p style={{ whiteSpace: 'pre-line', margin: '0 0 0.5rem' }}>{data.request.briefing_data?.goal}</p>
            <p className="muted" style={{ margin: 0 }}>
              Dimensões: {data.request.briefing_data?.dimensions}
            </p>
            {data.attachments.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
                {data.attachments.map((att) =>
                  att.signedUrl ? (
                    <a
                      key={att.id}
                      href={att.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary"
                      style={{ minHeight: '36px', padding: '0.3rem 0.7rem', fontSize: '0.84rem' }}
                    >
                      <ExternalLink size={14} />
                      Ver referência anexada
                    </a>
                  ) : null
                )}
              </div>
            )}
          </section>
        </div>

        {/* Chat em tempo real/polling */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minHeight: '460px' }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <MessageSquare size={20} />
            Chat com {store.name}
          </h2>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            Converse diretamente com o artista para alinhar detalhes, referências e prazos.
          </p>

          <div
            style={{
              flex: 1,
              maxHeight: '380px',
              minHeight: '260px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
              padding: '0.75rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--color-surface-alt)',
              border: '1px solid var(--color-border)',
            }}
          >
            {data.messages.map((m) => {
              const isCust = m.sender_type === 'customer';
              const isSystem = m.sender_type === 'system';
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: isSystem ? 'center' : isCust ? 'flex-end' : 'flex-start',
                    maxWidth: isSystem ? '95%' : '82%',
                    padding: '0.55rem 0.8rem',
                    borderRadius: 'var(--radius-sm)',
                    background: isSystem
                      ? 'rgba(45, 36, 56, 0.08)'
                      : isCust
                      ? 'var(--color-primary)'
                      : 'var(--color-surface)',
                    color: isCust ? '#ffffff' : 'var(--color-text)',
                    border: isCust ? 'none' : '1px solid var(--color-border)',
                    fontSize: isSystem ? '0.84rem' : '0.92rem',
                  }}
                >
                  {!isSystem && (
                    <div style={{ fontSize: '0.75rem', opacity: 0.8, marginBottom: '0.15rem', fontWeight: 600 }}>
                      {isCust ? 'Você' : m.sender_name || store.name} •{' '}
                      {new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  )}
                  <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              placeholder="Escreva uma mensagem para o artista..."
              value={chatBody}
              onChange={(e) => setChatBody(e.target.value)}
              style={{
                flex: 1,
                minHeight: '44px',
                padding: '0.5rem 0.75rem',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
              }}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !chatBody.trim()}>
              <Send size={16} />
              Enviar
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
