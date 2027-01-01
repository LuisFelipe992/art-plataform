import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, Globe, HelpCircle, Link2, Sparkles, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type ManualMethodKind = 'pix_manual' | 'bank_transfer' | 'paypal' | 'wise_manual';

interface PaymentConnectionRow {
  id: string;
  store_id: string;
  provider: string;
  status: string;
  external_account_reference: string | null;
  details: Record<string, string>;
}

interface LemonSqueezyStoreOption {
  id: string;
  name: string;
  currency: string;
}

interface LemonSqueezyVariantOption {
  id: string;
  productId: string;
  storeId: string;
  productName: string;
  name: string;
}

const PROVIDER_LABELS: Record<string, string> = {
  mercado_pago: 'Mercado Pago (Pix Automático • R$)',
  pix_manual: 'Pix (Chave do Lojista • R$)',
  bank_transfer: 'Transferência Bancária (R$)',
  paypal: 'PayPal (Confirmação Manual)',
  lemon_squeezy: 'Lemon Squeezy (Cartão / Apple Pay -> Wise USD)',
  wise_manual: 'Wise Direto (Transferência Internacional • US$)',
};

export function PaymentSettingsAdminTab({ storeId, storeSlug }: { storeId: string; storeSlug?: string }) {
  const [regionTab, setRegionTab] = useState<'br' | 'intl'>('br');
  const [connections, setConnections] = useState<PaymentConnectionRow[]>([]);
  const [provider, setProvider] = useState<ManualMethodKind>('pix_manual');
  const [holderName, setHolderName] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [bankName, setBankName] = useState('');
  const [agency, setAgency] = useState('');
  const [account, setAccount] = useState('');
  const [paypalEmail, setPaypalEmail] = useState('');

  // Wise Manual
  const [wisetag, setWisetag] = useState('');
  const [wiseEmail, setWiseEmail] = useState('');
  const [wiseBankDetails, setWiseBankDetails] = useState('');
  const [wiseUsdRate, setWiseUsdRate] = useState('5.70');

  // Lemon Squeezy por Lojista
  const [lsApiKey, setLsApiKey] = useState('');
  const [lsStores, setLsStores] = useState<LemonSqueezyStoreOption[]>([]);
  const [lsVariants, setLsVariants] = useState<LemonSqueezyVariantOption[]>([]);
  const [lsStoreId, setLsStoreId] = useState('');
  const [lsVariantId, setLsVariantId] = useState('');
  const [lsUsdRate, setLsUsdRate] = useState('5.70');
  const [lsInspecting, setLsInspecting] = useState(false);
  const [lsConnecting, setLsConnecting] = useState(false);
  const [showLsGuide, setShowLsGuide] = useState(true);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [connectingMp, setConnectingMp] = useState(false);

  const storefrontUrl = storeSlug ? `${window.location.origin}/loja/${storeSlug}` : window.location.origin;

  async function loadConnections() {
    const { data, error: err } = await supabase
      .from('payment_connections')
      .select('id, store_id, provider, status, external_account_reference, details')
      .eq('store_id', storeId)
      .eq('status', 'active')
      .neq('provider', 'sandbox');
    if (err) {
      setError(err.message);
      return;
    }
    setConnections((data ?? []) as PaymentConnectionRow[]);
  }

  useEffect(() => {
    void loadConnections();
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get('mp');
    if (mpStatus === 'connected') {
      setFeedback('Mercado Pago conectado com sucesso! Pix automático ativo na sua loja.');
    } else if (mpStatus) {
      setError(`Não foi possível concluir a conexão com o Mercado Pago (${mpStatus}).`);
    }
  }, [storeId]);

  async function extractFnError(fnErr: unknown, fallback: string) {
    if (
      fnErr &&
      typeof (fnErr as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function'
    ) {
      try {
        const body = await (fnErr as { context: { json: () => Promise<{ error?: string }> } }).context.json();
        if (body?.error) return body.error;
      } catch {
        // fallback
      }
    }
    return fnErr instanceof Error ? fnErr.message : fallback;
  }

  async function handleConnectMercadoPago() {
    setError(null);
    setFeedback(null);
    setConnectingMp(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('mp-oauth-start', {
        body: {
          storeId,
          returnUrl: `${window.location.origin}/dashboard`,
        },
      });

      if (fnErr || !data?.authUrl) {
        throw new Error(await extractFnError(fnErr, data?.error ?? 'Erro ao iniciar conexão com Mercado Pago.'));
      }

      window.location.href = data.authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar Mercado Pago.');
      setConnectingMp(false);
    }
  }

  async function handleInspectLemonSqueezy() {
    setError(null);
    setFeedback(null);
    if (!lsApiKey.trim()) {
      setError('Cole a sua API Key da Lemon Squeezy antes de buscar a loja.');
      return;
    }
    setLsInspecting(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('lemon-squeezy-connect', {
        body: { action: 'inspect', storeId, apiKey: lsApiKey.trim() },
      });
      if (fnErr || data?.error) {
        throw new Error(await extractFnError(fnErr, data?.error ?? 'Falha ao consultar Lemon Squeezy.'));
      }
      const foundStores = (data?.stores ?? []) as LemonSqueezyStoreOption[];
      const foundVariants = (data?.variants ?? []) as LemonSqueezyVariantOption[];
      setLsStores(foundStores);
      setLsVariants(foundVariants);
      if (foundStores.length > 0) setLsStoreId(foundStores[0].id);
      if (foundVariants.length > 0) setLsVariantId(foundVariants[0].id);

      if (foundStores.length === 0) {
        setError('Nenhuma loja encontrada nessa conta Lemon Squeezy.');
      } else if (foundVariants.length === 0) {
        setError('Loja encontrada! Agora crie 1 produto simples dentro da Lemon Squeezy (ex.: "Arte Digital") para podermos gerar checkouts.');
      } else {
        setFeedback('Conta validada! Confirme abaixo sua loja/produto base e clique em Ativar.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao validar chave.');
    } finally {
      setLsInspecting(false);
    }
  }

  async function handleConnectLemonSqueezy(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setLsConnecting(true);
    try {
      const chosenStore = lsStores.find((s) => s.id === lsStoreId);
      const chosenVar = lsVariants.find((v) => v.id === lsVariantId);

      const { data, error: fnErr } = await supabase.functions.invoke('lemon-squeezy-connect', {
        body: {
          action: 'connect',
          storeId,
          apiKey: lsApiKey.trim(),
          lsStoreId,
          lsStoreName: chosenStore?.name,
          lsVariantId,
          lsVariantName: chosenVar ? `${chosenVar.productName} (${chosenVar.name})` : undefined,
          usdRate: Number(lsUsdRate) || 5.7,
        },
      });
      if (fnErr || data?.error) {
        throw new Error(await extractFnError(fnErr, data?.error ?? 'Erro ao conectar Lemon Squeezy.'));
      }
      setLsApiKey('');
      setLsStores([]);
      setLsVariants([]);
      setFeedback('Lemon Squeezy conectada e Webhook automático ativado! Seus pagamentos internacionais já vão direto para sua conta (e de lá para sua Wise).');
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar Lemon Squeezy.');
    } finally {
      setLsConnecting(false);
    }
  }

  async function handleSaveManual(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);

    try {
      let details: Record<string, string> = {};
      let ref = '';

      if (provider === 'pix_manual') {
        if (!pixKey.trim()) throw new Error('Informe a chave Pix.');
        details = { pix_key: pixKey.trim(), holder_name: holderName.trim() };
        ref = pixKey.trim();
      } else if (provider === 'bank_transfer') {
        if (!bankName.trim() || !account.trim()) throw new Error('Informe o banco e a conta.');
        details = {
          bank_name: bankName.trim(),
          agency: agency.trim(),
          account: account.trim(),
          holder_name: holderName.trim(),
        };
        ref = `${bankName.trim()} • ${account.trim()}`;
      } else if (provider === 'paypal') {
        if (!paypalEmail.trim()) throw new Error('Informe o e-mail ou link do PayPal.');
        details = { paypal_email: paypalEmail.trim(), holder_name: holderName.trim() };
        ref = paypalEmail.trim();
      } else if (provider === 'wise_manual') {
        if (!wisetag.trim() && !wiseEmail.trim() && !wiseBankDetails.trim()) {
          throw new Error('Informe pelo menos seu @wisetag, e-mail da Wise ou dados bancários USD/IBAN.');
        }
        details = {
          holder_name: holderName.trim(),
          wisetag: wisetag.trim(),
          wise_email: wiseEmail.trim(),
          wise_bank_details: wiseBankDetails.trim(),
          usd_rate: String(Number(wiseUsdRate) || 5.7),
        };
        ref = wisetag.trim() || wiseEmail.trim() || 'Dados USD/IBAN Wise';
      }

      const { error: upErr } = await supabase.from('payment_connections').upsert(
        {
          store_id: storeId,
          provider,
          status: 'active',
          external_account_reference: ref,
          details,
        },
        { onConflict: 'store_id,provider' }
      );
      if (upErr) throw new Error(upErr.message);

      setFeedback(`${PROVIDER_LABELS[provider]} salvo e ativado na vitrine!`);
      setPixKey('');
      setBankName('');
      setAgency('');
      setAccount('');
      setPaypalEmail('');
      setWisetag('');
      setWiseEmail('');
      setWiseBankDetails('');
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar forma de pagamento.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(id: string) {
    setError(null);
    setFeedback(null);
    const { error: delErr } = await supabase
      .from('payment_connections')
      .delete()
      .eq('id', id)
      .eq('store_id', storeId);

    if (delErr) {
      // Se já houver pedidos/pagamentos vinculados (ON DELETE RESTRICT), desativa sem quebrar histórico
      if (delErr.message.includes('foreign key') || delErr.code === '23503') {
        const { error: updErr } = await supabase
          .from('payment_connections')
          .update({ status: 'disabled' })
          .eq('id', id)
          .eq('store_id', storeId);
        if (updErr) {
          setError(updErr.message);
          return;
        }
        setFeedback('Forma de pagamento desativada na vitrine (histórico de pedidos anteriores preservado).');
        await loadConnections();
        return;
      }
      setError(delErr.message);
      return;
    }
    setFeedback('Forma de pagamento removida.');
    await loadConnections();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginTop: '1.5rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div className="subnav" role="navigation" aria-label="Tipo de vendas">
          <button
            type="button"
            className={`subnav-btn ${regionTab === 'br' ? 'active' : ''}`}
            onClick={() => {
              setRegionTab('br');
              if (provider === 'wise_manual') setProvider('pix_manual');
            }}
          >
            🇧🇷 Vendas no Brasil (Reais R$)
          </button>
          <button
            type="button"
            className={`subnav-btn ${regionTab === 'intl' ? 'active' : ''}`}
            onClick={() => {
              setRegionTab('intl');
              setProvider('wise_manual');
            }}
          >
            <Globe size={15} />
            Vendas para o Exterior (Dólar US$ • Wise)
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {feedback && <div className="alert alert-success" role="status">{feedback}</div>}

      {regionTab === 'br' ? (
        <div className="info-panel" style={{ borderLeftColor: '#067647' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
              <span className="badge" style={{ background: '#ecfdf3', color: '#067647', borderColor: '#abefc6', marginBottom: '0.45rem' }}>
                OPÇÃO 1 • AUTOMÁTICA (RECOMENDADA)
              </span>
              <h3 style={{ marginBottom: '0.25rem' }}>Pix Automático no Brasil — Libera o download na hora</h3>
              <p className="muted" style={{ margin: 0 }}>
                Conecte sua conta do Mercado Pago em 1 clique para gerar QR Code Pix na hora e liberar o produto automaticamente sem precisar confirmar manualmente.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={connectingMp}
              onClick={() => void handleConnectMercadoPago()}
            >
              <Link2 size={16} />
              {connectingMp ? 'Redirecionando...' : 'Conectar com Mercado Pago'}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="info-panel" style={{ borderLeftColor: '#067647' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <span className="badge" style={{ background: '#ecfdf3', color: '#067647', borderColor: '#abefc6', marginBottom: '0.45rem' }}>
                  OPÇÃO 1 • AUTOMÁTICA (RECOMENDADA)
                </span>
                <h3 style={{ margin: '0 0 0.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Sparkles size={18} />
                  Cartão Internacional, Apple Pay & PayPal via Lemon Squeezy → Cai em US$ na Wise
                </h3>
                <p className="muted" style={{ margin: 0 }}>
                  O cliente paga e o download libera <strong>100% no automático</strong> (sem precisar confirmar na aba Pedidos). O lucro cai em <strong>US$ na sua conta Wise</strong> sem passar pelo dono da plataforma!
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '36px', fontSize: '0.84rem' }}
                onClick={() => setShowLsGuide((v) => !v)}
              >
                <HelpCircle size={15} />
                {showLsGuide ? 'Ocultar guia' : 'Ver passo a passo'}
              </button>
            </div>

            {showLsGuide && (
              <ol style={{ margin: '0.85rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.9rem' }}>
                <li>
                  <strong>Wise (sua conta receptora em USD):</strong> abra sua conta na{' '}
                  <a href="https://wise.com/br" target="_blank" rel="noopener noreferrer">Wise Brasil</a> e ative o saldo em <strong>Dólar (USD)</strong> para pegar seu <em>Routing Number</em> e <em>Account Number</em>.
                </li>
                <li>
                  <strong>Lemon Squeezy (quem cobra o cartão lá fora):</strong> crie sua conta em{' '}
                  <a href="https://app.lemonsqueezy.com/register" target="_blank" rel="noopener noreferrer">lemonsqueezy.com</a>. Quando pedirem o site da sua loja, cole este endereço:{' '}
                  <code>{storefrontUrl}</code>{' '}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: '28px', padding: '0.15rem 0.55rem', fontSize: '0.78rem' }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(storefrontUrl);
                      setFeedback('Link da sua vitrine copiado!');
                    }}
                  >
                    <Copy size={12} /> Copiar link
                  </button>
                </li>
                <li>
                  <strong>Vincule sua Wise lá dentro:</strong> em <em>Settings → Payouts</em> na Lemon Squeezy, cadastre sua conta USD da Wise. Depois crie <strong>1 único produto simples</strong> lá (ex.: &quot;Obra Digital&quot;) — você continua criando todas as suas artes aqui no painel!
                </li>
                <li>
                  <strong>Cole sua API Key abaixo:</strong> em <em>Settings → API</em> na Lemon Squeezy, gere uma chave e clique em <strong>Validar chave</strong>. Nós configuramos o webhook automático para você!
                </li>
              </ol>
            )}

            <form className="form-stack" onSubmit={handleConnectLemonSqueezy} style={{ marginTop: '1rem' }}>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: '1 1 260px' }}>
                  <label htmlFor="ls-api-key">API Key da sua Lemon Squeezy</label>
                  <input
                    id="ls-api-key"
                    type="password"
                    value={lsApiKey}
                    onChange={(e) => setLsApiKey(e.target.value)}
                    placeholder="Cole sua API Key gerada em Settings → API"
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={lsInspecting}
                  onClick={() => void handleInspectLemonSqueezy()}
                >
                  {lsInspecting ? 'Buscando...' : '1. Validar chave e buscar minha loja'}
                </button>
              </div>

              {lsStores.length > 0 && lsVariants.length > 0 && (
                <div className="card" style={{ background: '#ffffff', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' }}>
                    <div className="field">
                      <label htmlFor="ls-store">Loja na Lemon Squeezy</label>
                      <select id="ls-store" value={lsStoreId} onChange={(e) => setLsStoreId(e.target.value)}>
                        {lsStores.map((s) => (
                          <option key={s.id} value={s.id}>{s.name} ({s.currency})</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="ls-variant">Produto base para gerar checkouts</label>
                      <select id="ls-variant" value={lsVariantId} onChange={(e) => setLsVariantId(e.target.value)}>
                        {lsVariants.map((v) => (
                          <option key={v.id} value={v.id}>{v.productName} — {v.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="ls-rate">Cotação padrão (R$ por 1 US$)</label>
                      <input
                        id="ls-rate"
                        type="number"
                        step="0.01"
                        min="1"
                        value={lsUsdRate}
                        onChange={(e) => setLsUsdRate(e.target.value)}
                      />
                    </div>
                  </div>
                  <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                    Obs.: Produtos que não tiverem &quot;Preço em US$&quot; preenchido serão convertidos automaticamente usando essa cotação (mínimo de US$ 1.00).
                  </p>
                  <button type="submit" className="btn btn-primary" disabled={lsConnecting} style={{ alignSelf: 'flex-start' }}>
                    <CheckCircle2 size={16} />
                    {lsConnecting ? 'Ativando webhook...' : '2. Conectar e Ativar Webhook Automático'}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
        <form className="card form-stack" style={{ marginTop: 0, background: 'var(--color-surface-alt)' }} onSubmit={handleSaveManual}>
          <div>
            <span className="badge" style={{ marginBottom: '0.45rem' }}>
              OPÇÃO 2 • MANUAL (CONFIRMAÇÃO PELO LOJISTA)
            </span>
            <h3 style={{ margin: 0 }}>{regionTab === 'intl' ? 'Wise Direto ou PayPal (Sem gateway)' : 'Pix Manual, Banco BR ou PayPal (Sem gateway)'}</h3>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {regionTab === 'intl'
              ? 'Receba transferência direto na sua Wise (@wisetag / dados USD / IBAN) ou PayPal. Como não há gateway automático, você confere o recebimento e confirma na aba Pedidos.'
              : 'Cadastre sua Chave Pix, Conta Bancária ou PayPal.me para receber diretamente. Você confere no banco e confirma na aba Pedidos.'}
          </p>

          <div className="field">
            <label htmlFor="pay-provider">Tipo de recebimento</label>
            <select
              id="pay-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ManualMethodKind)}
            >
              {regionTab === 'intl' ? (
                <>
                  <option value="wise_manual">Wise Direto (@wisetag / Dados USD / IBAN)</option>
                  <option value="paypal">PayPal (E-mail / Link PayPal.me)</option>
                </>
              ) : (
                <>
                  <option value="pix_manual">Pix (Chave Pix)</option>
                  <option value="bank_transfer">Conta Bancária (TED / Transferência)</option>
                  <option value="paypal">PayPal (E-mail / Link)</option>
                </>
              )}
            </select>
          </div>

          <div className="field">
            <label htmlFor="pay-holder">Nome do titular / favorecido</label>
            <input
              id="pay-holder"
              type="text"
              required
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              placeholder="Ex.: Luis Felipe"
            />
          </div>

          {provider === 'pix_manual' && (
            <div className="field">
              <label htmlFor="pay-pix-key">Chave Pix</label>
              <input
                id="pay-pix-key"
                type="text"
                required
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="CPF, CNPJ, E-mail, Telefone ou Aleatória"
              />
            </div>
          )}

          {provider === 'bank_transfer' && (
            <>
              <div className="field">
                <label htmlFor="pay-bank">Banco</label>
                <input id="pay-bank" type="text" required value={bankName} onChange={(e) => setBankName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pay-agency">Agência</label>
                <input id="pay-agency" type="text" value={agency} onChange={(e) => setAgency(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pay-account">Conta com dígito</label>
                <input id="pay-account" type="text" required value={account} onChange={(e) => setAccount(e.target.value)} />
              </div>
            </>
          )}

          {provider === 'paypal' && (
            <div className="field">
              <label htmlFor="pay-paypal">E-mail ou link PayPal.me</label>
              <input id="pay-paypal" type="text" required value={paypalEmail} onChange={(e) => setPaypalEmail(e.target.value)} />
            </div>
          )}

          {provider === 'wise_manual' && (
            <>
              <div className="field">
                <label htmlFor="pay-wisetag">Seu @Wisetag ou link wise.com/pay/me (recomendado)</label>
                <input
                  id="pay-wisetag"
                  type="text"
                  value={wisetag}
                  onChange={(e) => setWisetag(e.target.value)}
                  placeholder="Ex.: @luisfelipe ou https://wise.com/pay/me/..."
                />
              </div>
              <div className="field">
                <label htmlFor="pay-wise-email">E-mail cadastrado na Wise (opcional)</label>
                <input
                  id="pay-wise-email"
                  type="email"
                  value={wiseEmail}
                  onChange={(e) => setWiseEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                />
              </div>
              <div className="field">
                <label htmlFor="pay-wise-bank">Dados USD / IBAN para transferência (opcional)</label>
                <textarea
                  id="pay-wise-bank"
                  rows={2}
                  value={wiseBankDetails}
                  onChange={(e) => setWiseBankDetails(e.target.value)}
                  placeholder="Ex.: ACH Routing 026073150 • Account 822000... (USD)"
                />
              </div>
              <div className="field">
                <label htmlFor="pay-wise-rate">Cotação padrão (R$ por 1 US$)</label>
                <input
                  id="pay-wise-rate"
                  type="number"
                  step="0.01"
                  min="1"
                  value={wiseUsdRate}
                  onChange={(e) => setWiseUsdRate(e.target.value)}
                />
              </div>
            </>
          )}

          <button type="submit" className="btn btn-secondary" disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar forma direta'}
          </button>
        </form>

        <div>
          <h3>Formas de Pagamento Ativas na Loja ({connections.length})</h3>
          {connections.length === 0 ? (
            <p className="muted">Nenhuma forma de pagamento cadastrada ainda.</p>
          ) : (
            <ul className="store-list">
              {connections.map((c) => {
                const isAuto = c.provider === 'mercado_pago' || c.provider === 'lemon_squeezy';
                return (
                <li key={c.id} className="store-item">
                  <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                      <strong>{PROVIDER_LABELS[c.provider] ?? c.provider}</strong>
                      <span
                        className="badge"
                        style={
                          isAuto
                            ? { background: '#ecfdf3', color: '#067647', borderColor: '#abefc6' }
                            : undefined
                        }
                      >
                        {isAuto ? 'Automático' : 'Manual'}
                      </span>
                    </div>
                    <div className="muted">
                      {c.details?.holder_name ? `${c.details.holder_name} • ` : ''}
                      {c.external_account_reference ? `Conta: ${c.external_account_reference}` : c.status}
                      {c.details?.usd_rate ? ` • 1 US$ = R$ ${c.details.usd_rate}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void handleRemove(c.id)}
                  >
                    <Trash2 size={16} />
                    Remover
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
