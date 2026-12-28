import { useState, type FormEvent } from 'react';
import { Layers, Pencil, PlusCircle, Trash2, Upload } from 'lucide-react';
import {
  createAdminBundle,
  createAdminProduct,
  deleteAdminProduct,
  updateAdminProduct,
  updateProductStatus,
  uploadProductOriginalFile,
  type AdminCategory,
  type AdminProduct,
} from './catalogAdminService';

interface Props {
  storeId: string;
  products: AdminProduct[];
  categories: AdminCategory[];
  onRefresh: () => Promise<void>;
}

export function ProductsAdminTab({ storeId, products, categories, onRefresh }: Props) {
  const [subView, setSubView] = useState<'list' | 'new_art' | 'new_pack' | 'edit'>('list');
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Form states (Arte & Edição)
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [price, setPrice] = useState('49.90');
  const [comparePrice, setComparePrice] = useState('');
  const [desc, setDesc] = useState('');
  const [categoryId, setCategoryId] = useState('');

  // Form states (Pack Promocional)
  const [selectedArtIds, setSelectedArtIds] = useState<string[]>([]);

  const digitalArts = products.filter((p) => p.type === 'digital_art' && p.status !== 'archived');
  const activeProducts = products.filter((p) => p.status !== 'archived');

  function autoSlug(val: string) {
    return val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function startNewArt() {
    setTitle('');
    setSlug('');
    setPrice('49.90');
    setComparePrice('');
    setDesc('');
    setCategoryId('');
    setError(null);
    setFeedback(null);
    setSubView('new_art');
  }

  function startNewPack() {
    setTitle('');
    setSlug('');
    setPrice('79.90');
    setComparePrice('');
    setDesc('');
    setSelectedArtIds([]);
    setError(null);
    setFeedback(null);
    setSubView('new_pack');
  }

  function startEdit(p: AdminProduct) {
    setEditing(p);
    setTitle(p.title);
    setSlug(p.slug);
    setPrice(String(p.price));
    setComparePrice(p.compare_at_price !== null ? String(p.compare_at_price) : '');
    setDesc(p.description);
    setCategoryId(p.category_id ?? '');
    setError(null);
    setFeedback(null);
    setSubView('edit');
  }

  async function handleCreateArt(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createAdminProduct({
        store_id: storeId,
        category_id: categoryId || null,
        type: 'digital_art',
        title,
        slug,
        description: desc,
        price: Number(price),
        compare_at_price: comparePrice ? Number(comparePrice) : null,
      });
      setFeedback('Arte criada! Envie o arquivo original para gerar a prévia e publique.');
      setSubView('list');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar arte.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePack(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createAdminBundle({
        store_id: storeId,
        title,
        slug,
        description: desc,
        price: Number(price),
        compare_at_price: comparePrice ? Number(comparePrice) : null,
        includedProductIds: selectedArtIds,
      });
      setFeedback('Pack promocional criado em rascunho! Clique em Publicar para exibir na vitrine.');
      setSubView('list');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar pack.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await updateAdminProduct(storeId, editing.id, {
        title,
        description: desc,
        price: Number(price),
        compare_at_price: comparePrice ? Number(comparePrice) : null,
        category_id: categoryId || null,
      });
      setFeedback(`"${title}" atualizado com sucesso.`);
      setSubView('list');
      setEditing(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar produto.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadFile(productId: string, file: File | undefined) {
    if (!file) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await uploadProductOriginalFile(storeId, productId, file);
      setFeedback(`Original enviado (v${res.version}) e prévia gerada na vitrine!`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no upload seguro.');
    }
  }

  async function handleToggleStatus(product: AdminProduct, nextStatus: 'published' | 'draft' | 'archived') {
    setError(null);
    setFeedback(null);
    try {
      await updateProductStatus(storeId, product.id, nextStatus);
      setFeedback(`Status de "${product.title}" alterado para ${nextStatus}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  }

  async function handleDelete(product: AdminProduct) {
    setError(null);
    setFeedback(null);
    try {
      const result = await deleteAdminProduct(storeId, product.id);
      setFeedback(
        result === 'deleted'
          ? `"${product.title}" removido.`
          : `"${product.title}" possui pedidos vinculados e foi arquivado (slug liberado).`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover.');
    }
  }

  function togglePackArt(artId: string) {
    const next = selectedArtIds.includes(artId)
      ? selectedArtIds.filter((id) => id !== artId)
      : [...selectedArtIds, artId];
    setSelectedArtIds(next);

    const sum = digitalArts
      .filter((a) => next.includes(a.id))
      .reduce((acc, a) => acc + Number(a.price), 0);
    if (sum > 0) setComparePrice(sum.toFixed(2));
  }

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${subView === 'list' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setSubView('list')}
          >
            Catálogo ({activeProducts.length})
          </button>
          <button
            type="button"
            className={`btn ${subView === 'new_art' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={startNewArt}
          >
            <PlusCircle size={16} />
            Nova Arte
          </button>
          <button
            type="button"
            className={`btn ${subView === 'new_pack' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={startNewPack}
          >
            <Layers size={16} />
            Criar Pack Promocional
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>{error}</div>}
      {feedback && <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>{feedback}</div>}

      {subView === 'list' && (
        <div style={{ marginTop: '1.25rem' }}>
          {activeProducts.length === 0 ? (
            <p className="muted">Nenhuma arte ou pack cadastrado ainda. Clique em "Nova Arte" acima para começar.</p>
          ) : (
            <ul className="store-list">
              {activeProducts.map((p) => (
                <li key={p.id} className="store-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <strong>{p.title}</strong>{' '}
                      <span className="muted">({p.type === 'bundle' ? 'Pack Promocional' : 'Arte Digital'})</span>
                    </div>
                    <span className="badge">{p.status}</span>
                  </div>
                  <div className="muted">
                    /{p.slug} •{' '}
                    {p.compare_at_price !== null && (
                      <span style={{ textDecoration: 'line-through', marginRight: '0.4rem' }}>
                        R$ {p.compare_at_price.toFixed(2)}
                      </span>
                    )}
                    <strong>R$ {p.price.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => startEdit(p)}>
                      <Pencil size={15} />
                      Editar
                    </button>
                    {p.type === 'digital_art' && (
                      <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                        <Upload size={15} />
                        Upload original + prévia
                        <input
                          type="file"
                          style={{ display: 'none' }}
                          onChange={(e) => void handleUploadFile(p.id, e.target.files?.[0])}
                        />
                      </label>
                    )}
                    {p.status !== 'published' ? (
                      <button type="button" className="btn btn-primary" onClick={() => void handleToggleStatus(p, 'published')}>
                        Publicar
                      </button>
                    ) : (
                      <button type="button" className="btn btn-secondary" onClick={() => void handleToggleStatus(p, 'draft')}>
                        Despublicar
                      </button>
                    )}
                    <button type="button" className="btn btn-secondary" onClick={() => void handleDelete(p)}>
                      <Trash2 size={15} />
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(subView === 'new_art' || subView === 'edit') && (
        <form
          className="form-stack"
          style={{ maxWidth: '560px' }}
          onSubmit={subView === 'edit' ? handleSaveEdit : handleCreateArt}
        >
          <h3>{subView === 'edit' ? `Editar: ${editing?.title}` : 'Cadastrar Nova Arte Digital'}</h3>
          <div className="field">
            <label htmlFor="art-title">Título</label>
            <input
              id="art-title"
              required
              minLength={2}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (subView === 'new_art') setSlug(autoSlug(e.target.value));
              }}
            />
          </div>
          {subView === 'new_art' && (
            <div className="field">
              <label htmlFor="art-slug">Slug único</label>
              <input
                id="art-slug"
                required
                pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
              />
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="field">
              <label htmlFor="art-price">Preço de venda (R$)</label>
              <input
                id="art-price"
                type="number"
                step="0.01"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="art-compare">Preço "De:" (opcional, promoção)</label>
              <input
                id="art-compare"
                type="number"
                step="0.01"
                min="0"
                value={comparePrice}
                onChange={(e) => setComparePrice(e.target.value)}
                placeholder="Ex.: 89.90"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="art-cat">Categoria</label>
            <select id="art-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="art-desc">Descrição</label>
            <textarea id="art-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Salvando...' : subView === 'edit' ? 'Salvar alterações' : 'Criar arte'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setSubView('list')}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {subView === 'new_pack' && (
        <form className="form-stack" style={{ maxWidth: '600px' }} onSubmit={handleCreatePack}>
          <h3>Criar Pack Promocional (Kit de Artes)</h3>
          <p className="muted" style={{ margin: 0 }}>
            Agrupe 2 ou mais artes digitais com preço promocional especial. Ao comprar o pack, o cliente recebe acesso às artes incluídas.
          </p>

          <div className="field">
            <label>Selecione as artes incluídas no Pack ({selectedArtIds.length} selecionadas)</label>
            {digitalArts.length < 2 ? (
              <p className="muted">Cadastre pelo menos 2 artes digitais antes de criar um pack.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '220px', overflowY: 'auto', padding: '0.5rem', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)' }}>
                {digitalArts.map((art) => (
                  <label key={art.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={selectedArtIds.includes(art.id)}
                      onChange={() => togglePackArt(art.id)}
                      style={{ width: 'auto', minHeight: 'auto' }}
                    />
                    <span>{art.title} — R$ {art.price.toFixed(2)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="pack-title">Nome do Pack</label>
            <input
              id="pack-title"
              required
              minLength={2}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSlug(autoSlug(e.target.value));
              }}
              placeholder="Ex.: Pack 3 Ilustrações Botânicas"
            />
          </div>
          <div className="field">
            <label htmlFor="pack-slug">Slug único</label>
            <input
              id="pack-slug"
              required
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="field">
              <label htmlFor="pack-price">Preço promocional do Pack (R$)</label>
              <input
                id="pack-price"
                type="number"
                step="0.01"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pack-compare">Valor somado original "De:" (R$)</label>
              <input
                id="pack-compare"
                type="number"
                step="0.01"
                min="0"
                value={comparePrice}
                onChange={(e) => setComparePrice(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="pack-desc">Descrição da promoção</label>
            <textarea id="pack-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={busy || digitalArts.length < 2}>
              {busy ? 'Criando pack...' : 'Criar Pack Promocional'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setSubView('list')}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
