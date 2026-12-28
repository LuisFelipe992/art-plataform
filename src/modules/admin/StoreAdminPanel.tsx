import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  createAdminCategory,
  createAdminProduct,
  deleteAdminProduct,
  fetchStoreThemeDraft,
  listAdminCategories,
  listAdminProducts,
  publishStoreTheme,
  saveStoreThemeDraft,
  updateProductStatus,
  uploadProductOriginalFile,
  type AdminCategory,
  type AdminProduct,
} from './catalogAdminService';
import { storeThemeConfigSchema, themeToCssVars, type StoreThemeConfig } from '@/modules/storefront/themeSchema';
import type { StoreRecord } from '@/modules/stores/storeService';
import { CommissionAdminTab } from '@/modules/commissions/CommissionAdminTab';
import { AnalyticsAdminTab } from './AnalyticsAdminTab';
import { PaymentSettingsAdminTab } from './PaymentSettingsAdminTab';
import { OrdersAdminTab } from './OrdersAdminTab';

export function StoreAdminPanel({ store }: { store: StoreRecord }) {
  const [tab, setTab] = useState<'products' | 'categories' | 'orders' | 'commissions' | 'payments' | 'analytics' | 'theme'>('products');
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [theme, setTheme] = useState<StoreThemeConfig>(() => storeThemeConfigSchema.parse({}));
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [prodTitle, setProdTitle] = useState('');
  const [prodSlug, setProdSlug] = useState('');
  const [prodPrice, setProdPrice] = useState('49.90');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');

  async function loadStoreData() {
    setError(null);
    try {
      const [cats, prods, draft] = await Promise.all([
        listAdminCategories(store.id),
        listAdminProducts(store.id),
        fetchStoreThemeDraft(store.id),
      ]);
      setCategories(cats);
      setProducts(prods);
      setTheme(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados da loja.');
    }
  }

  useEffect(() => {
    void loadStoreData();
  }, [store.id]);

  async function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await createAdminCategory(store.id, catName, catSlug);
      setCatName('');
      setCatSlug('');
      setFeedback('Categoria criada.');
      await loadStoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar categoria.');
    }
  }

  async function handleCreateProduct(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await createAdminProduct({
        store_id: store.id,
        category_id: prodCategoryId || null,
        type: 'digital_art',
        title: prodTitle,
        slug: prodSlug,
        description: prodDesc,
        price: Number(prodPrice),
      });
      setProdTitle('');
      setProdSlug('');
      setProdDesc('');
      setFeedback('Produto criado em rascunho.');
      await loadStoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar produto.');
    }
  }

  async function handleUploadFile(productId: string, file: File | undefined) {
    if (!file) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await uploadProductOriginalFile(store.id, productId, file);
      setFeedback(`Arquivo original enviado (v${res.version}, SHA-256: ${res.checksum.slice(0, 12)}...) e prévia gerada na vitrine!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no upload seguro.');
    }
  }

  async function handleDeleteProduct(product: AdminProduct) {
    setError(null);
    setFeedback(null);
    try {
      const result = await deleteAdminProduct(store.id, product.id);
      setFeedback(
        result === 'deleted'
          ? `Arte "${product.title}" removida.`
          : `Arte "${product.title}" possui pedidos vinculados e foi arquivada (oculta da vitrine).`
      );
      await loadStoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover produto.');
    }
  }

  async function handleToggleStatus(product: AdminProduct, nextStatus: 'published' | 'draft' | 'archived') {
    setError(null);
    setFeedback(null);
    try {
      await updateProductStatus(store.id, product.id, nextStatus);
      setFeedback(`Status de "${product.title}" atualizado para ${nextStatus}.`);
      await loadStoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  }

  async function handleThemeAction(publish: boolean) {
    setError(null);
    setFeedback(null);
    try {
      if (publish) {
        await publishStoreTheme(store.id, theme);
        setFeedback('Tema publicado na vitrine!');
      } else {
        await saveStoreThemeDraft(store.id, theme);
        setFeedback('Rascunho de tema salvo.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar tema.');
    }
  }

  return (
    <section className="card" style={{ gridColumn: '1 / -1' }} aria-labelledby="admin-panel-title">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
        <div>
          <h2 id="admin-panel-title">Gerenciar Loja: {store.name}</h2>
          <p className="muted" style={{ margin: 0 }}>
            Administração isolada por tenant (`{store.id}`).
          </p>
        </div>

        <Link to={`/loja/${store.slug}`} className="btn btn-secondary" style={{ textDecoration: 'none' }}>
          Abrir vitrine pública →
        </Link>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem', flexWrap: 'wrap' }} role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'products'} className={`btn ${tab === 'products' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('products')}>
          Produtos ({products.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'categories'} className={`btn ${tab === 'categories' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('categories')}>
          Categorias ({categories.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'orders'} className={`btn ${tab === 'orders' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('orders')}>
          Pedidos
        </button>
        <button type="button" role="tab" aria-selected={tab === 'commissions'} className={`btn ${tab === 'commissions' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('commissions')}>
          Encomendas
        </button>
        <button type="button" role="tab" aria-selected={tab === 'payments'} className={`btn ${tab === 'payments' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('payments')}>
          Pagamentos & Pix
        </button>
        <button type="button" role="tab" aria-selected={tab === 'analytics'} className={`btn ${tab === 'analytics' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('analytics')}>
          Analytics & Financeiro
        </button>
        <button type="button" role="tab" aria-selected={tab === 'theme'} className={`btn ${tab === 'theme' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('theme')}>
          Personalização & Preview
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      )}
      {feedback && (
        <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
          {feedback}
        </div>
      )}

      {tab === 'products' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleCreateProduct}>
            <h3>Novo Produto Digital</h3>
            <div className="field">
              <label htmlFor="prod-title">Título</label>
              <input id="prod-title" required minLength={2} value={prodTitle} onChange={(e) => setProdTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="prod-slug">Slug</label>
              <input id="prod-slug" required pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$" value={prodSlug} onChange={(e) => setProdSlug(e.target.value.toLowerCase())} />
            </div>
            <div className="field">
              <label htmlFor="prod-price">Preço (BRL)</label>
              <input id="prod-price" type="number" step="0.01" min="0" required value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="prod-cat">Categoria</label>
              <select id="prod-cat" value={prodCategoryId} onChange={(e) => setProdCategoryId(e.target.value)} style={{ minHeight: '44px', padding: '0.5rem' }}>
                <option value="">Sem categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="prod-desc">Descrição</label>
              <textarea id="prod-desc" rows={2} value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary">Salvar rascunho</button>
          </form>

          <div>
            <h3>Catálogo da Loja</h3>
            {products.length === 0 ? (
              <p className="muted">Nenhum produto cadastrado.</p>
            ) : (
              <ul className="store-list">
                {products.map((p) => (
                  <li key={p.id} className="store-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong>{p.title}</strong>
                      <span className="badge">{p.status}</span>
                    </div>
                    <span className="muted">/{p.slug} • R$ {p.price.toFixed(2)}</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem', alignItems: 'center' }}>
                      <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                        Upload original privado
                        <input
                          type="file"
                          style={{ display: 'none' }}
                          onChange={(e) => void handleUploadFile(p.id, e.target.files?.[0])}
                        />
                      </label>
                      {p.status !== 'published' && (
                        <button type="button" className="btn btn-primary" onClick={() => void handleToggleStatus(p, 'published')}>
                          Publicar
                        </button>
                      )}
                      {p.status === 'published' && (
                        <button type="button" className="btn btn-secondary" onClick={() => void handleToggleStatus(p, 'archived')}>
                          Arquivar
                        </button>
                      )}
                      <button type="button" className="btn btn-secondary" onClick={() => void handleDeleteProduct(p)}>
                        Remover
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleCreateCategory}>
            <h3>Nova Categoria</h3>
            <div className="field">
              <label htmlFor="cat-name">Nome</label>
              <input id="cat-name" required value={catName} onChange={(e) => setCatName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cat-slug">Slug</label>
              <input id="cat-slug" required pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$" value={catSlug} onChange={(e) => setCatSlug(e.target.value.toLowerCase())} />
            </div>
            <button type="submit" className="btn btn-primary">Criar categoria</button>
          </form>

          <div>
            <h3>Categorias Ativas</h3>
            <ul className="store-list">
              {categories.map((c) => (
                <li key={c.id} className="store-item">
                  <span><strong>{c.name}</strong> (/{c.slug})</span>
                  <span className="badge">{c.status}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'orders' && <OrdersAdminTab storeId={store.id} />}

      {tab === 'commissions' && <CommissionAdminTab storeId={store.id} />}

      {tab === 'payments' && <PaymentSettingsAdminTab storeId={store.id} />}

      {tab === 'analytics' && <AnalyticsAdminTab storeId={store.id} />}

      {tab === 'theme' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <div className="form-stack" style={{ marginTop: 0 }}>
            <h3>Tokens Visuais</h3>
            <div className="field">
              <label htmlFor="theme-primary">Cor Primária</label>
              <input
                id="theme-primary"
                type="color"
                value={theme.colors.primary}
                onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, primary: e.target.value } })}
              />
            </div>
            <div className="field">
              <label htmlFor="theme-accent">Cor de Destaque</label>
              <input
                id="theme-accent"
                type="color"
                value={theme.colors.accent}
                onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, accent: e.target.value } })}
              />
            </div>
            <div className="field">
              <label htmlFor="theme-hero">Título do Hero</label>
              <input
                id="theme-hero"
                type="text"
                value={theme.hero.title ?? ''}
                placeholder={store.name}
                onChange={(e) => setTheme({ ...theme, hero: { ...theme.hero, title: e.target.value } })}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={() => void handleThemeAction(false)}>
                Salvar rascunho
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleThemeAction(true)}>
                Publicar tema
              </button>
            </div>
          </div>

          <div
            className="card"
            style={{
              ...themeToCssVars(theme),
              background: 'var(--color-background)',
              color: 'var(--color-text)',
            }}
          >
            <p className="brand-eyebrow">Prévia ao vivo</p>
            <h3>{theme.hero.title || store.name}</h3>
            <p className="muted">Exemplo de aparência da vitrine antes da publicação.</p>
            <button type="button" className="btn btn-primary" style={{ background: 'var(--color-primary)' }}>
              Botão de exemplo
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
