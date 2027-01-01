import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, FileCode2, ImageIcon, Layers, Pencil, PlusCircle, RefreshCw, Trash2, Upload } from 'lucide-react';
import {
  createAdminBundle,
  createAdminProduct,
  deleteAdminProduct,
  removeProductFileByRole,
  updateAdminProduct,
  updateBundleIncludedProducts,
  updateProductStatus,
  uploadCustomPreviewImage,
  uploadProductOriginalFile,
  type AdminCategory,
  type AdminProduct,
} from './catalogAdminService';
import { getPublicPreviewUrl } from '@/modules/storefront/storefrontService';
import type { StoreWatermarkConfig } from '@/modules/storefront/themeSchema';

interface Props {
  storeId: string;
  products: AdminProduct[];
  categories: AdminCategory[];
  watermark?: StoreWatermarkConfig;
  onOpenWatermarkSettings?: () => void;
  onRefresh: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ProductsAdminTab({ storeId, products, categories, watermark, onOpenWatermarkSettings, onRefresh }: Props) {
  const [subView, setSubView] = useState<'list' | 'new_art' | 'new_pack' | 'edit'>('list');
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Campos comuns
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [price, setPrice] = useState('49.90');
  const [priceUsd, setPriceUsd] = useState('');
  const [comparePrice, setComparePrice] = useState('');
  const [desc, setDesc] = useState('');
  const [categoryId, setCategoryId] = useState('');

  // Arquivos no fluxo unificado de criação/edição
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [includePsd, setIncludePsd] = useState(false);
  const [psdFile, setPsdFile] = useState<File | null>(null);
  const [publishNow, setPublishNow] = useState(true);

  // Pack Promocional
  const [selectedArtIds, setSelectedArtIds] = useState<string[]>([]);

  const digitalArts = products.filter((p) => p.type === 'digital_art' && p.status !== 'archived');
  const activeProducts = products.filter((p) => p.status !== 'archived');

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [localPreviewUrl, coverPreviewUrl]);

  // Mantém item em edição sincronizado após refresh
  useEffect(() => {
    if (editing) {
      const updated = products.find((p) => p.id === editing.id);
      if (updated) setEditing(updated);
    }
  }, [products, editing]);

