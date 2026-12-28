import { Link, useOutletContext } from 'react-router-dom';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { loadRecentOrders } from './recentOrdersStore';

export function MyOrdersPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const orders = loadRecentOrders(store.id);

  return (
    <section className="card" aria-labelledby="my-orders-title">
      <h1 id="my-orders-title">Meus Pedidos — {store.name}</h1>
      <p className="muted">
        Pedidos realizados neste navegador. Clique em qualquer pedido para acompanhar o pagamento ou baixar seus arquivos.
      </p>

      {orders.length === 0 ? (
        <div style={{ marginTop: '1.25rem' }}>
          <p className="muted">Nenhum pedido encontrado neste navegador.</p>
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
  );
}
