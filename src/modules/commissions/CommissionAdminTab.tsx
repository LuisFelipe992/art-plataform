import { useEffect, useState, type FormEvent } from 'react';
import {
  createAdminCommissionService,
  listAdminCommissionRequests,
  listPublicCommissionServices,
  type CommissionRequestRecord,
  type CommissionServiceRecord,
} from './commissionService';

export function CommissionAdminTab({ storeId }: { storeId: string }) {
  const [services, setServices] = useState<CommissionServiceRecord[]>([]);
  const [requests, setRequests] = useState<CommissionRequestRecord[]>([]);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'fixed' | 'quote'>('quote');
  const [fixedPrice, setFixedPrice] = useState('150.00');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      const [srvs, reqs] = await Promise.all([
        listPublicCommissionServices(storeId),
        listAdminCommissionRequests(storeId),
      ]);
      setServices(srvs);
      setRequests(reqs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar encomendas.');
    }
  }

  useEffect(() => {
    void refresh();
  }, [storeId]);

  async function handleCreateService(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await createAdminCommissionService({
        store_id: storeId,
        title,
        description: 'Serviço personalizado sob briefing',
        pricing_mode: mode,
        fixed_price: mode === 'fixed' ? Number(fixedPrice) : null,
        included_revisions: 2,
        estimated_days: 7,
      });
      setTitle('');
      setFeedback('Serviço de encomenda cadastrado.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar serviço.');
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
      <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleCreateService}>
        <h3>Novo Serviço de Encomenda</h3>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {feedback && <div className="alert alert-success" role="status">{feedback}</div>}
        <div className="field">
          <label htmlFor="comm-title">Título do serviço</label>
          <input id="comm-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Retrato Estilizado" />
        </div>
        <div className="field">
          <label htmlFor="comm-mode">Modelo comercial</label>
          <select id="comm-mode" value={mode} onChange={(e) => setMode(e.target.value as 'fixed' | 'quote')} style={{ minHeight: '44px', padding: '0.5rem' }}>
            <option value="quote">Orçamento manual</option>
            <option value="fixed">Preço fixo</option>
          </select>
        </div>
        {mode === 'fixed' && (
          <div className="field">
            <label htmlFor="comm-price">Preço fixo (BRL)</label>
            <input id="comm-price" type="number" step="0.01" min="0" value={fixedPrice} onChange={(e) => setFixedPrice(e.target.value)} />
          </div>
        )}
        <button type="submit" className="btn btn-primary">Cadastrar serviço</button>
      </form>

      <div>
        <h3>Serviços ({services.length}) & Solicitações ({requests.length})</h3>
        <ul className="store-list">
          {services.map((s) => (
            <li key={s.id} className="store-item">
              <div>
                <strong>{s.title}</strong>
                <div className="muted">
                  {s.pricing_mode === 'fixed' ? `Fixo: R$ ${s.fixed_price?.toFixed(2)}` : 'Orçamento manual'}
                </div>
              </div>
              <span className="badge">{s.status}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
