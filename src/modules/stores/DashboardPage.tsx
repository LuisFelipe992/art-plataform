import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, PlusCircle, Store } from 'lucide-react';
import { useAuth } from '@/modules/auth/AuthContext';
import {
  createStoreWithOwner,
  listOwnedStores,
  type StoreRecord,
} from './storeService';
import { StoreAdminPanel } from '@/modules/admin/StoreAdminPanel';

const ACTIVE_STORE_KEY = 'atelie_active_store_id';

export function DashboardPage() {
  const { user, profile, signOut } = useAuth();
  const [stores, setStores] = useState<StoreRecord[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_STORE_KEY)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);

  async function refreshStores() {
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
  }

  async function handleCreateStore(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setCreateMsg(null);
    setCreating(true);
    try {
      const created = await createStoreWithOwner({ name, slug, description });
      setName('');
      setSlug('');
      setDescription('');
      setCreateMsg(`Loja "${created.name}" criada e selecionada como ativa.`);
      setActiveStoreId(created.id);
      localStorage.setItem(ACTIVE_STORE_KEY, created.id);
      await refreshStores();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a loja.');
    } finally {
      setCreating(false);
    }
  }

  const activeStore = stores.find((s) => s.id === activeStoreId) ?? null;

  return (
    <div className="dashboard-layout">
      <header className="topbar">
        <div className="topbar-inner">
          <div>
            <p className="brand-eyebrow" style={{ marginBottom: 0 }}>
              Ateliê Digital • Fundação Multi-Tenant
            </p>
            <strong>Olá, {profile?.display_name ?? user?.email}</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {activeStore ? (
              <span className="badge" aria-label="Loja ativa">
                <Store size={14} />
                Ativa: {activeStore.name} ({activeStore.slug})
              </span>
            ) : (
              <span className="muted">Nenhuma loja selecionada</span>
            )}
            <button className="btn btn-secondary" type="button" onClick={() => void signOut()}>
              <LogOut size={16} />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="card" aria-labelledby="stores-heading">
          <h2 id="stores-heading">Suas lojas</h2>
          <p className="muted">
            Cada loja é um tenant isolado por RLS. Apenas proprietários têm acesso administrativo no MVP.
          </p>

          {error && (
            <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
              {error}
            </div>
          )}

          {loading ? (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Carregando lojas...
            </p>
          ) : stores.length === 0 ? (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Você ainda não possui nenhuma loja. Crie sua primeira loja ao lado.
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
                      aria-pressed={isActive}
                    >
                      {isActive ? 'Loja ativa' : 'Selecionar'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="create-store-heading">
          <h2 id="create-store-heading">Criar nova loja</h2>
          <p className="muted">Cria o tenant e associa você automaticamente como proprietário.</p>

          {createMsg && (
            <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
              {createMsg}
            </div>
          )}

          <form className="form-stack" onSubmit={handleCreateStore}>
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
                  if (!slug) {
                    setSlug(
                      val
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                    );
                  }
                }}
                placeholder="Ex.: Estúdio Aurora"
              />
            </div>

            <div className="field">
              <label htmlFor="store-slug">Slug único</label>
              <input
                id="store-slug"
                type="text"
                required
                pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                placeholder="estudio-aurora"
              />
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
              {creating ? 'Criando...' : 'Criar loja'}
            </button>
          </form>
        </section>

        {activeStore && <StoreAdminPanel store={activeStore} />}
      </main>
    </div>
  );
}
