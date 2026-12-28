import { useEffect, useState } from 'react';
import { CheckCircle } from 'lucide-react';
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

export function OrdersAdminTab({ storeId }: { storeId: string }) {
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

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
      <h3>Pedidos da Loja ({orders.length})</h3>
      <p className="muted">
        Quando o cliente pagar via Pix, Transferência ou PayPal, confirme o recebimento abaixo para liberar o download automaticamente.
      </p>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {loading ? (
        <p className="muted">Carregando pedidos...</p>
      ) : orders.length === 0 ? (
        <p className="muted">Nenhum pedido recebido ainda.</p>
      ) : (
        <ul className="store-list">
          {orders.map((ord) => (
            <li key={ord.id} className="store-item">
              <div>
                <strong>{ord.order_number}</strong>
                <div className="muted">
                  Total: R$ {Number(ord.total).toFixed(2)} • Pago: R$ {Number(ord.paid_amount).toFixed(2)}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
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
      )}
    </div>
  );
}
