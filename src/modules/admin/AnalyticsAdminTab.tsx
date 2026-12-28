import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface FinancialSummary {
  gross: number;
  fees: number;
  refunds: number;
  net: number;
  orderCount: number;
  avgTicket: number;
}

export function AnalyticsAdminTab({ storeId }: { storeId: string }) {
  const [summary, setSummary] = useState<FinancialSummary>({
    gross: 0,
    fees: 0,
    refunds: 0,
    net: 0,
    orderCount: 0,
    avgTicket: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      supabase
        .from('orders')
        .select('total, paid_amount, refunded_amount, status')
        .eq('store_id', storeId)
        .in('status', ['partially_paid', 'paid', 'processing', 'completed', 'partially_refunded', 'refunded']),
      supabase
        .from('payments')
        .select('fee_amount, status')
        .eq('store_id', storeId)
        .in('status', ['paid', 'partially_refunded', 'refunded']),
    ])
      .then(([ordersRes, paymentsRes]) => {
        if (!active) return;
        if (ordersRes.error) throw new Error(ordersRes.error.message);
        if (paymentsRes.error) throw new Error(paymentsRes.error.message);

        const orders = ordersRes.data ?? [];
        const payments = paymentsRes.data ?? [];

        const gross = orders.reduce((acc, o) => acc + Number(o.paid_amount ?? 0), 0);
        const refunds = orders.reduce((acc, o) => acc + Number(o.refunded_amount ?? 0), 0);
        const fees = payments.reduce((acc, p) => acc + Number(p.fee_amount ?? 0), 0);
        const net = Math.max(0, gross - fees - refunds);
        const orderCount = orders.length;
        const avgTicket = orderCount > 0 ? gross / orderCount : 0;

        setSummary({ gross, fees, refunds, net, orderCount, avgTicket });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erro ao carregar analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [storeId]);

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  if (loading) return <p className="muted" style={{ marginTop: '1rem' }}>Calculando métricas financeiras...</p>;
  if (error) return <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>;

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <h3>Resumo Financeiro & Analytics (Conciliado)</h3>
      <p className="muted">
        Valores calculados exclusivamente a partir de pedidos e transações confirmadas desta loja.
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          marginTop: '1rem',
        }}
      >
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Faturamento Bruto</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{fmt(summary.gross)}</div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Taxas de Gateway</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{fmt(summary.fees)}</div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Reembolsos</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{fmt(summary.refunds)}</div>
        </div>
        <div className="card" style={{ padding: '1rem', borderColor: 'var(--color-accent)' }}>
          <span className="muted">Líquido Recebido</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{fmt(summary.net)}</div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Pedidos / Ticket Médio</span>
          <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>
            {summary.orderCount} • {fmt(summary.avgTicket)}
          </div>
        </div>
      </div>
    </div>
  );
}
