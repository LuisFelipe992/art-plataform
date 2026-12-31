import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, CreditCard, Link2, LogOut, Palette, PlusCircle, Store } from 'lucide-react';
import { useAuth } from '@/modules/auth/AuthContext';
import {
  createStoreWithOwner,
  listOwnedStores,
  type StoreRecord,
} from './storeService';
import { StoreAdminPanel } from '@/modules/admin/StoreAdminPanel';
import { publishStoreTheme, uploadStoreAsset } from '@/modules/admin/catalogAdminService';
import { storeThemeConfigSchema } from '@/modules/storefront/themeSchema';
import { supabase } from '@/lib/supabase';

const ACTIVE_STORE_KEY = 'atelie_active_store_id';

export function DashboardPage() {
  const { user, profile, signOut } = useAuth();
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_STORE_KEY)
  );
  const [view, setView] = useState<'manage_store' | 'stores_hub'>('manage_store');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Wizard de criação de loja (3 etapas)
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizardStore, setWizardStore] = useState<StoreRecord | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [wizardMsg, setWizardMsg] = useState<string | null>(null);

  // Etapa 2: Logo e Tema inicial
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [bannerUrl, setBannerUrl] = useState<string | undefined>(undefined);
  const [primaryColor, setPrimaryColor] = useState('#2d2438');
  const [heroTitle, setHeroTitle] = useState('');
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'banner' | null>(null);

  // Etapa 3: Recebimento inicial
  const [holderName, setHolderName] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [savingPix, setSavingPix] = useState(false);
  const [connectingMp, setConnectingMp] = useState(false);

  async function refreshStores(keepInHub = false) {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listOwnedStores(user.id);
      setStores(list);
      if (list.length > 0) {
        const stillValid = list.some((s) => s.id === activeStoreId);
        const nextActive = stillValid ? activeStoreId! : list[0].id;
        setActiveStoreId(nextActive);
        localStorage.setItem(ACTIVE_STORE_KEY, nextActive);
      } else {
        setActiveStoreId(null);
        localStorage.removeItem(ACTIVE_STORE_KEY);
        if (!keepInHub) setView('stores_hub');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar lojas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshStores();
  }, [user?.id]);

  function handleSelectStore(id: string) {
    setActiveStoreId(id);
    localStorage.setItem(ACTIVE_STORE_KEY, id);
    resetWizard();
    setView('manage_store');
  }

  function resetWizard() {
    setWizardStep(1);
    setWizardStore(null);
    setName('');
    setSlug('');
    setDescription('');
    setLogoUrl(undefined);
    setBannerUrl(undefined);
    setPrimaryColor('#2d2438');
    setHeroTitle('');
    setHolderName('');
    setPixKey('');
    setWizardMsg(null);
  }

  async function handleStep1CreateStore(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setWizardMsg(null);
    setCreating(true);
    try {
      const created = await createStoreWithOwner({ name, slug, description });
      setWizardStore(created);
      setHeroTitle(created.name);
      setActiveStoreId(created.id);
      localStorage.setItem(ACTIVE_STORE_KEY, created.id);
      setWizardMsg(`Loja "${created.name}" criada! Agora personalize a logo e aparência inicial.`);
      setWizardStep(2);
      await refreshStores(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a loja.');
    } finally {
      setCreating(false);
    }
  }

  async function handleWizardAssetUpload(kind: 'logo' | 'banner', file: File | undefined) {
    if (!file || !wizardStore) return;
    setError(null);
    setUploadingAsset(kind);
    try {
      const url = await uploadStoreAsset(wizardStore.id, kind, file);
      if (kind === 'logo') setLogoUrl(url);
      else setBannerUrl(url);
      setWizardMsg(kind === 'logo' ? 'Logotipo enviado!' : 'Banner enviado!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar imagem.');
    } finally {
      setUploadingAsset(null);
    }
  }

  async function handleStep2SaveVisual(e: FormEvent) {
    e.preventDefault();
    if (!wizardStore) return;
    setError(null);
    setCreating(true);
    try {
      const theme = storeThemeConfigSchema.parse({
        colors: { primary: primaryColor },
        hero: {
          title: heroTitle.trim() || wizardStore.name,
          subtitle: wizardStore.description || undefined,
          banner_url: bannerUrl,
        },
        logo_url: logoUrl,
      });
      await publishStoreTheme(wizardStore.id, theme);
      setWizardMsg('Visual e logotipo publicados na vitrine! Configure agora como deseja receber.');
      setWizardStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar aparência.');
    } finally {
      setCreating(false);
    }
  }

  async function handleWizardConnectMp() {
    if (!wizardStore) return;
    setError(null);
    setConnectingMp(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('mp-oauth-start', {
        body: {
          storeId: wizardStore.id,
          returnUrl: `${window.location.origin}/dashboard`,
        },
      });
      if (fnErr || !data?.authUrl) {
        throw new Error(fnErr?.message ?? data?.error ?? 'Erro ao conectar Mercado Pago.');
      }
      window.location.href = data.authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar Mercado Pago.');
      setConnectingMp(false);
    }
  }

  async function handleWizardSavePix(e: FormEvent) {
    e.preventDefault();
    if (!wizardStore) return;
    setError(null);
    setSavingPix(true);
    try {
      if (!pixKey.trim()) throw new Error('Informe sua chave Pix.');
      const { error: upErr } = await supabase.from('payment_connections').upsert(
        {
          store_id: wizardStore.id,
          provider: 'pix_manual',
          status: 'active',
          external_account_reference: pixKey.trim(),
          details: { pix_key: pixKey.trim(), holder_name: holderName.trim() },
        },
        { onConflict: 'store_id,provider' }
      );
      if (upErr) throw new Error(upErr.message);
      finishWizard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar Pix.');
    } finally {
      setSavingPix(false);
    }
  }

  function finishWizard() {
    if (wizardStore) {
      setActiveStoreId(wizardStore.id);
      localStorage.setItem(ACTIVE_STORE_KEY, wizardStore.id);
    }
    resetWizard();
    setView('manage_store');
  }

  const activeStore = stores.find((s) => s.id === activeStoreId) ?? null;

  return (
    <div className="dashboard-layout">
      <header className="topbar">
        <div className="topbar-inner">
          <div>
            <p className="brand-eyebrow" style={{ marginBottom: 0 }}>
              Ateliê Digital • Painel do Lojista
            </p>
            <strong>Olá, {profile?.display_name ?? user?.email}</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {activeStore && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  if (view === 'stores_hub') {
                    resetWizard();
                    setView('manage_store');
                  } else {
                    resetWizard();
                    setView('stores_hub');
                  }
                }}
              >
                {view === 'stores_hub' ? (
                  <>
                    <ArrowLeft size={16} />
                    Voltar para {activeStore.name}
                  </>
                ) : (
                  <>
                    <Store size={16} />
                    Trocar / Criar Loja ({stores.length})
                  </>
                )}
              </button>
            )}
            <button className="btn btn-secondary" type="button" onClick={() => void signOut()}>
              <LogOut size={16} />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '1120px', width: '100%', margin: '1.75rem auto', padding: '0 1rem' }}>
        {loading ? (
          <p className="muted">Carregando seu painel...</p>
        ) : view === 'stores_hub' || !activeStore ? (
          <div className="dashboard-main" style={{ margin: 0, padding: 0 }}>
            <section className="card" aria-labelledby="stores-heading">
              <h2 id="stores-heading">Suas lojas</h2>
              <p className="muted">
                Cada loja é um tenant isolado. Selecione uma loja para gerenciar produtos, pedidos e pagamentos.
              </p>

              {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}

              {stores.length === 0 ? (
                <p className="muted" style={{ marginTop: '1rem' }}>
                  Você ainda não possui nenhuma loja. Siga o passo a passo ao lado para criar sua primeira vitrine.
                </p>
              ) : (
                <ul className="store-list">
                  {stores.map((store) => {
                    const isActive = store.id === activeStoreId;
                    return (
                      <li key={store.id} className={`store-item ${isActive ? 'active' : ''}`}>
                        <div>
                          <strong>{store.name}</strong>
                          <div className="muted">
                            /{store.slug} • {store.status} • {store.default_currency}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => handleSelectStore(store.id)}
                        >
                          {isActive ? 'Gerenciar (ativa)' : 'Selecionar'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="card" aria-labelledby="create-store-heading">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 id="create-store-heading" style={{ margin: 0 }}>Criar nova loja</h2>
                <span className="badge">Etapa {wizardStep} de 3</span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '0.4rem',
                  marginTop: '0.85rem',
                }}
              >
                {[
                  { step: 1, label: '1. Identidade' },
                  { step: 2, label: '2. Logo & Visual' },
                  { step: 3, label: '3. Recebimento' },
                ].map((item) => {
                  const done = wizardStep > item.step;
                  const current = wizardStep === item.step;
                  return (
                    <div
                      key={item.step}
                      style={{
                        padding: '0.45rem 0.6rem',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        textAlign: 'center',
                        border: '1px solid var(--color-border)',
                        background: current
                          ? 'var(--color-primary)'
                          : done
                          ? 'rgba(26, 127, 75, 0.12)'
                          : 'var(--color-surface-alt)',
                        color: current ? '#ffffff' : done ? '#14633a' : 'var(--color-muted)',
                      }}
                    >
                      {item.label}
                    </div>
                  );
                })}
              </div>

              {wizardMsg && (
                <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
                  {wizardMsg}
                </div>
              )}

              {wizardStep === 1 && (
                <form className="form-stack" onSubmit={handleStep1CreateStore}>
                  <p className="muted" style={{ margin: 0 }}>
                    Defina o nome e o endereço da sua vitrine pública.
                  </p>
                  <div className="field">
                    <label htmlFor="store-name">Nome da loja</label>
                    <input
                      id="store-name"
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setName(val);
                        setSlug(
                          val
                            .toLowerCase()
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/[^a-z0-9]+/g, '-')
                            .replace(/^-|-$/g, '')
                        );
                      }}
                      placeholder="Ex.: Estúdio Aurora"
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="store-slug">Slug único (link da loja)</label>
                    <input
                      id="store-slug"
                      type="text"
                      required
                      pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value.toLowerCase())}
                      placeholder="estudio-aurora"
                    />
                    {slug && (
                      <span className="muted" style={{ fontSize: '0.82rem' }}>
                        Endereço: <code>/loja/{slug}</code>
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="store-desc">Descrição (opcional)</label>
                    <textarea
                      id="store-desc"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ilustrações autorais e encomendas digitais"
                    />
                  </div>

                  <button className="btn btn-primary" type="submit" disabled={creating}>
                    <PlusCircle size={16} />
                    {creating ? 'Criando loja...' : 'Criar loja e personalizar visual'}
                    <ArrowRight size={16} />
                  </button>
                </form>
              )}

              {wizardStep === 2 && wizardStore && (
                <form className="form-stack" onSubmit={handleStep2SaveVisual}>
                  <p className="muted" style={{ margin: 0 }}>
                    Envie o logotipo de <strong>{wizardStore.name}</strong> e escolha a cor principal. Você pode ajustar detalhes depois na aba Aparência.
                  </p>

                  <div className="field">
                    <label htmlFor="wiz-logo">Logotipo da loja (PNG, JPG ou WEBP)</label>
                    <input
                      id="wiz-logo"
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      disabled={uploadingAsset !== null}
                      onChange={(e) => void handleWizardAssetUpload('logo', e.target.files?.[0])}
                    />
                    {logoUrl && (
                      <img
                        src={logoUrl}
                        alt="Logo enviada"
                        style={{ marginTop: '0.4rem', width: '64px', height: '64px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: '#fff' }}
                      />
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="wiz-banner">Imagem de banner inicial (opcional)</label>
                    <input
                      id="wiz-banner"
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      disabled={uploadingAsset !== null}
                      onChange={(e) => void handleWizardAssetUpload('banner', e.target.files?.[0])}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.75rem', alignItems: 'end' }}>
                    <div className="field">
                      <label htmlFor="wiz-hero-title">Título de boas-vindas</label>
                      <input
                        id="wiz-hero-title"
                        type="text"
                        value={heroTitle}
                        onChange={(e) => setHeroTitle(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="wiz-color">Cor principal</label>
                      <input
                        id="wiz-color"
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        style={{ width: '64px', padding: '0.2rem' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" type="submit" disabled={creating || uploadingAsset !== null}>
                      <Palette size={16} />
                      {creating ? 'Publicando visual...' : 'Salvar visual e continuar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setWizardMsg(null);
                        setWizardStep(3);
                      }}
                    >
                      Pular por enquanto →
                    </button>
                  </div>
                </form>
              )}

              {wizardStep === 3 && wizardStore && (
                <div className="form-stack">
                  <p className="muted" style={{ margin: 0 }}>
                    Escolha como seus clientes vão pagar em <strong>{wizardStore.name}</strong>:
                  </p>

                  <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1rem' }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <CreditCard size={16} />
                      Opção rápida 1: Pix Automático (Mercado Pago)
                    </strong>
                    <p className="muted" style={{ margin: '0.3rem 0 0.65rem', fontSize: '0.88rem' }}>
                      Gera QR Code dinâmico e libera o download na hora que o pagamento cair.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={connectingMp}
                      onClick={() => void handleWizardConnectMp()}
                    >
                      <Link2 size={16} />
                      {connectingMp ? 'Redirecionando...' : 'Conectar com Mercado Pago'}
                    </button>
                  </div>

                  <form
                    className="card"
                    style={{ background: 'var(--color-surface-alt)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}
                    onSubmit={handleWizardSavePix}
                  >
                    <strong>Opção rápida 2: Chave Pix Manual</strong>
                    <div className="field">
                      <label htmlFor="wiz-holder">Nome do titular / favorecido</label>
                      <input
                        id="wiz-holder"
                        required
                        value={holderName}
                        onChange={(e) => setHolderName(e.target.value)}
                        placeholder="Ex.: Maria Silva"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="wiz-pix">Chave Pix (CPF/CNPJ, E-mail, Celular ou Aleatória)</label>
                      <input
                        id="wiz-pix"
                        required
                        value={pixKey}
                        onChange={(e) => setPixKey(e.target.value)}
                        placeholder="Ex.: studio@exemplo.com"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <button type="submit" className="btn btn-primary" disabled={savingPix}>
                        <CheckCircle2 size={16} />
                        {savingPix ? 'Salvando...' : 'Salvar Pix e abrir painel'}
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={finishWizard}>
                        Configurar depois →
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </section>
          </div>
        ) : (
          <StoreAdminPanel store={activeStore} onStoreUpdated={() => refreshStores()} />
        )}
      </main>
    </div>
  );
}
