import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  fetchPublicCategories,
  fetchPublicProducts,
  getPublicPreviewUrl,
  type PublicCategory,
  type PublicProduct,
  type PublicStoreBundle,
} from './storefrontService';

export function StoreCatalogPage({ forcedType }: { forcedType?: 'digital_art' | 'bundle' }) {
  const { store } = useOutletContext<PublicStoreBundle>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = searchParams.get('categoria') ?? '';
  const query = searchParams.get('q') ?? '';
  const typeFilter = forcedType ?? ((searchParams.get('tipo') as 'digital_art' | 'bundle' | '') || '');

  useEffect(() => {
    void fetchPublicCategories(store.id).then(setCategories).catch(() => {});
  }, [store.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchPublicProducts(store.id, {
      categoryId: selectedCategory || undefined,
      type: typeFilter || undefined,
      query: query || undefined,
    })
      .then((res) => {
        if (active) setProducts(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erro ao carregar catálogo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [store.id, selectedCategory, typeFilter, query]);

  return (
    <section aria-labelledby="catalog-title">
      <h1 id="catalog-title">{forcedType === 'bundle' ? 'Kits e Coleções' : 'Catálogo de Artes'}</h1>
      <p className="muted">Explore obras publicadas e disponíveis para licenciamento digital.</p>

      <form
        onSubmit={(e) => e.preventDefault()}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginTop: '1.25rem',
          alignItems: 'flex-end',
        }}
      >
        <div className="field" style={{ flex: '1 1 220px' }}>
          <label htmlFor="catalog-search">Buscar por título</label>
          <input
            id="catalog-search"
            type="search"
            value={query}
            placeholder="Ex.: Retrato botânico..."
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('q', e.target.value);
              else next.delete('q');
              setSearchParams(next);
            }}
          />
        </div>

        <div className="field" style={{ minWidth: '180px' }}>
          <label htmlFor="catalog-category">Categoria</label>
          <select
            id="catalog-category"
            value={selectedCategory}
            style={{ minHeight: '44px', padding: '0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('categoria', e.target.value);
              else next.delete('categoria');
              setSearchParams(next);
            }}
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {!forcedType && (
          <div className="field" style={{ minWidth: '160px' }}>
            <label htmlFor="catalog-type">Formato</label>
            <select
              id="catalog-type"
              value={typeFilter}
              style={{ minHeight: '44px', padding: '0.5rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
              onChange={(e) => {
                const next = new URLSearchParams(searchParams);
                if (e.target.value) next.set('tipo', e.target.value);
                else next.delete('tipo');
                setSearchParams(next);
              }}
            >
              <option value="">Todos</option>
              <option value="digital_art">Arte Digital</option>
              <option value="bundle">Kit</option>
            </select>
          </div>
        )}
      </form>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <p className="muted" style={{ marginTop: '1.5rem' }}>
          Buscando obras...
        </p>
      ) : products.length === 0 ? (
        <p className="muted" style={{ marginTop: '1.5rem' }}>
          Nenhum produto publicado encontrado com os filtros selecionados.
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: '1.25rem',
            marginTop: '1.5rem',
          }}
        >
          {products.map((item) => {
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
                <h2 style={{ fontSize: '1.125rem', marginTop: '0.25rem' }}>{item.title}</h2>
                <p className="muted" style={{ flex: 1, margin: 0 }}>
                  {item.description.slice(0, 100)}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.75rem' }}>
                  <strong>
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: item.currency }).format(item.price)}
                  </strong>
                  <Link to={`/loja/${store.slug}/produto/${item.slug}`}>Ver obra</Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
