import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { MessageSquare, Send, Upload } from 'lucide-react';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import {
  createGuestCommissionRequest,
  listPublicCommissionServices,
  loadRecentCommissions,
  saveRecentCommission,
  type CommissionServiceRecord,
} from './commissionService';

export function StoreCommissionsPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const navigate = useNavigate();
  const [services, setServices] = useState<CommissionServiceRecord[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [goal, setGoal] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [referenceFile, setReferenceFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recentCommissions = loadRecentCommissions(store.id);

  useEffect(() => {
    listPublicCommissionServices(store.id)
      .then((list) => {
        setServices(list);
        if (list.length > 0) setSelectedServiceId(list[0].id);
      })
      .finally(() => setLoading(false));
  }, [store.id]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedServiceId) return;
    setError(null);
    setSubmitting(true);
    try {
      const selectedSrv = services.find((s) => s.id === selectedServiceId);
      const res = await createGuestCommissionRequest({
        storeId: store.id,
        serviceId: selectedServiceId,
        customerName,
        customerEmail,
        goal,
        dimensions,
        notes,
        requestedDueDate: dueDate || undefined,
        referenceFile,
      });

      saveRecentCommission(store.id, {
        requestId: res.requestId,
        serviceTitle: selectedSrv?.title ?? 'Encomenda Personalizada',
        guestToken: res.guestAccessToken,
        createdAt: new Date().toISOString(),
      });

      navigate(`/loja/${store.slug}/encomenda/${res.requestId}?token=${encodeURIComponent(res.guestAccessToken)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar solicitação de encomenda.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <section className="card" aria-labelledby="commissions-title">
        <h1 id="commissions-title">Encomendas Personalizadas — {store.name}</h1>
        <p className="muted">
          Solicite uma arte exclusiva sob medida. Após enviar o briefing, você receberá acesso direto ao chat com o artista, orçamento e entrega segura.
        </p>

        {loading ? (
          <p className="muted" style={{ marginTop: '1rem' }}>Carregando serviços...</p>
        ) : services.length === 0 ? (
          <p className="muted" style={{ marginTop: '1rem' }}>Esta loja não possui serviços de encomenda ativos no momento.</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
            <div>
              <h2>1. Escolha o Serviço</h2>
              <ul className="store-list">
                {services.map((srv) => (
                  <li
                    key={srv.id}
                    className={`store-item ${selectedServiceId === srv.id ? 'active' : ''}`}
                    style={{ flexDirection: 'column', alignItems: 'stretch', cursor: 'pointer' }}
                    onClick={() => setSelectedServiceId(srv.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong>{srv.title}</strong>
                      <span className="badge">
                        {srv.pricing_mode === 'fixed' && srv.fixed_price !== null
                          ? `A partir de R$ ${srv.fixed_price.toFixed(2)}`
                          : 'Sob orçamento'}
                      </span>
                    </div>
                    <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                      {srv.description} • {srv.estimated_days} dias • {srv.included_revisions} revisão(ões)
                    </p>
                    <button
                      type="button"
                      className={`btn ${selectedServiceId === srv.id ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ marginTop: '0.5rem', alignSelf: 'flex-start' }}
                      onClick={() => setSelectedServiceId(srv.id)}
                    >
                      {selectedServiceId === srv.id ? 'Selecionado' : 'Selecionar serviço'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSubmit}>
              <h2>2. Seu Briefing & Contato</h2>
              {error && <div className="alert alert-error" role="alert">{error}</div>}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div className="field">
                  <label htmlFor="comm-cust-name">Seu nome</label>
                  <input
                    id="comm-cust-name"
                    required
                    minLength={2}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex.: Ana Paula"
                  />
                </div>
                <div className="field">
                  <label htmlFor="comm-cust-email">Seu e-mail</label>
                  <input
                    id="comm-cust-email"
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="ana@exemplo.com"
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="briefing-goal">Descrição e objetivo da arte (obrigatório)</label>
                <textarea
                  id="briefing-goal"
                  required
                  minLength={10}
                  rows={4}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Descreva estilo, cores, elementos, referências e uso pretendido..."
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div className="field">
                  <label htmlFor="briefing-dim">Dimensões / Formato desejado</label>
                  <input
                    id="briefing-dim"
                    required
                    value={dimensions}
                    onChange={(e) => setDimensions(e.target.value)}
                    placeholder="Ex.: 3000x3000px PNG 300DPI"
                  />
                </div>
                <div className="field">
                  <label htmlFor="briefing-due">Prazo desejado (opcional)</label>
                  <input
                    id="briefing-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="briefing-notes">Observações extras (opcional)</label>
                <input
                  id="briefing-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Preciso também de fundo transparente"
                />
              </div>

              <div className="field">
                <label htmlFor="briefing-ref">Imagem ou PDF de referência (opcional, até 8 MB)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    <Upload size={15} />
                    {referenceFile ? referenceFile.name : 'Anexar referência'}
                    <input
                      id="briefing-ref"
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => setReferenceFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {referenceFile && (
                    <button type="button" className="btn btn-secondary" onClick={() => setReferenceFile(null)}>
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <Send size={16} />
                {submitting ? 'Enviando solicitação...' : 'Enviar solicitação e abrir chat'}
              </button>
            </form>
          </div>
        )}
      </section>

      {recentCommissions.length > 0 && (
        <section className="card" aria-labelledby="recent-comm-title">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <h2 id="recent-comm-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
              <MessageSquare size={20} />
              Suas Encomendas Recentes nesta Loja
            </h2>
            <Link to={`/loja/${store.slug}/meus-pedidos`} style={{ fontSize: '0.88rem' }}>
              Pediu em outro aparelho? Recuperar por e-mail →
            </Link>
          </div>
          <ul className="store-list" style={{ marginTop: '0.75rem' }}>
            {recentCommissions.map((c) => (
              <li key={c.requestId} className="store-item">
                <div>
                  <strong>{c.serviceTitle}</strong>
                  <div className="muted">
                    Solicitada em {new Date(c.createdAt).toLocaleString('pt-BR')}
                  </div>
                </div>
                <Link
                  to={`/loja/${store.slug}/encomenda/${c.requestId}?token=${encodeURIComponent(c.guestToken)}`}
                  className="btn btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  Abrir chat & acompanhar
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
