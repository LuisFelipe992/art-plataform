import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  createAdminCategory,
  fetchStoreThemeDraft,
  listAdminCategories,
  listAdminProducts,
  publishStoreTheme,
  saveStoreThemeDraft,
  type AdminCategory,
  type AdminProduct,
} from './catalogAdminService';
import { storeThemeConfigSchema, themeToCssVars, type StoreThemeConfig } from '@/modules/storefront/themeSchema';
import { updateStoreDetails, type StoreRecord } from '@/modules/stores/storeService';
import { CommissionAdminTab } from '@/modules/commissions/CommissionAdminTab';
import { AnalyticsAdminTab } from './AnalyticsAdminTab';
import { PaymentSettingsAdminTab } from './PaymentSettingsAdminTab';
import { OrdersAdminTab } from './OrdersAdminTab';
import { ProductsAdminTab } from './ProductsAdminTab';

interface StoreAdminPanelProps {
  store: StoreRecord;
  onStoreUpdated: () => Promise<void>;
}

export function StoreAdminPanel({ store, onStoreUpdated }: StoreAdminPanelProps) {
  const [tab, setTab] = useState<
    'products' | 'categories' | 'orders' | 'commissions' | 'payments' | 'analytics' | 'theme' | 'settings'
  >('products');
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [theme, setTheme] = useState<StoreThemeConfig>(() => storeThemeConfigSchema.parse({}));
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');

  const [storeName, setStoreName] = useState(store.name);
  const [storeDesc, setStoreDesc] = useState(store.description ?? '');

  useEffect(() => {
    setStoreName(store.name);
    setStoreDesc(store.description ?? '');
  }, [store.id, store.name, store.description]);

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

  async function handleSaveStoreDetails(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await updateStoreDetails(store.id, { name: storeName, description: storeDesc });
      setFeedback('Dados da loja atualizados!');
      await onStoreUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar loja.');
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
    <section className="card" aria-labelledby="admin-panel-title">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
        <div>
          <h2 id="admin-panel-title">Gerenciar: {store.name}</h2>
          <p className="muted" style={{ margin: 0 }}>
            Vitrine: <code>/loja/{store.slug}</code>
          </p>
        </div>

        <Link to={`/loja/${store.slug}`} className="btn btn-secondary">
          Abrir vitrine pública →
        </Link>
      </div>

      <div className="tab-bar" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'products'} className={`btn ${tab === 'products' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('products')}>
          Produtos & Packs ({products.filter((p) => p.status !== 'archived').length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'orders'} className={`btn ${tab === 'orders' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('orders')}>
          Pedidos
        </button>
        <button type="button" role="tab" aria-selected={tab === 'payments'} className={`btn ${tab === 'payments' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('payments')}>
          Pagamentos & Pix
        </button>
        <button type="button" role="tab" aria-selected={tab === 'categories'} className={`btn ${tab === 'categories' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('categories')}>
          Categorias ({categories.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'commissions'} className={`btn ${tab === 'commissions' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('commissions')}>
          Encomendas
        </button>
        <button type="button" role="tab" aria-selected={tab === 'analytics'} className={`btn ${tab === 'analytics' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('analytics')}>
          Analytics & Financeiro
        </button>
        <button type="button" role="tab" aria-selected={tab === 'theme'} className={`btn ${tab === 'theme' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('theme')}>
          Aparência
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settings'} className={`btn ${tab === 'settings' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('settings')}>
          Editar Loja
        </button>
      </div>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {tab === 'products' && (
        <ProductsAdminTab
          storeId={store.id}
          products={products}
          categories={categories}
          onRefresh={loadStoreData}
        />
      )}

      {tab === 'orders' && <OrdersAdminTab storeId={store.id} />}
      {tab === 'payments' && <PaymentSettingsAdminTab storeId={store.id} />}
      {tab === 'commissions' && <CommissionAdminTab storeId={store.id} />}
      {tab === 'analytics' && <AnalyticsAdminTab storeId={store.id} />}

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

      {tab === 'settings' && (
        <form className="form-stack" style={{ maxWidth: '520px', marginTop: '1.5rem' }} onSubmit={handleSaveStoreDetails}>
          <h3>Dados da Loja</h3>
          <div className="field">
            <label htmlFor="edit-store-name">Nome da loja</label>
            <input
              id="edit-store-name"
              required
              minLength={2}
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-store-desc">Descrição</label>
            <textarea
              id="edit-store-desc"
              rows={3}
              value={storeDesc}
              onChange={(e) => setStoreDesc(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Salvar alterações da loja
          </button>
        </form>
      )}
    </section>
  );
}
