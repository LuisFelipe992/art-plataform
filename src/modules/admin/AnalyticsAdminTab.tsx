import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, Printer, RefreshCw, TrendingUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type PeriodPreset = '7d' | '30d' | '90d' | 'all' | 'custom';

interface OrderRow {
  id: string;
  order_number: string;
  order_type: 'digital_product' | 'commission';
  status: string;
  total: number;
  paid_amount: number;
  refunded_amount: number;
  currency: string;
  created_at: string;
}

interface PaymentRow {
  order_id: string;
  provider: string;
  status: string;
  amount: number;
  fee_amount: number;
  created_at: string;
}

interface OrderItemRow {
  order_id: string;
  item_type: string;
  title_snapshot: string;
  quantity: number;
  line_total: number;
}

const PAID_STATUSES = new Set([
  'partially_paid',
  'paid',
  'processing',
  'completed',
  'partially_refunded',
  'refunded',
]);

const PROVIDER_LABELS: Record<string, string> = {
  mercado_pago: 'Mercado Pago (Pix)',
  pix_manual: 'Pix Manual',
  bank_transfer: 'Transferência Bancária',
  paypal: 'PayPal',
  asaas: 'Asaas',
  efi: 'Efí',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function AnalyticsAdminTab({
  storeId,
  storeName = 'Loja',
  storeSlug = 'loja',
}: {
  storeId: string;
  storeName?: string;
  storeSlug?: string;
}) {
  const [period, setPeriod] = useState<PeriodPreset>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItemRow[]>([]);
  const [commCount, setCommCount] = useState({ total: 0, open: 0, completed: 0 });
  const [customerCount, setCustomerCount] = useState(0);
  const [downloadsIssued, setDownloadsIssued] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAnalytics() {
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, paymentsRes, itemsRes, commRes, custRes, dlRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id, order_number, order_type, status, total, paid_amount, refunded_amount, currency, created_at')
          .eq('store_id', storeId)
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('order_id, provider, status, amount, fee_amount, created_at')
          .eq('store_id', storeId),
        supabase
          .from('order_items')
          .select('order_id, item_type, title_snapshot, quantity, line_total')
          .eq('store_id', storeId),
        supabase
          .from('commission_requests')
          .select('id, status')
          .eq('store_id', storeId),
        supabase
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('store_id', storeId),
        supabase
          .from('download_logs')
          .select('id', { count: 'exact', head: true })
          .eq('store_id', storeId)
          .eq('result', 'issued'),
      ]);

      if (ordersRes.error) throw new Error(ordersRes.error.message);
      if (paymentsRes.error) throw new Error(paymentsRes.error.message);

      setOrders((ordersRes.data ?? []) as OrderRow[]);
      setPayments((paymentsRes.data ?? []) as PaymentRow[]);
      setOrderItems((itemsRes.data ?? []) as OrderItemRow[]);

      const comms = commRes.data ?? [];
      setCommCount({
        total: comms.length,
        open: comms.filter((c) => !['completed', 'rejected', 'cancelled', 'expired'].includes(c.status as string)).length,
        completed: comms.filter((c) => c.status === 'completed').length,
      });
      setCustomerCount(custRes.count ?? 0);
      setDownloadsIssued(dlRes.count ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar analytics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAnalytics();
  }, [storeId]);

  const dateBounds = useMemo(() => {
    const now = new Date();
    if (period === 'all') return { start: null as Date | null, end: null as Date | null };
    if (period === 'custom') {
      return {
        start: customStart ? new Date(`${customStart}T00:00:00`) : null,
        end: customEnd ? new Date(`${customEnd}T23:59:59`) : null,
      };
    }
    const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
    return {
      start: new Date(now.getTime() - days * 24 * 60 * 60 * 1000),
      end: now,
    };
  }, [period, customStart, customEnd]);

  const metrics = useMemo(() => {
    const filteredOrders = orders.filter((o) => {
      const d = new Date(o.created_at);
      if (dateBounds.start && d < dateBounds.start) return false;
      if (dateBounds.end && d > dateBounds.end) return false;
      return true;
    });

    const filteredOrderIds = new Set(filteredOrders.map((o) => o.id));
    const paidOrders = filteredOrders.filter((o) => PAID_STATUSES.has(o.status));
    const paidOrderIds = new Set(paidOrders.map((o) => o.id));
    const pendingOrders = filteredOrders.filter((o) => o.status === 'pending_payment');

    const gross = paidOrders.reduce((acc, o) => acc + Number(o.paid_amount ?? 0), 0);
    const refunds = paidOrders.reduce((acc, o) => acc + Number(o.refunded_amount ?? 0), 0);

    const paidPayments = payments.filter(
      (p) => paidOrderIds.has(p.order_id) && ['paid', 'partially_refunded', 'refunded'].includes(p.status)
    );
    const fees = paidPayments.reduce((acc, p) => acc + Number(p.fee_amount ?? 0), 0);
    const net = Math.max(0, gross - fees - refunds);

    const totalOrdersCount = filteredOrders.length;
    const paidCount = paidOrders.length;
    const avgTicket = paidCount > 0 ? gross / paidCount : 0;
    const conversionRate = totalOrdersCount > 0 ? (paidCount / totalOrdersCount) * 100 : 0;

    const digitalRevenue = paidOrders
      .filter((o) => o.order_type === 'digital_product')
      .reduce((acc, o) => acc + Number(o.paid_amount ?? 0), 0);
    const commissionRevenue = paidOrders
      .filter((o) => o.order_type === 'commission')
      .reduce((acc, o) => acc + Number(o.paid_amount ?? 0), 0);

    // Mix de meios de pagamento
    const byProviderMap = new Map<string, { provider: string; count: number; total: number }>();
    for (const p of paidPayments) {
      const prev = byProviderMap.get(p.provider) ?? { provider: p.provider, count: 0, total: 0 };
      prev.count += 1;
      prev.total += Number(p.amount ?? 0);
      byProviderMap.set(p.provider, prev);
    }
    const paymentMix = Array.from(byProviderMap.values()).sort((a, b) => b.total - a.total);

    // Top itens vendidos (apenas pedidos pagos)
    const topMap = new Map<string, { title: string; type: string; units: number; revenue: number }>();
    for (const item of orderItems) {
      if (!paidOrderIds.has(item.order_id)) continue;
      const key = `${item.item_type}::${item.title_snapshot}`;
      const prev = topMap.get(key) ?? {
        title: item.title_snapshot,
        type: item.item_type === 'commission' ? 'Encomenda' : 'Arte / Pack',
        units: 0,
        revenue: 0,
      };
      prev.units += Number(item.quantity ?? 1);
      prev.revenue += Number(item.line_total ?? 0);
      topMap.set(key, prev);
    }
    const topItems = Array.from(topMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    // Evolução diária (pedidos pagos)
    const dailyMap = new Map<string, { date: string; total: number; count: number }>();
    for (const o of paidOrders) {
      const day = o.created_at.slice(0, 10);
      const prev = dailyMap.get(day) ?? { date: day, total: 0, count: 0 };
      prev.total += Number(o.paid_amount ?? 0);
      prev.count += 1;
      dailyMap.set(day, prev);
    }
    const dailySeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    return {
      filteredOrders,
      filteredOrderIds,
      paidOrders,
      pendingCount: pendingOrders.length,
      gross,
      fees,
      refunds,
      net,
      paidCount,
      totalOrdersCount,
      avgTicket,
      conversionRate,
      digitalRevenue,
      commissionRevenue,
      paymentMix,
      topItems,
      dailySeries,
    };
  }, [orders, payments, orderItems, dateBounds]);

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  const periodLabel =
    period === '7d'
      ? 'Últimos 7 dias'
      : period === '30d'
      ? 'Últimos 30 dias'
      : period === '90d'
      ? 'Últimos 90 dias'
      : period === 'all'
      ? 'Todo o período'
      : `${customStart} a ${customEnd}`;

  function handleExportCsv() {
    const lines: string[] = [];
    const sep = ';';
    lines.push(`Relatório Financeiro e Analytics - ${storeName}`);
    lines.push(`Período${sep}${periodLabel}`);
    lines.push(`Gerado em${sep}${new Date().toLocaleString('pt-BR')}`);
    lines.push('');
    lines.push(`RESUMO EXECUTIVO${sep}VALOR`);
    lines.push(`Faturamento Bruto (Pago)${sep}${metrics.gross.toFixed(2).replace('.', ',')}`);
    lines.push(`Taxas de Gateway${sep}${metrics.fees.toFixed(2).replace('.', ',')}`);
    lines.push(`Reembolsos / Estornos${sep}${metrics.refunds.toFixed(2).replace('.', ',')}`);
    lines.push(`Receita Líquida Estimada${sep}${metrics.net.toFixed(2).replace('.', ',')}`);
    lines.push(`Pedidos Pagos${sep}${metrics.paidCount}`);
    lines.push(`Pedidos Totais (incl. pendentes)${sep}${metrics.totalOrdersCount}`);
    lines.push(`Taxa de Conversão (%)${sep}${metrics.conversionRate.toFixed(1).replace('.', ',')}%`);
    lines.push(`Ticket Médio${sep}${metrics.avgTicket.toFixed(2).replace('.', ',')}`);
    lines.push(`Receita Artes e Packs${sep}${metrics.digitalRevenue.toFixed(2).replace('.', ',')}`);
    lines.push(`Receita Encomendas${sep}${metrics.commissionRevenue.toFixed(2).replace('.', ',')}`);
    lines.push('');
    lines.push(['Pedido', 'Tipo', 'Status', 'Data', 'Total (BRL)', 'Pago (BRL)', 'Reembolsado (BRL)'].join(sep));

    for (const o of metrics.filteredOrders) {
      lines.push(
        [
          o.order_number,
          o.order_type === 'commission' ? 'Encomenda' : 'Produto Digital',
          o.status,
          new Date(o.created_at).toLocaleString('pt-BR'),
          Number(o.total).toFixed(2).replace('.', ','),
          Number(o.paid_amount).toFixed(2).replace('.', ','),
          Number(o.refunded_amount).toFixed(2).replace('.', ','),
        ].join(sep)
      );
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-${storeSlug}-${period}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handlePrintReport() {
    const win = window.open('', '_blank', 'width=960,height=780');
    if (!win) return;

    const rowsHtml = metrics.filteredOrders
      .slice(0, 100)
      .map(
        (o) => `
        <tr>
          <td>${escapeHtml(o.order_number)}</td>
          <td>${o.order_type === 'commission' ? 'Encomenda' : 'Arte/Pack'}</td>
          <td>${escapeHtml(o.status)}</td>
          <td>${new Date(o.created_at).toLocaleDateString('pt-BR')}</td>
          <td style="text-align:right">${fmt(Number(o.total))}</td>
          <td style="text-align:right">${fmt(Number(o.paid_amount))}</td>
        </tr>`
      )
      .join('');

    const topHtml = metrics.topItems
      .map(
        (item) => `
        <tr>
          <td>${escapeHtml(item.title)}</td>
          <td>${escapeHtml(item.type)}</td>
          <td style="text-align:right">${item.units}</td>
          <td style="text-align:right">${fmt(item.revenue)}</td>
        </tr>`
      )
      .join('');

    win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Financeiro — ${escapeHtml(storeName)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1f1a24; padding: 32px; max-width: 900px; margin: 0 auto; }
    h1 { margin: 0 0 4px; font-size: 22px; }
    .meta { color: #665e6b; font-size: 13px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #e2dce6; border-radius: 8px; padding: 12px; }
    .kpi span { display: block; color: #665e6b; font-size: 12px; }
    .kpi strong { font-size: 17px; }
    h2 { font-size: 16px; margin: 24px 0 8px; border-bottom: 1px solid #e2dce6; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #eee; padding: 8px 6px; text-align: left; }
    th { background: #f8f5fa; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>Relatório Financeiro & Analytics — ${escapeHtml(storeName)}</h1>
  <div class="meta">Período: ${escapeHtml(periodLabel)} • Gerado em ${new Date().toLocaleString('pt-BR')}</div>
  <div class="grid">
    <div class="kpi"><span>Faturamento Bruto</span><strong>${fmt(metrics.gross)}</strong></div>
    <div class="kpi"><span>Receita Líquida</span><strong>${fmt(metrics.net)}</strong></div>
    <div class="kpi"><span>Ticket Médio</span><strong>${fmt(metrics.avgTicket)}</strong></div>
    <div class="kpi"><span>Conversão</span><strong>${metrics.conversionRate.toFixed(1)}% (${metrics.paidCount}/${metrics.totalOrdersCount})</strong></div>
  </div>
  <h2>Top Produtos, Packs & Encomendas</h2>
  <table>
    <thead><tr><th>Item</th><th>Tipo</th><th style="text-align:right">Qtd</th><th style="text-align:right">Receita</th></tr></thead>
    <tbody>${topHtml || '<tr><td colspan="4">Nenhum item pago neste período.</td></tr>'}</tbody>
  </table>
  <h2>Pedidos no Período (${metrics.filteredOrders.length})</h2>
  <table>
    <thead><tr><th>Pedido</th><th>Origem</th><th>Status</th><th>Data</th><th style="text-align:right">Total</th><th style="text-align:right">Pago</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="6">Nenhum pedido no período.</td></tr>'}</tbody>
  </table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  }

  if (loading) return <p className="muted" style={{ marginTop: '1rem' }}>Calculando métricas e relatórios...</p>;
  if (error) return <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>;

  const maxDayTotal = Math.max(1, ...metrics.dailySeries.map((d) => d.total));
  const maxProviderTotal = Math.max(1, ...metrics.paymentMix.map((p) => p.total));

  return (
    <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
        <div>
          <h3 style={{ margin: '0 0 0.25rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <BarChart3 size={20} />
            Analytics Executivo & Relatórios
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            Métricas reais de vendas, conversão, canais, meios de pagamento e exportação.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => void loadAnalytics()}>
            <RefreshCw size={15} />
            Atualizar
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            <FileSpreadsheet size={15} />
            Exportar CSV (Excel)
          </button>
          <button type="button" className="btn btn-primary" onClick={handlePrintReport}>
            <Printer size={15} />
            Gerar Relatório / PDF
          </button>
        </div>
      </div>

      {/* Filtros de período */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
        {(
          [
            { id: '7d', label: '7 dias' },
            { id: '30d', label: '30 dias' },
            { id: '90d', label: '90 dias' },
            { id: 'all', label: 'Todo período' },
            { id: 'custom', label: 'Personalizado' },
          ] as Array<{ id: PeriodPreset; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`btn ${period === item.id ? 'btn-primary' : 'btn-secondary'}`}
            style={{ minHeight: '36px', padding: '0.35rem 0.8rem', fontSize: '0.86rem' }}
            onClick={() => setPeriod(item.id)}
          >
            {item.label}
          </button>
        ))}

        {period === 'custom' && (
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="date"
              aria-label="Data inicial"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              style={{ minHeight: '36px', padding: '0.3rem 0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
            />
            <span className="muted">até</span>
            <input
              type="date"
              aria-label="Data final"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              style={{ minHeight: '36px', padding: '0.3rem 0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
            />
          </div>
        )}
      </div>

      {/* KPIs Principais */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.9rem' }}>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Faturamento Bruto</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.2rem' }}>{fmt(metrics.gross)}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>{metrics.paidCount} pedido(s) confirmado(s)</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Receita Líquida</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#14633a', marginTop: '0.2rem' }}>{fmt(metrics.net)}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Taxas: {fmt(metrics.fees)} • Estornos: {fmt(metrics.refunds)}</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Ticket Médio</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.2rem' }}>{fmt(metrics.avgTicket)}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Por pedido pago</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Conversão de Pagamento</span>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.2rem' }}>{metrics.conversionRate.toFixed(1)}%</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>{metrics.pendingCount} pendente(s) de {metrics.totalOrdersCount}</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Artes & Packs</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>{fmt(metrics.digitalRevenue)}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Catálogo digital</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Encomendas Sob Medida</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>{fmt(metrics.commissionRevenue)}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>{commCount.open} ativa(s) • {commCount.completed} concluída(s)</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Clientes Únicos (Loja)</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>{customerCount}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Compradores & solicitantes</span>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <span className="muted">Downloads Liberados</span>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>{downloadsIssued}</div>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Entregas auditadas</span>
        </div>
      </div>

      {/* Evolução Diária + Mix de Pagamentos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
        <section className="card" style={{ padding: '1.25rem' }}>
          <h4 style={{ margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <TrendingUp size={18} />
            Receita Diária (últimos dias com venda)
          </h4>
          {metrics.dailySeries.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Sem vendas confirmadas no período selecionado.</p>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', height: '160px', paddingTop: '1rem' }}>
              {metrics.dailySeries.map((day) => {
                const pct = Math.max(8, Math.round((day.total / maxDayTotal) * 100));
                return (
                  <div
                    key={day.date}
                    title={`${new Date(day.date + 'T12:00:00').toLocaleDateString('pt-BR')}: ${fmt(day.total)} (${day.count} pedido(s))`}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      height: '100%',
                      justifyContent: 'flex-end',
                      gap: '0.3rem',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        maxWidth: '34px',
                        height: `${pct}%`,
                        background: 'var(--color-primary)',
                        borderRadius: '4px 4px 0 0',
                      }}
                    />
                    <span className="muted" style={{ fontSize: '0.7rem' }}>
                      {day.date.slice(8)}/{day.date.slice(5, 7)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card" style={{ padding: '1.25rem' }}>
          <h4 style={{ margin: '0 0 0.75rem' }}>Receita por Forma de Pagamento</h4>
          {metrics.paymentMix.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Nenhum pagamento confirmado neste período.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {metrics.paymentMix.map((p) => {
                const widthPct = Math.max(4, Math.round((p.total / maxProviderTotal) * 100));
                return (
                  <div key={p.provider}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: '0.25rem' }}>
                      <strong>{PROVIDER_LABELS[p.provider] ?? p.provider}</strong>
                      <span>{fmt(p.total)} ({p.count}x)</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--color-surface-alt)', overflow: 'hidden' }}>
                      <div style={{ width: `${widthPct}%`, height: '100%', background: 'var(--color-accent)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Top Itens + Tabela Recente */}
      <section className="card" style={{ padding: '1.25rem' }}>
        <h4 style={{ margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Download size={18} />
          Top Produtos, Packs & Encomendas no Período
        </h4>
        {metrics.topItems.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Nenhum item vendido no período selecionado.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.92rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)', textAlign: 'left' }}>
                  <th style={{ padding: '0.5rem' }}>Item</th>
                  <th style={{ padding: '0.5rem' }}>Categoria</th>
                  <th style={{ padding: '0.5rem', textAlign: 'right' }}>Unidades</th>
                  <th style={{ padding: '0.5rem', textAlign: 'right' }}>Receita</th>
                </tr>
              </thead>
              <tbody>
                {metrics.topItems.map((item) => (
                  <tr key={`${item.type}-${item.title}`} style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600 }}>{item.title}</td>
                    <td style={{ padding: '0.55rem 0.5rem' }}><span className="badge">{item.type}</span></td>
                    <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>{item.units}</td>
                    <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontWeight: 600 }}>{fmt(item.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
