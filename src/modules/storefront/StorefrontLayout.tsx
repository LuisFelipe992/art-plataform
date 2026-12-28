import { useEffect, useState, type ReactNode } from 'react';
import { Link, Outlet, useParams } from 'react-router-dom';
import { fetchPublicStoreBySlug, type PublicStoreBundle } from './storefrontService';
import { themeToCssVars } from './themeSchema';

export function StorefrontLayout({ children }: { children?: ReactNode }) {
  const { slug } = useParams<{ slug: string }>();
  const [bundle, setBundle] = useState<PublicStoreBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="dashboard-layout" style={{ ...cssVars, backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}>
      <a href="#store-main" className="sr-only">
        Pular para o conteúdo principal
      </a>

      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {bundle.theme.logo_url && (
            <img
              src={bundle.theme.logo_url}
              alt={`Logotipo ${bundle.store.name}`}
              width={40}
              height={40}
              style={{ borderRadius: 'var(--radius-sm)', objectFit: 'cover' }}
            />
          )}
          <div>
            <Link to={`/loja/${bundle.store.slug}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem' }}>
                {bundle.store.name}
              </strong>
            </Link>
          </div>
        </div>

        <nav aria-label="Navegação da loja" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
          <Link to={`/loja/${bundle.store.slug}`}>Início</Link>
          <Link to={`/loja/${bundle.store.slug}/catalogo`}>Catálogo</Link>
          <Link to={`/loja/${bundle.store.slug}/kits`}>Kits</Link>
          <Link to={`/loja/${bundle.store.slug}/encomendas`}>Encomendas</Link>
          <Link to={`/loja/${bundle.store.slug}/carrinho`}>Carrinho</Link>
          <Link to={`/loja/${bundle.store.slug}/meus-pedidos`}>Meus pedidos</Link>
          <Link to={`/loja/${bundle.store.slug}/politicas`}>Políticas & Contato</Link>
        </nav>
      </header>

      <main id="store-main" style={{ flex: 1, maxWidth: '1120px', width: '100%', margin: '2rem auto', padding: '0 1.5rem' }}>
        {children ?? <Outlet context={bundle} />}
      </main>

      <footer style={{ borderTop: '1px solid var(--color-border)', padding: '1.5rem', textAlign: 'center' }}>
        <p className="muted" style={{ margin: 0 }}>
          {bundle.store.name} • Vitrine operada sobre Ateliê Digital
        </p>
      </footer>
    </div>
  );
}