  function autoSlug(val: string) {
    return val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function resetFilePickers() {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setMainFile(null);
    setLocalPreviewUrl(null);
    setCoverFile(null);
    setCoverPreviewUrl(null);
    setIncludePsd(false);
    setPsdFile(null);
  }

  function onSelectMainFile(file: File | null) {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setMainFile(file);
    if (file && file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.psd')) {
      setLocalPreviewUrl(URL.createObjectURL(file));
    } else {
      setLocalPreviewUrl(null);
    }
  }

  function onSelectCoverFile(file: File | null) {
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    if (file && file.type.startsWith('image/')) {
      setCoverPreviewUrl(URL.createObjectURL(file));
    } else {
      setCoverPreviewUrl(null);
    }
  }

  function startNewArt() {
    setTitle('');
    setSlug('');
    setPrice('49.90');
    setPriceUsd('');
    setComparePrice('');
    setDesc('');
    setCategoryId('');
    setPublishNow(true);
    resetFilePickers();
    setError(null);
    setFeedback(null);
    setSubView('new_art');
  }

  function startNewPack() {
    setTitle('');
    setSlug('');
    setPrice('79.90');
    setPriceUsd('');
    setComparePrice('');
    setDesc('');
    setSelectedArtIds([]);
    setPublishNow(true);
    resetFilePickers();
    setError(null);
    setFeedback(null);
    setSubView('new_pack');
  }

  function startEdit(p: AdminProduct) {
    setEditing(p);
    setTitle(p.title);
    setSlug(p.slug);
    setPrice(String(p.price));
    setPriceUsd(p.price_usd !== null && p.price_usd !== undefined ? String(p.price_usd) : '');
    setComparePrice(p.compare_at_price !== null ? String(p.compare_at_price) : '');
    setDesc(p.description);
    setCategoryId(p.category_id ?? '');
    setSelectedArtIds(p.bundle_product_ids ?? []);
    resetFilePickers();
    setError(null);
    setFeedback(null);
    setSubView('edit');
  }

  const mainFileNeedsSeparateCover =
    !!mainFile &&
    (mainFile.name.toLowerCase().endsWith('.pdf') ||
      mainFile.name.toLowerCase().endsWith('.zip') ||
      mainFile.name.toLowerCase().endsWith('.psd'));

  async function handleCreateArt(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (!mainFile) {
      setError('Selecione o arquivo principal da arte (PNG, JPG, WEBP, GIF, BMP, PDF ou ZIP) antes de salvar.');
      return;
    }
    if (includePsd && !psdFile) {
      setError('Você marcou para disponibilizar .PSD — selecione o arquivo .psd ou desmarque a opção.');
      return;
    }

    setBusy(true);
    let createdProduct: AdminProduct | null = null;
    try {
      createdProduct = await createAdminProduct({
        store_id: storeId,
        category_id: categoryId || null,
        type: 'digital_art',
        title,
        slug,
        description: desc,
        price: Number(price),
        price_usd: priceUsd ? Number(priceUsd) : null,
        compare_at_price: comparePrice ? Number(comparePrice) : null,
      });

      const mainRes = await uploadProductOriginalFile(storeId, createdProduct.id, mainFile, {
        fileRole: 'main',
        generatePreview: !coverFile,
        watermark,
      });

      if (coverFile) {
        await uploadCustomPreviewImage(storeId, createdProduct.id, coverFile, watermark);
      }

      if (includePsd && psdFile) {
        await uploadProductOriginalFile(storeId, createdProduct.id, psdFile, {
          fileRole: 'psd',
          generatePreview: false,
        });
      }

      if (publishNow) {
        await updateProductStatus(storeId, createdProduct.id, 'published');
      }

      setFeedback(
        `Arte "${title}" criada${publishNow ? ' e publicada' : ' em rascunho'} com ${
          includePsd && psdFile ? 'arquivo principal + .PSD' : 'arquivo principal'
        } (v${mainRes.version}) e prévia gerada!`
      );
      resetFilePickers();
      setSubView('list');
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao criar arte.';
      if (createdProduct) {
        // Evita perder a arte recém-criada se um upload falhou: abre em edição para reenviar
        await onRefresh();
        setEditing(createdProduct);
        setSubView('edit');
        setError(`Produto criado, mas houve erro no envio de arquivo: ${msg}`);
      } else {
        setError(msg);
      }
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
      const bundle = await createAdminBundle({
        store_id: storeId,
        title,
        slug,
        description: desc,
        price: Number(price),
        price_usd: priceUsd ? Number(priceUsd) : null,
        compare_at_price: comparePrice ? Number(comparePrice) : null,
        includedProductIds: selectedArtIds,
      });

      if (coverFile) {
        await uploadCustomPreviewImage(storeId, bundle.id, coverFile, watermark);
      }
      if (publishNow) {
        await updateProductStatus(storeId, bundle.id, 'published');
      }

      setFeedback(
        `Pack promocional "${title}" criado${publishNow ? ' e publicado na vitrine' : ' em rascunho'}!`
      );
      resetFilePickers();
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
        price_usd: priceUsd ? Number(priceUsd) : null,
        compare_at_price: comparePrice ? Number(comparePrice) : null,
        category_id: categoryId || null,
      });
      if (editing.type === 'bundle') {
        await updateBundleIncludedProducts(storeId, editing.id, selectedArtIds);
      }
      setFeedback(`"${title}" atualizado com sucesso.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar produto.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReplaceFile(productId: string, file: File | undefined, role: 'main' | 'psd') {
    if (!file) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const res = await uploadProductOriginalFile(storeId, productId, file, {
        fileRole: role,
        generatePreview: role === 'main',
        watermark,
      });
      setFeedback(
        role === 'psd'
          ? `Arquivo editável .PSD atualizado (${file.name} • v${res.version})!`
          : `Arquivo principal substituído (${file.name} • v${res.version})${
              res.previewGenerated ? ' e prévia da vitrine atualizada!' : '!'
            }`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no envio do arquivo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReplacePreview(productId: string, file: File | undefined) {
    if (!file) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await uploadCustomPreviewImage(storeId, productId, file, watermark);
      setFeedback('Imagem de prévia substituída com sucesso (sem duplicar arquivos antigos)!');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao substituir prévia.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePsd(productId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await removeProductFileByRole(storeId, productId, 'psd');
      setFeedback('Arquivo editável .PSD removido deste produto.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover .PSD.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStatus(product: AdminProduct, nextStatus: 'published' | 'draft' | 'archived') {
    setError(null);
    setFeedback(null);
    try {
      await updateProductStatus(storeId, product.id, nextStatus);
      setFeedback(`Status de "${product.title}" alterado para ${nextStatus === 'published' ? 'publicado' : 'rascunho'}.`);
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
          ? `"${product.title}" removido completamente.`
          : `"${product.title}" possui pedidos históricos vinculados e foi arquivado (slug liberado).`
      );
      if (editing?.id === product.id) {
        setEditing(null);
        setSubView('list');
      }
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

  function renderPackArtSelector() {
    if (digitalArts.length < 2) {
      return (
        <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '0.85rem' }}>
          <p className="muted" style={{ margin: '0 0 0.5rem' }}>
            Você precisa ter pelo menos <strong>2 artes digitais</strong> cadastradas nesta loja para selecionar e montar um Pack (atualmente: {digitalArts.length}).
          </p>
          <button type="button" className="btn btn-secondary" onClick={startNewArt}>
            <PlusCircle size={15} />
            Cadastrar uma arte agora
          </button>
        </div>
      );
    }

    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.55rem',
          maxHeight: '280px',
          overflowY: 'auto',
          padding: '0.6rem',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--color-surface-alt)',
        }}
      >
        {digitalArts.map((art) => {
          const checked = selectedArtIds.includes(art.id);
          return (
            <label
              key={art.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.5rem',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                background: 'var(--color-surface)',
                border: checked ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
              }}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => togglePackArt(art.id)}
                style={{ width: '18px', height: '18px', minHeight: 'auto', flexShrink: 0 }}
              />
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: 'var(--radius-sm)',
                  overflow: 'hidden',
                  background: 'var(--color-surface-alt)',
                  flexShrink: 0,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {art.preview_path ? (
                  <img
                    src={getPublicPreviewUrl(art.preview_path)}
                    alt={art.title}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <ImageIcon size={16} className="muted" />
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: '0.88rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {art.title}
                </div>
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  R$ {art.price.toFixed(2)} {art.active_psd_file ? '• +PSD' : ''}
                </div>
              </div>
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="subnav" role="navigation" aria-label="Modo de catálogo">
          <button
            type="button"
            className={`subnav-btn ${subView === 'list' ? 'active' : ''}`}
            onClick={() => setSubView('list')}
          >
            Catálogo ({activeProducts.length})
          </button>
          <button
            type="button"
            className={`subnav-btn ${subView === 'new_art' ? 'active' : ''}`}
            onClick={startNewArt}
          >
            <PlusCircle size={15} />
            Nova Arte
          </button>
          <button
            type="button"
            className={`subnav-btn ${subView === 'new_pack' ? 'active' : ''}`}
            onClick={startNewPack}
          >
            <Layers size={15} />
            Criar Pack Promocional
          </button>
        </div>

        {onOpenWatermarkSettings && (
          <button type="button" className="btn btn-secondary" onClick={onOpenWatermarkSettings} style={{ minHeight: '38px', fontSize: '0.85rem' }}>
            Marca d&apos;água: {watermark?.enabled === false ? 'Desativada' : `"${watermark?.text || 'ATELIÊ DIGITAL'}"`} (Configurar)
          </button>
        )}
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
                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: '76px',
                        height: '76px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--color-surface-alt)',
                        border: '1px solid var(--color-border)',
                        overflow: 'hidden',
                        flexShrink: 0,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      {p.preview_path ? (
                        <img
                          src={getPublicPreviewUrl(p.preview_path)}
                          alt={`Prévia de ${p.title}`}
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      ) : (
                        <ImageIcon size={24} className="muted" />
                      )}
                    </div>

                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <strong>{p.title}</strong>{' '}
                          <span className="muted">({p.type === 'bundle' ? 'Pack Promocional' : 'Arte Digital'})</span>
                        </div>
                        <span className="badge">{p.status === 'published' ? 'Publicado' : 'Rascunho'}</span>
                      </div>

                      <div className="muted" style={{ marginTop: '0.2rem' }}>
                        /{p.slug} •{' '}
                        {p.compare_at_price !== null && (
                          <span style={{ textDecoration: 'line-through', marginRight: '0.4rem' }}>
                            R$ {p.compare_at_price.toFixed(2)}
                          </span>
                        )}
                        <strong>R$ {p.price.toFixed(2)}</strong>
                        {p.price_usd !== null && p.price_usd > 0 && (
                          <span style={{ marginLeft: '0.45rem' }}>• US$ {p.price_usd.toFixed(2)}</span>
                        )}
                      </div>

                      {p.type === 'bundle' && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.45rem' }}>
                          <span className="badge" style={{ background: 'rgba(45, 36, 56, 0.1)' }}>
                            {(p.bundle_product_ids?.length ?? 0)} arte(s) incluída(s) no pack
                          </span>
                        </div>
                      )}
                      {p.type === 'digital_art' && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.45rem' }}>
                          {p.active_main_file ? (
                            <span className="badge" style={{ background: 'rgba(26, 127, 75, 0.1)', color: '#14633a' }}>
                              Principal: {p.active_main_file.file_name} (v{p.active_main_file.version})
                            </span>
                          ) : (
                            <span className="badge" style={{ background: 'rgba(180, 35, 24, 0.1)', color: '#8f1c13' }}>
                              Sem arquivo principal
                            </span>
                          )}
                          {p.active_psd_file && (
                            <span className="badge" style={{ background: 'rgba(45, 36, 56, 0.1)' }}>
                              + Editável .PSD ({p.active_psd_file.file_name})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button type="button" className="btn btn-secondary" onClick={() => startEdit(p)}>
                      <Pencil size={15} />
                      Editar & Arquivos
                    </button>
                    {p.status !== 'published' ? (
                      <button type="button" className="btn btn-primary" onClick={() => void handleToggleStatus(p, 'published')}>
                        Publicar
                      </button>
                    ) : (
                      <button type="button" className="btn btn-secondary" onClick={() => void handleToggleStatus(p, 'draft')}>
                        Despublicar
                      </button>
                    )}
                    <button type="button" className="btn btn-danger" onClick={() => void handleDelete(p)}>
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

      {subView === 'new_art' && (
        <form className="form-stack" style={{ maxWidth: '640px' }} onSubmit={handleCreateArt}>
          <h3>Cadastrar Nova Arte Digital</h3>
          <p className="muted" style={{ margin: 0 }}>
            Preencha os dados da obra e envie o arquivo original (e opcionalmente um .PSD editável) em uma única etapa.
          </p>

          <div className="field">
            <label htmlFor="art-title">Título da arte</label>
            <input
              id="art-title"
              required
              minLength={2}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSlug(autoSlug(e.target.value));
              }}
              placeholder="Ex.: Retrato Botânico em Aquarela"
            />
          </div>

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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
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
              <label htmlFor="art-price-usd">Preço em Dólar (US$ — opcional)</label>
              <input
                id="art-price-usd"
                type="number"
                step="0.01"
                min="0"
                value={priceUsd}
                onChange={(e) => setPriceUsd(e.target.value)}
                placeholder="Auto pela cotação se vazio"
              />
            </div>
            <div className="field">
              <label htmlFor="art-compare">Preço "De:" (opcional)</label>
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
            <div className="field">
              <label htmlFor="art-cat">Categoria</label>
              <select id="art-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Sem categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="art-desc">Descrição</label>
            <textarea id="art-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>

          <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Upload size={16} />
                1. Arquivo Principal da Arte (PNG, JPG, WEBP, GIF, BMP, PDF ou ZIP)
              </strong>
              <p className="muted" style={{ margin: '0.25rem 0 0.5rem', fontSize: '0.88rem' }}>
                Se for uma imagem, geraremos automaticamente a prévia com marca d&apos;água para a vitrine mantendo a proporção real da foto.
              </p>
              <input
                id="art-main-file"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.pdf,.zip,.psd,image/png,image/jpeg,image/webp,image/gif,image/bmp,application/pdf,application/zip"
                onChange={(e) => onSelectMainFile(e.target.files?.[0] ?? null)}
              />
              {mainFile && (
                <div style={{ marginTop: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  {localPreviewUrl && (
                    <img
                      src={localPreviewUrl}
                      alt="Pré-visualização local"
                      style={{ maxWidth: '140px', maxHeight: '110px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: '#fff' }}
                    />
                  )}
                  <span className="muted" style={{ fontSize: '0.9rem' }}>
                    Selecionado: <strong>{mainFile.name}</strong> ({formatBytes(mainFile.size)})
                  </span>
                </div>
              )}
            </div>

            {mainFileNeedsSeparateCover && (
              <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ImageIcon size={16} />
                  Imagem de Capa / Vitrine (recomendado para PDF/ZIP/PSD)
                </strong>
                <input
                  id="art-cover-file"
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.gif,.bmp"
                  style={{ marginTop: '0.4rem' }}
                  onChange={(e) => onSelectCoverFile(e.target.files?.[0] ?? null)}
                />
                {coverPreviewUrl && (
                  <img
                    src={coverPreviewUrl}
                    alt="Capa selecionada"
                    style={{ marginTop: '0.5rem', maxWidth: '140px', maxHeight: '110px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', background: '#fff' }}
                  />
                )}
              </div>
            )}

            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={includePsd}
                  onChange={(e) => {
                    setIncludePsd(e.target.checked);
                    if (!e.target.checked) setPsdFile(null);
                  }}
                  style={{ width: 'auto', minHeight: 'auto' }}
                />
                <FileCode2 size={16} />
                Disponibilizar também arquivo editável (.PSD)
              </label>
              {includePsd && (
                <div style={{ marginTop: '0.5rem' }}>
                  <input
                    id="art-psd-file"
                    type="file"
                    accept=".psd,image/vnd.adobe.photoshop,application/x-photoshop"
                    onChange={(e) => setPsdFile(e.target.files?.[0] ?? null)}
                  />
                  {psdFile && (
                    <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
                      Editável selecionado: <strong>{psdFile.name}</strong> ({formatBytes(psdFile.size)})
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={publishNow}
              onChange={(e) => setPublishNow(e.target.checked)}
              style={{ width: 'auto', minHeight: 'auto' }}
            />
            <span>Publicar na vitrine imediatamente após salvar</span>
          </label>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <CheckCircle2 size={16} />
              {busy ? 'Enviando arquivos e salvando...' : 'Salvar arte e enviar arquivos'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setSubView('list')} disabled={busy}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {subView === 'edit' && editing && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginTop: '1rem' }}>
          <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSaveEdit}>
            <h3>Editar Detalhes: {editing.title}</h3>
            <div className="field">
              <label htmlFor="edit-art-title">Título</label>
              <input id="edit-art-title" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
              <div className="field">
                <label htmlFor="edit-art-price">Preço de venda (R$)</label>
                <input id="edit-art-price" type="number" step="0.01" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="edit-art-price-usd">Preço em US$ (opcional)</label>
                <input id="edit-art-price-usd" type="number" step="0.01" min="0" value={priceUsd} onChange={(e) => setPriceUsd(e.target.value)} placeholder="Auto" />
              </div>
              <div className="field">
                <label htmlFor="edit-art-compare">Preço "De:" (opcional)</label>
                <input id="edit-art-compare" type="number" step="0.01" min="0" value={comparePrice} onChange={(e) => setComparePrice(e.target.value)} />
              </div>
            </div>
            {editing.type === 'digital_art' ? (
              <div className="field">
                <label htmlFor="edit-art-cat">Categoria</label>
                <select id="edit-art-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Sem categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="field">
                <label>Artes incluídas neste Pack ({selectedArtIds.length} selecionadas)</label>
                {renderPackArtSelector()}
              </div>
            )}
            <div className="field">
              <label htmlFor="edit-art-desc">Descrição</label>
              <textarea id="edit-art-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Salvando...' : 'Salvar alterações'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setSubView('list')}>
                Voltar ao catálogo
              </button>
            </div>
          </form>

          <div className="card" style={{ background: 'var(--color-surface-alt)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ margin: 0 }}>Prévia & Arquivos do Produto</h3>

            <div>
              <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
                Prévia atual na vitrine (substituir remove a imagem anterior automaticamente):
              </p>
              <div
                style={{
                  width: '100%',
                  height: '180px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  background: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  overflow: 'hidden',
                  marginBottom: '0.6rem',
                }}
              >
                {editing.preview_path ? (
                  <img
                    src={getPublicPreviewUrl(editing.preview_path)}
                    alt={`Prévia de ${editing.title}`}
                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <span className="muted">Sem prévia gerada ainda</span>
                )}
              </div>
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <RefreshCw size={15} />
                Substituir imagem de prévia
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.gif,.bmp"
                  style={{ display: 'none' }}
                  disabled={busy}
                  onChange={(e) => {
                    void handleReplacePreview(editing.id, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {editing.type === 'digital_art' && (
              <>
                <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.85rem' }}>
                  <strong>Arquivo Principal Entregue ao Comprador</strong>
                  <p className="muted" style={{ margin: '0.25rem 0 0.5rem', fontSize: '0.9rem' }}>
                    {editing.active_main_file
                      ? `${editing.active_main_file.file_name} (${formatBytes(editing.active_main_file.size_bytes)} • v${editing.active_main_file.version})`
                      : 'Nenhum arquivo principal enviado.'}
                  </p>
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    <Upload size={15} />
                    {editing.active_main_file ? 'Substituir arquivo principal' : 'Enviar arquivo principal'}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.pdf,.zip,.psd"
                      style={{ display: 'none' }}
                      disabled={busy}
                      onChange={(e) => {
                        void handleReplaceFile(editing.id, e.target.files?.[0], 'main');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.85rem' }}>
                  <strong>Arquivo Editável (.PSD)</strong>
                  <p className="muted" style={{ margin: '0.25rem 0 0.5rem', fontSize: '0.9rem' }}>
                    {editing.active_psd_file
                      ? `${editing.active_psd_file.file_name} (${formatBytes(editing.active_psd_file.size_bytes)} • v${editing.active_psd_file.version})`
                      : 'Opcional: nenhum .PSD vinculado.'}
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                      <FileCode2 size={15} />
                      {editing.active_psd_file ? 'Substituir .PSD' : 'Adicionar arquivo .PSD'}
                      <input
                        type="file"
                        accept=".psd,image/vnd.adobe.photoshop,application/x-photoshop"
                        style={{ display: 'none' }}
                        disabled={busy}
                        onChange={(e) => {
                          void handleReplaceFile(editing.id, e.target.files?.[0], 'psd');
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {editing.active_psd_file && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busy}
                        onClick={() => void handleRemovePsd(editing.id)}
                      >
                        <Trash2 size={15} />
                        Remover .PSD
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {subView === 'new_pack' && (
        <form className="form-stack" style={{ maxWidth: '600px' }} onSubmit={handleCreatePack}>
          <h3>Criar Pack Promocional (Kit de Artes)</h3>
          <p className="muted" style={{ margin: 0 }}>
            Agrupe 2 ou mais artes digitais com preço promocional especial. Ao comprar o pack, o cliente recebe acesso às artes incluídas (incluindo .PSD se houver).
          </p>

          <div className="field">
            <label>Selecione as artes incluídas no Pack ({selectedArtIds.length} selecionadas — mínimo 2)</label>
            {renderPackArtSelector()}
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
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
              <label htmlFor="pack-price-usd">Preço em US$ (opcional)</label>
              <input
                id="pack-price-usd"
                type="number"
                step="0.01"
                min="0"
                value={priceUsd}
                onChange={(e) => setPriceUsd(e.target.value)}
                placeholder="Auto"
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
          <div className="field">
            <label htmlFor="pack-cover">Imagem de capa do Pack (opcional)</label>
            <input
              id="pack-cover"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,.bmp"
              onChange={(e) => onSelectCoverFile(e.target.files?.[0] ?? null)}
            />
            {coverPreviewUrl && (
              <img
                src={coverPreviewUrl}
                alt="Capa do pack"
                style={{ marginTop: '0.5rem', maxWidth: '140px', maxHeight: '110px', objectFit: 'contain', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}
              />
            )}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={publishNow}
              onChange={(e) => setPublishNow(e.target.checked)}
              style={{ width: 'auto', minHeight: 'auto' }}
            />
            <span>Publicar Pack na vitrine imediatamente</span>
          </label>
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
