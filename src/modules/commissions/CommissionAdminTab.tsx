import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  archiveAdminCommissionService,
  COMMISSION_STATUS_LABELS,
  createAdminCommissionService,
  deliverOwnerCommissionFile,
  fetchAdminCommissionDetail,
  listAdminCommissionRequests,
  listPublicCommissionServices,
  sendOwnerCommissionMessage,
  sendOwnerCommissionQuote,
  updateOwnerCommissionStatus,
  type CommissionAttachmentRecord,
  type CommissionDeliverableRecord,
  type CommissionMessageRecord,
  type CommissionQuoteRecord,
  type CommissionRequestRecord,
  type CommissionRevisionRecord,
  type CommissionServiceRecord,
} from './commissionService';

export function CommissionAdminTab({ storeId }: { storeId: string }) {
  const [subTab, setSubTab] = useState<'requests' | 'services'>('requests');
  const [services, setServices] = useState<CommissionServiceRecord[]>([]);
  const [requests, setRequests] = useState<CommissionRequestRecord[]>([]);
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Detalhes da encomenda selecionada
  const [quotes, setQuotes] = useState<CommissionQuoteRecord[]>([]);
  const [messages, setMessages] = useState<CommissionMessageRecord[]>([]);
  const [attachments, setAttachments] = useState<CommissionAttachmentRecord[]>([]);
  const [deliverables, setDeliverables] = useState<CommissionDeliverableRecord[]>([]);
  const [revisions, setRevisions] = useState<CommissionRevisionRecord[]>([]);
  const [linkedOrder, setLinkedOrder] = useState<{
    id: string;
    order_number: string;
    status: string;
    total: number;
    paid_amount: number;
    currency: string;
  } | null>(null);

  // Formulário de orçamento
  const [quotePrice, setQuotePrice] = useState('150.00');
  const [quoteDays, setQuoteDays] = useState('7');
  const [quoteRevisions, setQuoteRevisions] = useState('2');
  const [quoteNotes, setQuoteNotes] = useState('');

  // Chat
  const [chatText, setChatText] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Novo serviço
  const [srvTitle, setSrvTitle] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvMode, setSrvMode] = useState<'fixed' | 'quote'>('quote');
  const [srvFixedPrice, setSrvFixedPrice] = useState('150.00');
  const [srvDays, setSrvDays] = useState('7');
  const [srvRevisions, setSrvRevisions] = useState('2');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll() {
    setError(null);
    try {
      const [srvs, reqs] = await Promise.all([
        listPublicCommissionServices(storeId),
        listAdminCommissionRequests(storeId),
      ]);
      setServices(srvs);
      setRequests(reqs);
      if (reqs.length > 0 && !reqs.some((r) => r.id === selectedReqId)) {
        setSelectedReqId(reqs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar encomendas.');
    }
  }

  async function loadDetail(reqId: string) {
    try {
      const detail = await fetchAdminCommissionDetail(storeId, reqId);
      setQuotes(detail.quotes);
      setMessages(detail.messages);
      setAttachments(detail.attachments);
      setDeliverables(detail.deliverables);
      setRevisions(detail.revisions);
      setLinkedOrder(detail.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar detalhes da encomenda.');
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [storeId]);

  const selectedReq = useMemo(
    () => requests.find((r) => r.id === selectedReqId) ?? null,
    [requests, selectedReqId]
  );

  useEffect(() => {
    if (!selectedReqId) return;
    void loadDetail(selectedReqId);
  }, [selectedReqId]);

  // Pré-preenche orçamento quando seleciona uma encomenda nova
  useEffect(() => {
    if (!selectedReq) return;
    if (selectedReq.service_pricing_mode === 'fixed' && selectedReq.service_fixed_price) {
      setQuotePrice(String(selectedReq.service_fixed_price));
    }
    if (selectedReq.service_estimated_days) {
      setQuoteDays(String(selectedReq.service_estimated_days));
    }
    if (selectedReq.service_included_revisions !== undefined) {
      setQuoteRevisions(String(selectedReq.service_included_revisions));
    }
  }, [selectedReq?.id]);

  // Atualização periódica do chat enquanto uma solicitação estiver aberta
  useEffect(() => {
    if (subTab !== 'requests' || !selectedReqId) return;
    const timer = setInterval(() => {
      void loadDetail(selectedReqId);
    }, 8000);
    return () => clearInterval(timer);
  }, [subTab, selectedReqId]);

  async function handleCreateService(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createAdminCommissionService({
        store_id: storeId,
        title: srvTitle,
        description: srvDesc.trim() || 'Serviço personalizado sob briefing',
        pricing_mode: srvMode,
        fixed_price: srvMode === 'fixed' ? Number(srvFixedPrice) : null,
        included_revisions: Number(srvRevisions),
        estimated_days: Number(srvDays),
      });
      setSrvTitle('');
      setSrvDesc('');
      setFeedback('Serviço de encomenda cadastrado e ativo na vitrine!');
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar serviço.');
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveService(id: string) {
    setError(null);
    try {
      await archiveAdminCommissionService(storeId, id);
      setFeedback('Serviço removido da vitrine.');
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover serviço.');
    }
  }

  async function handleSendChat(e: FormEvent) {
    e.preventDefault();
    if (!selectedReq || !chatText.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await sendOwnerCommissionMessage(storeId, selectedReq.id, chatText);
      setChatText('');
      await loadDetail(selectedReq.id);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendQuote(e: FormEvent) {
    e.preventDefault();
    if (!selectedReq) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await sendOwnerCommissionQuote({
        storeId,
        requestId: selectedReq.id,
        price: Number(quotePrice),
        deliveryDays: Number(quoteDays),
        includedRevisions: Number(quoteRevisions),
        validDays: 7,
        notes: quoteNotes,
      });
      setQuoteNotes('');
      setFeedback('Orçamento enviado ao cliente! O cliente já pode aceitar e pagar no link da encomenda.');
      await refreshAll();
      await loadDetail(selectedReq.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar orçamento.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrderPayment() {
    if (!linkedOrder || !selectedReq) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const { error: rpcErr } = await supabase.rpc('owner_confirm_manual_payment', {
        p_store_id: storeId,
        p_order_id: linkedOrder.id,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      setFeedback(`Pagamento de ${linkedOrder.order_number} confirmado! A encomenda entrou em produção.`);
      await refreshAll();
      await loadDetail(selectedReq.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao confirmar pagamento.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeliverFile(file: File | undefined) {
    if (!file || !selectedReq) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await deliverOwnerCommissionFile(storeId, selectedReq.id, file);
      setFeedback(`Arte final "${file.name}" entregue e liberada para download do cliente!`);
      await refreshAll();
      await loadDetail(selectedReq.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar entrega final.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(nextStatus: 'rejected' | 'completed') {
    if (!selectedReq) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await updateOwnerCommissionStatus(storeId, selectedReq.id, nextStatus);
      setFeedback(`Status atualizado para "${COMMISSION_STATUS_LABELS[nextStatus] ?? nextStatus}".`);
      await refreshAll();
      await loadDetail(selectedReq.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    } finally {
      setBusy(false);
    }
  }

  const pendingActionCount = requests.filter((r) =>
    ['requested', 'revision_requested', 'in_production'].includes(r.status)
  ).length;

  const filteredRequests = requests.filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter
  );

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="subnav" role="navigation" aria-label="Modo de encomendas">
          <button
            type="button"
            className={`subnav-btn ${subTab === 'requests' ? 'active' : ''}`}
            onClick={() => setSubTab('requests')}
          >
            <MessageSquare size={15} />
            Solicitações & Chat ({requests.length})
            {pendingActionCount > 0 && (
              <span className="badge" style={{ background: '#c87d55', color: '#fff', border: 'none' }}>
                {pendingActionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`subnav-btn ${subTab === 'services' ? 'active' : ''}`}
            onClick={() => setSubTab('services')}
          >
            <ClipboardList size={15} />
            Serviços Ofertados ({services.length})
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            void refreshAll();
            if (selectedReqId) void loadDetail(selectedReqId);
          }}
        >
          <RefreshCw size={15} />
          Atualizar
        </button>
      </div>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {subTab === 'services' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.25rem' }}>
          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleCreateService}>
            <h3>Novo Serviço de Encomenda</h3>
            <div className="field">
              <label htmlFor="comm-title">Título do serviço</label>
              <input
                id="comm-title"
                required
                value={srvTitle}
                onChange={(e) => setSrvTitle(e.target.value)}
                placeholder="Ex.: Retrato Estilizado / Logo Autoral"
              />
            </div>
            <div className="field">
              <label htmlFor="comm-desc">Descrição</label>
              <textarea
                id="comm-desc"
                rows={2}
                value={srvDesc}
                onChange={(e) => setSrvDesc(e.target.value)}
                placeholder="O que está incluso neste serviço sob medida..."
              />
            </div>
            <div className="field">
              <label htmlFor="comm-mode">Modelo comercial</label>
              <select id="comm-mode" value={srvMode} onChange={(e) => setSrvMode(e.target.value as 'fixed' | 'quote')}>
                <option value="quote">Orçamento manual (sob análise do briefing)</option>
                <option value="fixed">Preço fixo de referência</option>
              </select>
            </div>
            {srvMode === 'fixed' && (
              <div className="field">
                <label htmlFor="comm-price">Preço fixo (R$)</label>
                <input
                  id="comm-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={srvFixedPrice}
                  onChange={(e) => setSrvFixedPrice(e.target.value)}
                />
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="field">
                <label htmlFor="comm-days">Prazo padrão (dias)</label>
                <input
                  id="comm-days"
                  type="number"
                  min="1"
                  value={srvDays}
                  onChange={(e) => setSrvDays(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="comm-rev">Revisões inclusas</label>
                <input
                  id="comm-rev"
                  type="number"
                  min="0"
                  value={srvRevisions}
                  onChange={(e) => setSrvRevisions(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <PlusCircle size={16} />
              Cadastrar serviço
            </button>
          </form>

          <div>
            <h3>Serviços Ativos na Loja ({services.length})</h3>
            {services.length === 0 ? (
              <p className="muted">Nenhum serviço de encomenda cadastrado ainda.</p>
            ) : (
              <ul className="store-list">
                {services.map((s) => (
                  <li key={s.id} className="store-item">
                    <div>
                      <strong>{s.title}</strong>
                      <div className="muted">
                        {s.pricing_mode === 'fixed' ? `Fixo: R$ ${s.fixed_price?.toFixed(2)}` : 'Orçamento manual'} • {s.estimated_days}d • {s.included_revisions} revisão(ões)
                      </div>
                    </div>
                    <button type="button" className="btn btn-secondary" onClick={() => void handleArchiveService(s.id)}>
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {subTab === 'requests' && (
        <div style={{ marginTop: '1.25rem' }}>
          {requests.length === 0 ? (
            <div className="card" style={{ background: 'var(--color-surface-alt)' }}>
              <p className="muted" style={{ margin: 0 }}>
                Nenhuma solicitação de encomenda recebida ainda. Quando clientes enviarem briefings em <code>/encomendas</code>, eles aparecerão aqui para orçamento, chat e entrega.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(250px, 320px) minmax(0, 1fr)', gap: '1.25rem', alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="field">
                  <label htmlFor="comm-filter">Filtrar por status</label>
                  <select id="comm-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="all">Todas ({requests.length})</option>
                    <option value="requested">Aguardando orçamento</option>
                    <option value="awaiting_acceptance">Orçamento enviado</option>
                    <option value="awaiting_payment">Aguardando pagamento</option>
                    <option value="in_production">Em produção</option>
                    <option value="revision_requested">Revisão solicitada</option>
                    <option value="delivered">Entregue</option>
                    <option value="completed">Concluída</option>
                  </select>
                </div>

                <ul className="store-list" style={{ marginTop: 0, maxHeight: '540px', overflowY: 'auto' }}>
                  {filteredRequests.map((req) => {
                    const active = req.id === selectedReqId;
                    return (
                      <li
                        key={req.id}
                        className={`store-item ${active ? 'active' : ''}`}
                        style={{ flexDirection: 'column', alignItems: 'stretch', cursor: 'pointer' }}
                        onClick={() => setSelectedReqId(req.id)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                          <strong>{req.customer_name}</strong>
                          <span className="badge">{COMMISSION_STATUS_LABELS[req.status] ?? req.status}</span>
                        </div>
                        <span className="muted" style={{ fontSize: '0.86rem' }}>
                          {req.service_title} • {new Date(req.created_at).toLocaleDateString('pt-BR')}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {selectedReq && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.25rem' }}>
                  <div className="card" style={{ background: 'var(--color-surface-alt)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <h3 style={{ margin: 0 }}>{selectedReq.service_title}</h3>
                        <span className="badge">{COMMISSION_STATUS_LABELS[selectedReq.status] ?? selectedReq.status}</span>
                      </div>
                      <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>
                        Cliente: <strong>{selectedReq.customer_name}</strong> ({selectedReq.customer_email})
                      </p>
                      {selectedReq.requested_due_date && (
                        <p className="muted" style={{ margin: '0.15rem 0 0', fontSize: '0.88rem' }}>
                          Prazo desejado: {new Date(selectedReq.requested_due_date).toLocaleDateString('pt-BR')}
                        </p>
                      )}
                    </div>

                    <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
                      <strong>Briefing do Cliente</strong>
                      <p style={{ margin: '0.3rem 0', whiteSpace: 'pre-line', fontSize: '0.92rem' }}>
                        {selectedReq.briefing_data?.goal}
                      </p>
                      <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                        Dimensões: {selectedReq.briefing_data?.dimensions}
                      </p>
                      {selectedReq.briefing_data?.notes && (
                        <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.86rem' }}>
                          Observações: {selectedReq.briefing_data.notes}
                        </p>
                      )}
                    </div>

                    {attachments.length > 0 && (
                      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
                        <strong>Referências Enviadas</strong>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.4rem' }}>
                          {attachments.map((att) =>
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
                                Ver referência ({att.mime_type.split('/')[1]})
                              </a>
                            ) : null
                          )}
                        </div>
                      </div>
                    )}

                    {linkedOrder && (
                      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
                        <strong>Pedido Vinculado: {linkedOrder.order_number}</strong>
                        <p className="muted" style={{ margin: '0.2rem 0 0.5rem', fontSize: '0.88rem' }}>
                          Status: <strong>{linkedOrder.status}</strong> • Total: R$ {Number(linkedOrder.total).toFixed(2)} (Pago: R$ {Number(linkedOrder.paid_amount).toFixed(2)})
                        </p>
                        {linkedOrder.status === 'pending_payment' && (
                          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleConfirmOrderPayment()}>
                            <CheckCircle2 size={16} />
                            Confirmar recebimento manual e iniciar produção
                          </button>
                        )}
                      </div>
                    )}

                    {!selectedReq.accepted_quote_id && !['rejected', 'cancelled', 'completed'].includes(selectedReq.status) && (
                      <form
                        onSubmit={handleSendQuote}
                        style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
                      >
                        <strong>{quotes.length > 0 ? 'Enviar Novo Orçamento (substitui anterior)' : 'Enviar Orçamento ao Cliente'}</strong>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
                          <div className="field">
                            <label htmlFor="q-price">Valor (R$)</label>
                            <input id="q-price" type="number" step="0.01" min="1" required value={quotePrice} onChange={(e) => setQuotePrice(e.target.value)} />
                          </div>
                          <div className="field">
                            <label htmlFor="q-days">Prazo (dias)</label>
                            <input id="q-days" type="number" min="1" required value={quoteDays} onChange={(e) => setQuoteDays(e.target.value)} />
                          </div>
                          <div className="field">
                            <label htmlFor="q-rev">Revisões</label>
                            <input id="q-rev" type="number" min="0" required value={quoteRevisions} onChange={(e) => setQuoteRevisions(e.target.value)} />
                          </div>
                        </div>
                        <div className="field">
                          <label htmlFor="q-notes">Condições / escopo (opcional)</label>
                          <input id="q-notes" value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} placeholder="Ex.: Entrega em PNG 300DPI + arquivo em camadas" />
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button type="submit" className="btn btn-primary" disabled={busy}>
                            Enviar Orçamento
                          </button>
                          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void handleStatusChange('rejected')}>
                            Recusar pedido
                          </button>
                        </div>
                      </form>
                    )}

                    {['in_production', 'review', 'revision_requested', 'delivered'].includes(selectedReq.status) && (
                      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.85rem' }}>
                        <strong>Entrega da Arte Final</strong>
                        {revisions.length > 0 && (
                          <div style={{ margin: '0.4rem 0', padding: '0.5rem', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                            <strong style={{ fontSize: '0.85rem' }}>Revisões solicitadas:</strong>
                            {revisions.map((rev) => (
                              <div key={rev.id} className="muted" style={{ fontSize: '0.84rem', marginTop: '0.2rem' }}>
                                #{rev.revision_number} ({rev.status}): {rev.request_description}
                              </div>
                            ))}
                          </div>
                        )}
                        {deliverables.length > 0 && (
                          <p className="muted" style={{ margin: '0.3rem 0', fontSize: '0.86rem' }}>
                            Última entrega: <strong>{deliverables[0].file_name}</strong> (v{deliverables[0].version} • {deliverables[0].status})
                          </p>
                        )}
                        <label className="btn btn-primary" style={{ cursor: 'pointer', marginTop: '0.4rem' }}>
                          <Upload size={16} />
                          {deliverables.length > 0 ? 'Enviar nova versão da arte final' : 'Enviar arte final e liberar download'}
                          <input
                            type="file"
                            accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.psd,.pdf,.zip"
                            style={{ display: 'none' }}
                            disabled={busy}
                            onChange={(e) => {
                              void handleDeliverFile(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Painel de Chat Direto */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minHeight: '420px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <MessageSquare size={18} />
                        Comunicação com {selectedReq.customer_name}
                      </h3>
                    </div>

                    <div
                      style={{
                        flex: 1,
                        maxHeight: '360px',
                        minHeight: '240px',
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
                      {messages.length === 0 ? (
                        <p className="muted" style={{ margin: 0 }}>Nenhuma mensagem ainda.</p>
                      ) : (
                        messages.map((m) => {
                          const isOwner = m.sender_type === 'owner';
                          const isSystem = m.sender_type === 'system';
                          return (
                            <div
                              key={m.id}
                              style={{
                                alignSelf: isSystem ? 'center' : isOwner ? 'flex-end' : 'flex-start',
                                maxWidth: isSystem ? '95%' : '82%',
                                padding: '0.55rem 0.8rem',
                                borderRadius: 'var(--radius-sm)',
                                background: isSystem
                                  ? 'rgba(45, 36, 56, 0.08)'
                                  : isOwner
                                  ? 'var(--color-primary)'
                                  : 'var(--color-surface)',
                                color: isOwner ? '#ffffff' : 'var(--color-text)',
                                border: isOwner ? 'none' : '1px solid var(--color-border)',
                                fontSize: isSystem ? '0.84rem' : '0.92rem',
                              }}
                            >
                              {!isSystem && (
                                <div style={{ fontSize: '0.75rem', opacity: 0.8, marginBottom: '0.15rem', fontWeight: 600 }}>
                                  {isOwner ? 'Você (Loja)' : m.sender_name || 'Cliente'} • {new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              )}
                              <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <form onSubmit={handleSendChat} style={{ display: 'flex', gap: '0.5rem' }}>
                      <input
                        type="text"
                        placeholder="Escreva uma mensagem para o cliente..."
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        style={{
                          flex: 1,
                          minHeight: '44px',
                          padding: '0.5rem 0.75rem',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      />
                      <button type="submit" className="btn btn-primary" disabled={busy || !chatText.trim()}>
                        <Send size={16} />
                        Enviar
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
