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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
      <section
        className="card"
        style={{
          background: 'linear-gradient(135deg, var(--color-surface) 0%, var(--color-surface-alt) 100%)',
          padding: '2.5rem 2rem',
        }}
        aria-labelledby="hero-title"
      >
        <p className="brand-eyebrow">Coleção Autoral</p>
        <h1 id="hero-title" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.5rem)' }}>
          {theme.hero.title ?? store.name}
        </h1>
        <p className="muted" style={{ maxWidth: '64ch' }}>
          {theme.hero.subtitle ?? store.description ?? 'Artes digitais prontas e coleções exclusivas.'}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.5rem' }}>
          <Link to={`/loja/${store.slug}/catalogo`} className="btn btn-primary" style={{ textDecoration: 'none' }}>
            Explorar catálogo
          </Link>
          <Link to={`/loja/${store.slug}/kits`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
            Ver kits
          </Link>
        </div>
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
          <p className="muted">Nenhuma arte publicada no momento.</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: '1.25rem',
              marginTop: '1rem',
            }}
          >
            {featured.map((item) => {
              const preview = item.media?.[0];
              return (
                <article key={item.id} className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div
                    style={{
                      aspectRatio: '4 / 3',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      background: 'var(--color-surface-alt)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    {preview ? (
                      <img
                        src={getPublicPreviewUrl(preview.storage_path)}
                        alt={`Prévia de ${item.title}`}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span className="muted">Prévia em processamento</span>
                    )}
                  </div>
                  <span className="badge" style={{ alignSelf: 'flex-start', marginTop: '0.25rem' }}>
                    {item.type === 'bundle' ? 'Kit' : 'Arte Digital'}
                  </span>
                  <h3 style={{ fontSize: '1.125rem', marginTop: '0.25rem' }}>{item.title}</h3>
                  <p className="muted" style={{ flex: 1, margin: 0 }}>
                    {item.description.slice(0, 90)}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.75rem' }}>
                    <strong>
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: item.currency }).format(item.price)}
                    </strong>
                    <Link to={`/loja/${store.slug}/produto/${item.slug}`}>Ver detalhes</Link>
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
