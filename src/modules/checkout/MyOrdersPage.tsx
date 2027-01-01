import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { LogOut, Mail, MessageSquare, RefreshCw, ShoppingBag } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth/AuthContext';
import type { PublicStoreBundle } from '@/modules/storefront/storefrontService';
import { loadRecentOrders } from './recentOrdersStore';
import {
  COMMISSION_STATUS_LABELS,
  loadRecentCommissions,
  recoverAuthenticatedCustomerActivity,
  type RecoveredCustomerActivity,
} from '@/modules/commissions/commissionService';

export function MyOrdersPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const { user, signOut } = useAuth();
  const orders = loadRecentOrders(store.id);
  const commissions = loadRecentCommissions(store.id);

  const [email, setEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  const [recovered, setRecovered] = useState<RecoveredCustomerActivity | null>(null);
  const [loadingRecovered, setLoadingRecovered] = useState(false);

  async function fetchRecovered() {
    if (!user) return;
    setLoadingRecovered(true);
    setOtpError(null);
    try {
      const data = await recoverAuthenticatedCustomerActivity(store.id);
      setRecovered(data);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Não foi possível buscar seus pedidos.');
    } finally {
      setLoadingRecovered(false);
    }
  }

  useEffect(() => {
    if (user) {
      void fetchRecovered();
    } else {
      setRecovered(null);
    }
  }, [user?.id, store.id]);

  async function handleSendMagicLink(e: FormEvent) {
    e.preventDefault();
    setOtpError(null);
    setOtpSent(false);
    setSendingOtp(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: `${window.location.origin}/loja/${store.slug}/meus-pedidos`,
        },
      });
      if (error) throw new Error(error.message);
      setOtpSent(true);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Erro ao enviar link de acesso.');
    } finally {
      setSendingOtp(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Recuperação sem senha em qualquer dispositivo */}
      <section className="card info-panel" aria-labelledby="recover-title">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
          <div>
            <h2 id="recover-title" style={{ margin: '0 0 0.25rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Mail size={20} />
              Acessou de outro aparelho ou fechou o navegador?
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Sem precisar criar senha: informe o e-mail usado na compra ou encomenda e enviaremos um link único para listar todo o seu histórico aqui.
            </p>
          </div>
          {user && (
            <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
              <LogOut size={15} />
              Trocar e-mail ({user.email})
            </button>
          )}
        </div>

        {otpError && <div className="alert alert-error" role="alert" style={{ marginTop: '0.85rem' }}>{otpError}</div>}

        {!user ? (
          <form onSubmit={handleSendMagicLink} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginTop: '1rem', alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 260px' }}>
              <label htmlFor="recover-email">E-mail usado na compra / encomenda</label>
              <input
                id="recover-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seuemail@exemplo.com"
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={sendingOtp}>
              {sendingOtp ? 'Enviando link...' : 'Receber link de acesso por e-mail'}
            </button>
          </form>
        ) : loadingRecovered ? (
          <p className="muted" style={{ marginTop: '1rem' }}>Buscando compras e encomendas de {user.email}...</p>
        ) : recovered ? (
          <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <strong>Registros vinculados a {recovered.email} nesta loja:</strong>
              <button type="button" className="btn btn-secondary" style={{ minHeight: '34px', fontSize: '0.84rem' }} onClick={() => void fetchRecovered()}>
                <RefreshCw size={14} />
                Atualizar lista
              </button>
            </div>

            {recovered.orders.length === 0 && recovered.commissions.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Nenhum pedido ou encomenda encontrado para {recovered.email} nesta loja.
              </p>
            ) : (
              <ul className="store-list" style={{ marginTop: 0 }}>
                {recovered.commissions.map((c) => (
                  <li key={c.id} className="store-item">
                    <div>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong>Encomenda: {c.serviceTitle}</strong>
                        <span className="badge">{COMMISSION_STATUS_LABELS[c.status] ?? c.status}</span>
                      </div>
                      <div className="muted">
                        Solicitada em {new Date(c.created_at).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <Link
                      to={`/loja/${store.slug}/encomenda/${c.id}`}
                      className="btn btn-primary"
                      style={{ textDecoration: 'none' }}
                    >
                      <MessageSquare size={15} />
                      Abrir chat & acompanhar
                    </Link>
                  </li>
                ))}
                {recovered.orders.map((o) => (
                  <li key={o.id} className="store-item">
                    <div>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong>Pedido {o.order_number}</strong>
                        <span className="badge">{o.status}</span>
                      </div>
                      <div className="muted">
                        {o.currency === 'USD' ? 'US$' : 'R$'} {Number(o.total).toFixed(2)} • {new Date(o.created_at).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <Link
                      to={`/loja/${store.slug}/pedido/${o.id}`}
                      className="btn btn-primary"
                      style={{ textDecoration: 'none' }}
                    >
                      <ShoppingBag size={15} />
                      Abrir pedido
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {otpSent && (
          <div className="alert alert-success" role="status" style={{ marginTop: '0.85rem' }}>
            Link enviado para <strong>{email}</strong>! Abra sua caixa de entrada e clique no link para acessar suas encomendas e downloads aqui automaticamente.
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="my-orders-title">
        <h1 id="my-orders-title">Pedidos neste Navegador — {store.name}</h1>
        <p className="muted">
          Pedidos salvos localmente neste aparelho. Clique para acompanhar o pagamento ou baixar seus arquivos.
        </p>

        {orders.length === 0 ? (
          <div style={{ marginTop: '1.25rem' }}>
            <p className="muted">Nenhum pedido digital salvo neste navegador.</p>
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
        <h2 id="my-commissions-title">Encomendas neste Navegador</h2>
        <p className="muted">
          Acompanhe solicitações sob medida, converse no chat com o artista e baixe suas artes finais.
        </p>

        {commissions.length === 0 ? (
          <div style={{ marginTop: '1rem' }}>
            <p className="muted">Nenhuma encomenda salva neste navegador.</p>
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
