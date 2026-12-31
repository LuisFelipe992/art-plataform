import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { fetchPublicStoreBySlug, type PublicStoreBundle } from './storefrontService';
import { themeToCssVars } from './themeSchema';
import { loadDigitalCart } from '@/modules/cart/cartStore';

export function StorefrontLayout({ children }: { children?: ReactNode }) {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const [bundle, setBundle] = useState<PublicStoreBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetchPublicStoreBySlug(slug)
      .then((res) => {
        if (active) setBundle(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erro ao carregar loja.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="auth-shell" aria-busy="true">
        <p className="muted">Carregando vitrine...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="auth-shell">
        <div className="card auth-card alert alert-error" role="alert">
          {error}
        </div>
      </main>
    );
  }

  if (!bundle) {
    return (
      <main className="auth-shell">
        <section className="card auth-card">
          <h1>Loja não encontrada</h1>
          <p className="muted">Esta loja não existe ou ainda não está publicada.</p>
          <Link to="/login" className="btn btn-secondary" style={{ marginTop: '1rem' }}>
            Acessar painel
          </Link>
        </section>
      </main>
    );
  }

  const cssVars = themeToCssVars(bundle.theme);
  const cartCount = loadDigitalCart(bundle.store.id).reduce((acc, i) => acc + i.quantity, 0);

  return (
    <div
      className="dashboard-layout"
      style={{
        ...cssVars,
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text)',
        fontFamily: 'var(--font-body)',
      }}
    >
      <a href="#store-main" className="sr-only">
        Pular para o conteúdo principal
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {bundle.theme.logo_url && (
              <img
                src={bundle.theme.logo_url}
                alt={`Logotipo ${bundle.store.name}`}
                width={42}
                height={42}
                style={{
                  borderRadius: 'var(--radius-sm)',
                  objectFit: 'contain',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                }}
              />
            )}
            <Link to={`/loja/${bundle.store.slug}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', letterSpacing: '-0.01em' }}>
                {bundle.store.name}
              </strong>
            </Link>
          </div>

          <button
            type="button"
            className="btn btn-secondary mobile-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="store-nav"
            aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
            Menu
          </button>

          <nav id="store-nav" aria-label="Navegação da loja" className={`nav-links ${menuOpen ? 'open' : ''}`}>
            <NavLink end to={`/loja/${bundle.store.slug}`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Início
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/catalogo`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Catálogo
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/kits`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Kits
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/encomendas`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Encomendas
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/meus-pedidos`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Meus pedidos
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/politicas`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Políticas
            </NavLink>
            <NavLink to={`/loja/${bundle.store.slug}/carrinho`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <ShoppingBag size={16} />
              Carrinho{cartCount > 0 ? ` (${cartCount})` : ''}
            </NavLink>
          </nav>
        </div>
      </header>

      <main
        id="store-main"
        style={{ flex: 1, maxWidth: '1120px', width: '100%', margin: '1.75rem auto', padding: '0 1rem' }}
      >
        {children ?? <Outlet context={bundle} />}
      </main>

      <footer style={{ borderTop: '1px solid var(--color-border)', padding: '1.75rem 1rem', textAlign: 'center' }}>
        <p className="muted" style={{ margin: 0 }}>
          {bundle.store.name} • Vitrine operada sobre Ateliê Digital
        </p>
      </footer>
    </div>
  );
}
