import { Link, useOutletContext } from 'react-router-dom';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { loadRecentOrders } from './recentOrdersStore';
import { loadRecentCommissions } from '@/modules/commissions/commissionService';

export function MyOrdersPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const orders = loadRecentOrders(store.id);
  const commissions = loadRecentCommissions(store.id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <section className="card" aria-labelledby="my-orders-title">
        <h1 id="my-orders-title">Meus Pedidos — {store.name}</h1>
        <p className="muted">
          Pedidos realizados neste navegador. Clique em qualquer pedido para acompanhar o pagamento ou baixar seus arquivos.
        </p>

        {orders.length === 0 ? (
          <div style={{ marginTop: '1.25rem' }}>
            <p className="muted">Nenhum pedido digital encontrado neste navegador.</p>
            <Link to={`/loja/${store.slug}/catalogo`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
              Explorar catálogo
            </Link>
          </div>
        ) : (
          <ul className="store-list" style={{ marginTop: '1.25rem' }}>
            {orders.map((o) => (
              <li key={o.orderId} className="store-item">
                <div>
                  <strong>{o.orderNumber}</strong>
                  <div className="muted">
                    Realizado em {new Date(o.createdAt).toLocaleString('pt-BR')}
                  </div>
                </div>
                <Link
                  to={`/loja/${store.slug}/pedido/${o.orderId}?token=${encodeURIComponent(o.guestToken)}`}
                  className="btn btn-primary"
                  style={{ textDecoration: 'none' }}
                >
                  Abrir pedido
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="my-commissions-title">
        <h2 id="my-commissions-title">Minhas Encomendas Personalizadas</h2>
        <p className="muted">
          Acompanhe solicitações sob medida, converse no chat com o artista e baixe suas artes finais.
        </p>

        {commissions.length === 0 ? (
          <div style={{ marginTop: '1rem' }}>
            <p className="muted">Nenhuma encomenda registrada neste navegador.</p>
            <Link to={`/loja/${store.slug}/encomendas`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
              Solicitar encomenda
            </Link>
          </div>
        ) : (
          <ul className="store-list" style={{ marginTop: '1rem' }}>
            {commissions.map((c) => (
              <li key={c.requestId} className="store-item">
                <div>
                  <strong>{c.serviceTitle}</strong>
                  <div className="muted">
                    Enviada em {new Date(c.createdAt).toLocaleString('pt-BR')}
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
        )}
      </section>
    </div>
  );
}
