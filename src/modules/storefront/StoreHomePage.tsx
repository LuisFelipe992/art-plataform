import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  fetchPublicCategories,
  fetchPublicProducts,
  getPublicPreviewUrl,
  type PublicCategory,
  type PublicProduct,
  type PublicStoreBundle,
} from './storefrontService';

import { getThemedPrimaryButtonStyle } from './themeSchema';

export function StoreHomePage() {
  const { store, theme } = useOutletContext<PublicStoreBundle>();
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [featured, setFeatured] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPublicCategories(store.id), fetchPublicProducts(store.id)])
      .then(([cats, prods]) => {
        if (!active) return;
        setCategories(cats);
        setFeatured(prods.slice(0, 6));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [store.id]);

  const primaryBtnStyle = getThemedPrimaryButtonStyle(theme);
  const secondaryBtnStyle = theme.button.style === 'pill' ? { borderRadius: '9999px' } : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
      <section
        className="card"
        style={{
          background: 'linear-gradient(135deg, var(--color-surface) 0%, var(--color-surface-alt) 100%)',
          padding: '2.25rem 2rem',
          display: 'grid',
          gridTemplateColumns: theme.hero.banner_url ? 'repeat(auto-fit, minmax(260px, 1fr))' : '1fr',
          gap: '1.5rem',
          alignItems: 'center',
        }}
        aria-labelledby="hero-title"
      >
        <div>
          <p className="brand-eyebrow">Coleção Autoral</p>
          <h1 id="hero-title" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.5rem)', fontFamily: 'var(--font-heading)' }}>
            {theme.hero.title || store.name}
          </h1>
          <p className="muted" style={{ maxWidth: '64ch' }}>
            {theme.hero.subtitle || store.description || 'Artes digitais prontas e coleções exclusivas.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.5rem' }}>
            <Link
              to={`/loja/${store.slug}/catalogo`}
              className="btn btn-primary"
              style={{ textDecoration: 'none', ...primaryBtnStyle }}
            >
              Explorar catálogo
            </Link>
            <Link
              to={`/loja/${store.slug}/kits`}
              className="btn btn-secondary"
              style={{ textDecoration: 'none', ...secondaryBtnStyle }}
            >
              Ver kits
            </Link>
          </div>
        </div>

        {theme.hero.banner_url && (
          <div
            style={{
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface)',
              maxHeight: '280px',
            }}
          >
            <img
              src={theme.hero.banner_url}
              alt={`Banner de ${store.name}`}
              style={{ width: '100%', height: '100%', maxHeight: '280px', objectFit: 'cover', display: 'block' }}
            />
          </div>
        )}
      </section>

      {categories.length > 0 && (
        <section aria-labelledby="categories-title">
          <h2 id="categories-title">Categorias</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.75rem' }}>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/loja/${store.slug}/catalogo?categoria=${cat.id}`}
                className="btn btn-secondary"
                style={{ textDecoration: 'none' }}
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="featured-title">
        <h2 id="featured-title">Destaques</h2>
        {loading ? (
          <p className="muted">Carregando obras...</p>
        ) : featured.length === 0 ? (
          <div className="card" style={{ marginTop: '1rem' }}>
            <p className="muted" style={{ margin: 0 }}>Nenhuma arte publicada no momento.</p>
          </div>
        ) : (
          <div className="product-grid">
            {featured.map((item) => {
              const preview = item.media?.[0];
              return (
                <article key={item.id} className="product-card">
                  <div className="product-thumb">
                    {preview ? (
                      <img
                        src={getPublicPreviewUrl(preview.storage_path)}
                        alt={`Prévia de ${item.title}`}
                        loading="lazy"
                      />
                    ) : (
                      <span className="muted">Prévia em processamento</span>
                    )}
                  </div>
                  <span className="badge" style={{ alignSelf: 'flex-start', marginTop: '0.25rem' }}>
                    {item.type === 'bundle' ? 'Kit' : 'Arte Digital'}
                  </span>
                  <h3 style={{ fontSize: '1.15rem', margin: '0.15rem 0 0' }}>{item.title}</h3>
                  <p className="muted" style={{ flex: 1, margin: 0 }}>
                    {item.description.slice(0, 90)}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
                    <strong style={{ fontSize: '1.05rem' }}>
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: item.currency }).format(item.price)}
                    </strong>
                    <Link to={`/loja/${store.slug}/produto/${item.slug}`} className="btn btn-secondary" style={{ minHeight: '38px', padding: '0.4rem 0.85rem' }}>
                      Ver detalhes
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
