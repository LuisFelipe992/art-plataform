import { useEffect, useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { listPublicCommissionServices, type CommissionServiceRecord } from './commissionService';

export function StoreCommissionsPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const [services, setServices] = useState<CommissionServiceRecord[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [goal, setGoal] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listPublicCommissionServices(store.id)
      .then((list) => {
        setServices(list);
        if (list.length > 0) setSelectedServiceId(list[0].id);
      })
      .finally(() => setLoading(false));
  }, [store.id]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // Fluxo separado do carrinho de produtos digitais (RN-013)
    setSubmitted(true);
  }

  return (
    <section className="card" aria-labelledby="commissions-title">
      <h1 id="commissions-title">Encomendas Personalizadas — {store.name}</h1>
      <p className="muted">
        Fluxo exclusivo para artes sob medida (separado do carrinho de produtos digitais). Briefing obrigatório para preço fixo ou orçamento.
      </p>

      {loading ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Carregando serviços...</p>
      ) : services.length === 0 ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Esta loja não possui serviços de encomenda ativos no momento.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <div>
            <h2>Serviços Disponíveis</h2>
            <ul className="store-list">
              {services.map((srv) => (
                <li
                  key={srv.id}
                  className={`store-item ${selectedServiceId === srv.id ? 'active' : ''}`}
                  style={{ flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{srv.title}</strong>
                    <span className="badge">
                      {srv.pricing_mode === 'fixed' && srv.fixed_price !== null
                        ? `R$ ${srv.fixed_price.toFixed(2)}`
                        : 'Sob orçamento'}
                    </span>
                  </div>
                  <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                    {srv.description} • {srv.estimated_days} dias • {srv.included_revisions} revisão(ões)
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ marginTop: '0.5rem', alignSelf: 'flex-start' }}
                    onClick={() => setSelectedServiceId(srv.id)}
                  >
                    Selecionar serviço
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSubmit}>
            <h2>Briefing da Encomenda</h2>
            {submitted && (
              <div className="alert alert-success" role="status">
                Briefing validado! Na versão conectada ao provedor de e-mail, o protocolo é enviado ao artista para orçamento/contratação.
              </div>
            )}
            <div className="field">
              <label htmlFor="briefing-goal">Descrição e objetivo da arte (obrigatório)</label>
              <textarea
                id="briefing-goal"
                required
                minLength={10}
                rows={4}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Descreva estilo, referências e uso pretendido..."
              />
            </div>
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
            <button type="submit" className="btn btn-primary">
              Enviar solicitação de encomenda
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
