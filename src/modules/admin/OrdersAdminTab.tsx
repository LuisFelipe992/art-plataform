import { useEffect, useMemo, useState } from 'react';
import { CheckCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AdminOrderRow {
  id: string;
  order_number: string;
  status: string;
  total: number;
  paid_amount: number;
  currency: string;
  created_at: string;
}

const PAGE_SIZE = 10;

export function OrdersAdminTab({ storeId }: { storeId: string }) {
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_payment' | 'paid' | 'refunded'>('all');
  const [page, setPage] = useState(1);

  async function loadOrders() {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('orders')
      .select('id, order_number, status, total, paid_amount, currency, created_at')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });
    setLoading(false);
    if (err) {
      setError(err.message);
      return;
    }
    const sorted = ((data ?? []) as AdminOrderRow[]).sort((a, b) => {
      const aPending = a.status === 'pending_payment' ? 0 : 1;
      const bPending = b.status === 'pending_payment' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    setOrders(sorted);
  }

  useEffect(() => {
    void loadOrders();
  }, [storeId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (q && !o.order_number.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orders, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pendingCount = orders.filter((o) => o.status === 'pending_payment').length;

  async function handleConfirmPayment(orderId: string, orderNumber: string) {
    setError(null);
    setFeedback(null);
    setConfirmingId(orderId);
    const { error: rpcErr } = await supabase.rpc('owner_confirm_manual_payment', {
      p_store_id: storeId,
      p_order_id: orderId,
    });
    setConfirmingId(null);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setFeedback(`Pagamento do pedido ${orderNumber} confirmado! O download do cliente foi liberado.`);
    await loadOrders();
  }

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div>
          <h3 style={{ marginBottom: '0.25rem' }}>
            Pedidos da Loja ({orders.length})
            {pendingCount > 0 && <span className="badge" style={{ marginLeft: '0.5rem' }}>{pendingCount} pendente(s)</span>}
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Pedidos aguardando confirmação aparecem sempre no topo. Pagamentos via Mercado Pago são confirmados automaticamente.
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem', alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label htmlFor="order-search">Buscar por referência</label>
          <input
            id="order-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Ex.: ORD-..."
          />
        </div>
        <div className="field" style={{ minWidth: '180px' }}>
          <label htmlFor="order-status-filter">Filtrar status</label>
          <select
            id="order-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'pending_payment' | 'paid' | 'refunded');
              setPage(1);
            }}
          >
            <option value="all">Todos ({orders.length})</option>
            <option value="pending_payment">Aguardando pagamento ({pendingCount})</option>
            <option value="paid">Pagos</option>
            <option value="refunded">Reembolsados</option>
          </select>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {loading ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Carregando pedidos...</p>
      ) : paginated.length === 0 ? (
        <p className="muted" style={{ marginTop: '1rem' }}>Nenhum pedido encontrado para os filtros atuais.</p>
      ) : (
        <>
          <ul className="store-list">
            {paginated.map((ord) => (
              <li key={ord.id} className="store-item">
                <div>
                  <strong>{ord.order_number}</strong>
                  <div className="muted">
                    Total: R$ {Number(ord.total).toFixed(2)} • Pago: R$ {Number(ord.paid_amount).toFixed(2)} •{' '}
                    {new Date(ord.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <span className="badge">{ord.status}</span>
                  {ord.status === 'pending_payment' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={confirmingId === ord.id}
                      onClick={() => void handleConfirmPayment(ord.id, ord.order_number)}
                    >
                      <CheckCircle size={16} />
                      {confirmingId === ord.id ? 'Confirmando...' : 'Confirmar pagamento'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="muted">
                Página {safePage} de {totalPages} ({filtered.length} pedidos)
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={16} />
                  Anterior
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
