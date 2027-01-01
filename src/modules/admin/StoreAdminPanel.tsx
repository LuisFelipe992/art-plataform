import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  ExternalLink,
  FolderTree,
  MessageSquare,
  Package,
  Palette,
  Settings,
  ShoppingBag,
} from 'lucide-react';
import {
  createAdminCategory,
  fetchStoreThemeDraft,
  listAdminCategories,
  listAdminProducts,
  publishStoreTheme,
  saveStoreThemeDraft,
  uploadStoreAsset,
  type AdminCategory,
  type AdminProduct,
} from './catalogAdminService';
import {
  getThemedPrimaryButtonStyle,
  storeThemeConfigSchema,
  themeToCssVars,
  type StoreThemeConfig,
} from '@/modules/storefront/themeSchema';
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
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'banner' | null>(null);

  const THEME_PRESETS: Array<{ label: string; colors: StoreThemeConfig['colors'] }> = [
    {
      label: 'Ateliê Clássico',
      colors: {
        primary: '#2d2438',
        secondary: '#8c5e58',
        accent: '#c87d55',
        background: '#faf7f2',
        surface: '#ffffff',
        text: '#1f1a24',
        muted: '#665e6b',
      },
    },
    {
      label: 'Galeria Minimal',
      colors: {
        primary: '#18181b',
        secondary: '#52525b',
        accent: '#2563eb',
        background: '#f4f4f5',
        surface: '#ffffff',
        text: '#09090b',
        muted: '#71717a',
      },
    },
    {
      label: 'Botânico Suave',
      colors: {
        primary: '#1f4d3a',
        secondary: '#6b8f71',
        accent: '#c97b4b',
        background: '#f3f7f4',
        surface: '#ffffff',
        text: '#162920',
        muted: '#576b60',
      },
    },
    {
      label: 'Editorial Noturno',
      colors: {
        primary: '#e09f7d',
        secondary: '#9d8ca1',
        accent: '#f4b982',
        background: '#16141c',
        surface: '#211e2a',
        text: '#f5f2f7',
        muted: '#b4acc0',
      },
    },
  ];

  async function handleUploadThemeAsset(kind: 'logo' | 'banner', file: File | undefined) {
    if (!file) return;
    setError(null);
    setFeedback(null);
    setUploadingAsset(kind);
    try {
      const publicUrl = await uploadStoreAsset(store.id, kind, file);
      const nextTheme: StoreThemeConfig =
        kind === 'logo'
          ? { ...theme, logo_url: publicUrl }
          : { ...theme, hero: { ...theme.hero, banner_url: publicUrl } };
      setTheme(nextTheme);
      await publishStoreTheme(store.id, nextTheme);
      setFeedback(
        kind === 'logo'
          ? 'Logotipo enviado e já publicado na vitrine!'
          : 'Banner enviado e já publicado na vitrine!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar imagem.');
    } finally {
      setUploadingAsset(null);
    }
  }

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
          <p className="brand-eyebrow" style={{ marginBottom: '0.15rem' }}>Painel da Loja</p>
          <h2 id="admin-panel-title" style={{ margin: 0 }}>{store.name}</h2>
          <p className="muted" style={{ margin: '0.15rem 0 0', fontSize: '0.88rem' }}>
            Vitrine pública: <code>/loja/{store.slug}</code>
          </p>
        </div>

        <Link to={`/loja/${store.slug}`} className="btn btn-secondary">
          <ExternalLink size={16} />
          Abrir vitrine pública
        </Link>
      </div>

      <nav className="tab-bar" role="tablist" aria-label="Menu da loja">
        <button type="button" role="tab" aria-selected={tab === 'products'} className={`tab-item ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>
          <Package size={16} />
          Produtos & Packs ({products.filter((p) => p.status !== 'archived').length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'orders'} className={`tab-item ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <ShoppingBag size={16} />
          Pedidos
        </button>
        <button type="button" role="tab" aria-selected={tab === 'payments'} className={`tab-item ${tab === 'payments' ? 'active' : ''}`} onClick={() => setTab('payments')}>
          <CreditCard size={16} />
          Pagamentos & Pix
        </button>
        <button type="button" role="tab" aria-selected={tab === 'categories'} className={`tab-item ${tab === 'categories' ? 'active' : ''}`} onClick={() => setTab('categories')}>
          <FolderTree size={16} />
          Categorias ({categories.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'commissions'} className={`tab-item ${tab === 'commissions' ? 'active' : ''}`} onClick={() => setTab('commissions')}>
          <MessageSquare size={16} />
          Encomendas
        </button>
        <button type="button" role="tab" aria-selected={tab === 'analytics'} className={`tab-item ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>
          <BarChart3 size={16} />
          Analytics & Relatórios
        </button>
        <button type="button" role="tab" aria-selected={tab === 'theme'} className={`tab-item ${tab === 'theme' ? 'active' : ''}`} onClick={() => setTab('theme')}>
          <Palette size={16} />
          Logo, Marca d&apos;Água & Visual
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settings'} className={`tab-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings size={16} />
          Dados da Loja
        </button>
      </nav>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {tab === 'products' && (
        <ProductsAdminTab
          storeId={store.id}
          products={products}
          categories={categories}
          watermark={theme.watermark}
          onOpenWatermarkSettings={() => setTab('theme')}
          onRefresh={loadStoreData}
        />
      )}

      {tab === 'orders' && <OrdersAdminTab storeId={store.id} />}
      {tab === 'payments' && <PaymentSettingsAdminTab storeId={store.id} storeSlug={store.slug} />}
      {tab === 'commissions' && <CommissionAdminTab storeId={store.id} />}
      {tab === 'analytics' && (
        <AnalyticsAdminTab storeId={store.id} storeName={store.name} storeSlug={store.slug} />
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

      {tab === 'theme' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <div className="form-stack" style={{ marginTop: 0 }}>
            <h3>Personalização da Loja & Logo</h3>

            <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <strong>Logotipo da Loja (PNG, JPG ou WEBP)</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  {theme.logo_url ? (
                    <img
                      src={theme.logo_url}
                      alt="Logo da loja"
                      style={{ width: '56px', height: '56px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: '#fff' }}
                    />
                  ) : (
                    <span className="muted" style={{ fontSize: '0.88rem' }}>Nenhuma logo definida</span>
                  )}
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    {uploadingAsset === 'logo' ? 'Enviando...' : theme.logo_url ? 'Trocar logo' : 'Enviar logo'}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      style={{ display: 'none' }}
                      disabled={uploadingAsset !== null}
                      onChange={(e) => {
                        void handleUploadThemeAsset('logo', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {theme.logo_url && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={async () => {
                        const nextTheme = { ...theme, logo_url: undefined };
                        setTheme(nextTheme);
                        await publishStoreTheme(store.id, nextTheme);
                        setFeedback('Logo removida da vitrine!');
                      }}
                    >
                      Remover logo
                    </button>
                  )}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
                <strong>Imagem de Banner do Topo (Hero)</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  {theme.hero.banner_url ? (
                    <img
                      src={theme.hero.banner_url}
                      alt="Banner da loja"
                      style={{ width: '96px', height: '56px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
                    />
                  ) : (
                    <span className="muted" style={{ fontSize: '0.88rem' }}>Sem banner no topo</span>
                  )}
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    {uploadingAsset === 'banner' ? 'Enviando...' : theme.hero.banner_url ? 'Trocar banner' : 'Enviar banner'}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      style={{ display: 'none' }}
                      disabled={uploadingAsset !== null}
                      onChange={(e) => {
                        void handleUploadThemeAsset('banner', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {theme.hero.banner_url && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={async () => {
                        const nextTheme = { ...theme, hero: { ...theme.hero, banner_url: undefined } };
                        setTheme(nextTheme);
                        await publishStoreTheme(store.id, nextTheme);
                        setFeedback('Banner removido da vitrine!');
                      }}
                    >
                      Remover banner
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="field">
              <label htmlFor="theme-hero">Título de Boas-Vindas (Hero)</label>
              <input
                id="theme-hero"
                type="text"
                value={theme.hero.title ?? ''}
                placeholder={store.name}
                onChange={(e) => setTheme({ ...theme, hero: { ...theme.hero, title: e.target.value } })}
              />
            </div>

            <div className="field">
              <label htmlFor="theme-subtitle">Subtítulo da Vitrine</label>
              <textarea
                id="theme-subtitle"
                rows={2}
                value={theme.hero.subtitle ?? ''}
                placeholder={store.description || 'Artes digitais prontas e coleções exclusivas.'}
                onChange={(e) => setTheme({ ...theme, hero: { ...theme.hero, subtitle: e.target.value } })}
              />
            </div>

            <div>
              <strong style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem' }}>Paletas Prontas (1 clique)</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: '36px', padding: '0.3rem 0.7rem', fontSize: '0.85rem' }}
                    onClick={() => setTheme({ ...theme, colors: { ...preset.colors } })}
                  >
                    <span
                      style={{
                        width: '12px',
                        height: '12px',
                        borderRadius: '50%',
                        background: preset.colors.primary,
                        border: '1px solid rgba(0,0,0,0.2)',
                      }}
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
              <div className="field">
                <label htmlFor="theme-primary">Primária</label>
                <input
                  id="theme-primary"
                  type="color"
                  value={theme.colors.primary}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, primary: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor="theme-secondary">Secundária</label>
                <input
                  id="theme-secondary"
                  type="color"
                  value={theme.colors.secondary}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, secondary: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor="theme-accent">Destaque</label>
                <input
                  id="theme-accent"
                  type="color"
                  value={theme.colors.accent}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, accent: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor="theme-bg">Fundo</label>
                <input
                  id="theme-bg"
                  type="color"
                  value={theme.colors.background}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, background: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor="theme-surface">Cartões</label>
                <input
                  id="theme-surface"
                  type="color"
                  value={theme.colors.surface}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, surface: e.target.value } })}
                />
              </div>
              <div className="field">
                <label htmlFor="theme-text">Texto</label>
                <input
                  id="theme-text"
                  type="color"
                  value={theme.colors.text}
                  onChange={(e) => setTheme({ ...theme, colors: { ...theme.colors, text: e.target.value } })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
              <div className="field">
                <label htmlFor="theme-font-h">Fonte de Títulos</label>
                <select
                  id="theme-font-h"
                  value={theme.fonts.heading}
                  onChange={(e) =>
                    setTheme({
                      ...theme,
                      fonts: { ...theme.fonts, heading: e.target.value as StoreThemeConfig['fonts']['heading'] },
                    })
                  }
                >
                  <option value="Georgia">Georgia (Clássica)</option>
                  <option value="Playfair Display">Playfair Display</option>
                  <option value="Lora">Lora</option>
                  <option value="Merriweather">Merriweather</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="theme-font-b">Fonte do Texto</label>
                <select
                  id="theme-font-b"
                  value={theme.fonts.body}
                  onChange={(e) =>
                    setTheme({
                      ...theme,
                      fonts: { ...theme.fonts, body: e.target.value as StoreThemeConfig['fonts']['body'] },
                    })
                  }
                >
                  <option value="system-ui">Padrão do Sistema</option>
                  <option value="Inter">Inter</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="DM Sans">DM Sans</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="theme-radius">Cantos dos Cards</label>
                <select
                  id="theme-radius"
                  value={theme.radius.scale}
                  onChange={(e) =>
                    setTheme({
                      ...theme,
                      radius: { scale: e.target.value as StoreThemeConfig['radius']['scale'] },
                    })
                  }
                >
                  <option value="sharp">Reto (Editorial)</option>
                  <option value="soft">Suave (Padrão)</option>
                  <option value="rounded">Arredondado</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="theme-btn">Estilo dos Botões</label>
                <select
                  id="theme-btn"
                  value={theme.button.style}
                  onChange={(e) =>
                    setTheme({
                      ...theme,
                      button: { style: e.target.value as StoreThemeConfig['button']['style'] },
                    })
                  }
                >
                  <option value="solid">Sólido</option>
                  <option value="outline">Contorno (Outline)</option>
                  <option value="pill">Pílula (Arredondado)</option>
                </select>
              </div>
            </div>

            {/* Customização da Marca d'Água das Prévias */}
            <div className="info-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <strong>Marca d&apos;Água das Prévias</strong>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={theme.watermark.enabled}
                    onChange={(e) =>
                      setTheme({ ...theme, watermark: { ...theme.watermark, enabled: e.target.checked } })
                    }
                    style={{ width: 'auto', minHeight: 'auto' }}
                  />
                  Ativar proteção nas prévias
                </label>
              </div>

              {theme.watermark.enabled && (
                <>
                  <div className="field">
                    <label htmlFor="wm-text">Texto da marca d&apos;água</label>
                    <input
                      id="wm-text"
                      type="text"
                      maxLength={48}
                      value={theme.watermark.text}
                      placeholder={`${store.name} • PRÉVIA`}
                      onChange={(e) =>
                        setTheme({ ...theme, watermark: { ...theme.watermark, text: e.target.value } })
                      }
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.6rem' }}>
                    <div className="field">
                      <label htmlFor="wm-layout">Posição / Estilo</label>
                      <select
                        id="wm-layout"
                        value={theme.watermark.layout}
                        onChange={(e) =>
                          setTheme({
                            ...theme,
                            watermark: {
                              ...theme.watermark,
                              layout: e.target.value as StoreThemeConfig['watermark']['layout'],
                            },
                          })
                        }
                      >
                        <option value="grid">Grade diagonal (toda imagem)</option>
                        <option value="center">Centralizada inclinada</option>
                        <option value="bottom">Faixa discreta inferior</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="wm-color">Tom do texto</label>
                      <select
                        id="wm-color"
                        value={theme.watermark.color}
                        onChange={(e) =>
                          setTheme({
                            ...theme,
                            watermark: {
                              ...theme.watermark,
                              color: e.target.value as StoreThemeConfig['watermark']['color'],
                            },
                          })
                        }
                      >
                        <option value="light">Clara (branco translúcido)</option>
                        <option value="dark">Escura (grafite translúcido)</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="wm-opacity">
                      Opacidade ({Math.round(theme.watermark.opacity * 100)}%)
                    </label>
                    <input
                      id="wm-opacity"
                      type="range"
                      min="0.1"
                      max="0.85"
                      step="0.05"
                      value={theme.watermark.opacity}
                      onChange={(e) =>
                        setTheme({
                          ...theme,
                          watermark: { ...theme.watermark, opacity: Number(e.target.value) },
                        })
                      }
                      style={{ minHeight: 'auto', padding: 0 }}
                    />
                  </div>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={() => void handleThemeAction(false)}>
                Salvar rascunho
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleThemeAction(true)}>
                Publicar tema na vitrine
              </button>
            </div>
          </div>

          <div
            className="card"
            style={{
              ...themeToCssVars(theme),
              background: 'var(--color-background)',
              color: 'var(--color-text)',
              fontFamily: 'var(--font-body)',
              borderRadius: 'var(--radius-lg)',
              alignSelf: 'start',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div>
              <p className="brand-eyebrow" style={{ color: 'var(--color-accent)' }}>Prévia ao vivo da vitrine</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem' }}>
                {theme.logo_url && (
                  <img
                    src={theme.logo_url}
                    alt="Prévia da logo"
                    style={{ width: '38px', height: '38px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface)' }}
                  />
                )}
                <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '1.1rem' }}>{store.name}</strong>
              </div>

              <div
                style={{
                  background: 'var(--color-surface)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1rem',
                  border: '1px solid rgba(128,128,128,0.2)',
                }}
              >
                {theme.hero.banner_url && (
                  <img
                    src={theme.hero.banner_url}
                    alt="Prévia do banner"
                    style={{ width: '100%', height: '120px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', marginBottom: '0.75rem' }}
                  />
                )}
                <h3 style={{ fontFamily: 'var(--font-heading)', margin: '0 0 0.35rem' }}>
                  {theme.hero.title || store.name}
                </h3>
                <p style={{ color: 'var(--color-muted)', margin: '0 0 0.85rem', fontSize: '0.9rem' }}>
                  {theme.hero.subtitle || store.description || 'Artes digitais prontas e coleções exclusivas.'}
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary" style={getThemedPrimaryButtonStyle(theme)}>
                    Explorar catálogo
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={theme.button.style === 'pill' ? { borderRadius: '9999px' } : undefined}
                  >
                    Ver kits
                  </button>
                </div>
              </div>
            </div>

            <div style={{ background: 'var(--color-surface)', borderRadius: 'var(--radius-md)', padding: '0.85rem', border: '1px solid rgba(128,128,128,0.2)' }}>
              <strong style={{ fontSize: '0.85rem', display: 'block', marginBottom: '0.5rem' }}>
                Simulação da Marca d&apos;Água nas Artes
              </strong>
              <div
                style={{
                  position: 'relative',
                  height: '130px',
                  borderRadius: 'var(--radius-sm)',
                  overflow: 'hidden',
                  background: 'linear-gradient(135deg, #c6a49a 0%, #6f5b76 55%, #3d314a 100%)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {theme.watermark.enabled && (
                  theme.watermark.layout === 'bottom' ? (
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: '0.35rem 0.5rem',
                        textAlign: 'center',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        fontFamily: 'Georgia, serif',
                        background:
                          theme.watermark.color === 'dark'
                            ? `rgba(255,255,255,${Math.min(0.85, theme.watermark.opacity + 0.2)})`
                            : `rgba(20,16,26,${Math.min(0.8, theme.watermark.opacity + 0.15)})`,
                        color: theme.watermark.color === 'dark' ? '#1c1721' : '#ffffff',
                      }}
                    >
                      {theme.watermark.text || 'ATELIÊ DIGITAL • PRÉVIA'}
                    </div>
                  ) : (
                    <div
                      style={{
                        transform: 'rotate(-20deg)',
                        fontFamily: 'Georgia, serif',
                        fontWeight: 700,
                        fontSize: theme.watermark.layout === 'center' ? '1.05rem' : '0.8rem',
                        letterSpacing: '0.06em',
                        color: theme.watermark.color === 'dark' ? '#18141e' : '#ffffff',
                        opacity: theme.watermark.opacity,
                        textShadow: '0 1px 2px rgba(0,0,0,0.28)',
                        textAlign: 'center',
                        userSelect: 'none',
                      }}
                    >
                      {theme.watermark.text || 'ATELIÊ DIGITAL • PRÉVIA'}
                      {theme.watermark.layout === 'grid' && (
                        <div style={{ marginTop: '0.65rem' }}>
                          {theme.watermark.text || 'ATELIÊ DIGITAL • PRÉVIA'}
                        </div>
                      )}
                    </div>
                  )
                )}
                {!theme.watermark.enabled && (
                  <span style={{ color: '#fff', fontSize: '0.82rem', opacity: 0.85 }}>
                    Prévia limpa (sem marca d&apos;água)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSaveStoreDetails}>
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

          <div className="card" style={{ background: 'var(--color-surface-alt)', alignSelf: 'start', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <h3 style={{ margin: 0 }}>Logotipo, Banner e Cores</h3>
            <p className="muted" style={{ margin: 0 }}>
              Você pode enviar, trocar ou remover a logo da empresa, o banner do topo, fontes e paleta de cores a qualquer momento.
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => setTab('theme')}>
              Editar Logo & Aparência →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
