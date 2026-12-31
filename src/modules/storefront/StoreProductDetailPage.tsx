import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  fetchPublicProductDetail,
  getPublicPreviewUrl,
  type PublicProduct,
  type PublicStoreBundle,
} from './storefrontService';
import { addToDigitalCart } from '@/modules/cart/cartStore';

export function StoreProductDetailPage() {
  const { store } = useOutletContext<PublicStoreBundle>();
  const navigate = useNavigate();
  const { productSlug } = useParams<{ productSlug: string }>();
  const [product, setProduct] = useState<PublicProduct | null>(null);
  const [includedItems, setIncludedItems] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!productSlug) return;
    let active = true;
    setLoading(true);
    fetchPublicProductDetail(store.id, productSlug)
      .then((res) => {
        if (!active) return;
        setProduct(res?.product ?? null);
        setIncludedItems(res?.includedItems ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [store.id, productSlug]);

  if (loading) return <p className="muted">Carregando detalhes da obra...</p>;
  if (!product) {
    return (
      <section className="card">
        <h1>Obra não encontrada</h1>
        <p className="muted">Este produto não está disponível ou foi arquivado.</p>
        <Link to={`/loja/${store.slug}/catalogo`}>Voltar ao catálogo</Link>
      </section>
    );
  }

  const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: product.currency });

  return (
    <article className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <Link to={`/loja/${store.slug}/catalogo`}>← Voltar ao catálogo</Link>

      {product.media && product.media.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '1rem',
          }}
        >
          {product.media.map((m) => (
            <img
              key={m.id}
              src={getPublicPreviewUrl(m.storage_path)}
              alt={`Prévia de ${product.title}`}
              style={{
                width: '100%',
                maxHeight: '460px',
                objectFit: 'contain',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-surface-alt)',
                padding: '0.5rem',
              }}
            />
          ))}
        </div>
      )}

      <div>
        <span className="badge">{product.type === 'bundle' ? 'Kit Exclusivo' : 'Arte Digital'}</span>
        <h1 style={{ marginTop: '0.5rem' }}>{product.title}</h1>
        <p className="muted">Licença: {product.license_terms_version}</p>
      </div>

      <p style={{ whiteSpace: 'pre-line', margin: 0 }}>{product.description}</p>

      {includedItems.length > 0 && (
        <section aria-labelledby="bundle-includes-title" style={{ borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
          <h2 id="bundle-includes-title" style={{ fontSize: '1.125rem' }}>
            Itens incluídos neste kit
          </h2>
          <ul>
            {includedItems.map((inc) => (
              <li key={inc.id}>
                <Link to={`/loja/${store.slug}/produto/${inc.slug}`}>{inc.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem', borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
        <div>
          {product.compare_at_price !== null && (
            <span className="muted" style={{ textDecoration: 'line-through', marginRight: '0.5rem' }}>
              {formatter.format(product.compare_at_price)}
            </span>
          )}
          <strong style={{ fontSize: '1.5rem' }}>{formatter.format(product.price)}</strong>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            addToDigitalCart(store.id, {
              productId: product.id,
              title: product.title,
              slug: product.slug,
              unitPrice: product.price,
              currency: product.currency,
            });
            navigate(`/loja/${store.slug}/carrinho`);
          }}
        >
          Adicionar ao carrinho
        </button>
        <span className="muted">
          Entrega digital autenticada após confirmação do pagamento.
        </span>
      </div>
    </article>
  );
}
