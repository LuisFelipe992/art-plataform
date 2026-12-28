import { useEffect, useState, type FormEvent } from 'react';
import { Link2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type ManualMethodKind = 'pix_manual' | 'bank_transfer' | 'paypal';

interface PaymentConnectionRow {
  id: string;
  store_id: string;
  provider: string;
  status: string;
  external_account_reference: string | null;
  details: Record<string, string>;
}

const PROVIDER_LABELS: Record<string, string> = {
  mercado_pago: 'Mercado Pago (Pix Automático)',
  pix_manual: 'Pix (Chave do Lojista — Manual)',
  bank_transfer: 'Transferência Bancária (Manual)',
  paypal: 'PayPal (Manual)',
};

export function PaymentSettingsAdminTab({ storeId }: { storeId: string }) {
  const [connections, setConnections] = useState<PaymentConnectionRow[]>([]);
  const [provider, setProvider] = useState<ManualMethodKind>('pix_manual');
  const [holderName, setHolderName] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [bankName, setBankName] = useState('');
  const [agency, setAgency] = useState('');
  const [account, setAccount] = useState('');
  const [paypalEmail, setPaypalEmail] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [connectingMp, setConnectingMp] = useState(false);

  async function loadConnections() {
    const { data, error: err } = await supabase
      .from('payment_connections')
      .select('id, store_id, provider, status, external_account_reference, details')
      .eq('store_id', storeId)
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
        let msg = fnErr?.message ?? data?.error ?? 'Erro ao iniciar conexão com Mercado Pago.';
        if (fnErr && typeof (fnErr as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === 'function') {
          try {
            const errBody = await (fnErr as { context: { json: () => Promise<{ error?: string }> } }).context.json();
            if (errBody?.error) msg = errBody.error;
          } catch {
            // fallback
          }
        }
        throw new Error(msg);
      }

      window.location.href = data.authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar Mercado Pago.');
      setConnectingMp(false);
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
      setError(delErr.message);
      return;
    }
    setFeedback('Forma de pagamento removida.');
    await loadConnections();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginTop: '1.5rem' }}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {feedback && <div className="alert alert-success" role="status">{feedback}</div>}

      <div className="card" style={{ background: 'var(--color-surface-alt)', padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          <div>
            <h3 style={{ marginBottom: '0.25rem' }}>Pix Automático (1-Clique)</h3>
            <p className="muted" style={{ margin: 0 }}>
              Conecte sua conta Mercado Pago em 1 clique para gerar QR Code Pix dinâmico e liberar downloads automaticamente.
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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
        <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSaveManual}>
          <h3>Recebimento Direto (Confirmação Manual)</h3>
          <p className="muted" style={{ margin: 0 }}>
            Opcional: cadastre sua Chave Pix, Conta Bancária ou PayPal para receber diretamente e confirmar na aba Pedidos.
          </p>

          <div className="field">
            <label htmlFor="pay-provider">Tipo de recebimento</label>
            <select
              id="pay-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ManualMethodKind)}
            >
              <option value="pix_manual">Pix (Chave Pix)</option>
              <option value="bank_transfer">Conta Bancária (TED / Transferência)</option>
              <option value="paypal">PayPal (E-mail / Link)</option>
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

          <button type="submit" className="btn btn-secondary" disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar forma direta'}
          </button>
        </form>

        <div>
          <h3>Formas de Pagamento Ativas ({connections.length})</h3>
          {connections.length === 0 ? (
            <p className="muted">Nenhuma forma de pagamento cadastrada ainda.</p>
          ) : (
            <ul className="store-list">
              {connections.map((c) => (
                <li key={c.id} className="store-item">
                  <div>
                    <strong>{PROVIDER_LABELS[c.provider] ?? c.provider}</strong>
                    <div className="muted">
                      {c.details?.holder_name ? `${c.details.holder_name} • ` : ''}
                      {c.external_account_reference ? `Conta: ${c.external_account_reference}` : c.status}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void handleRemove(c.id)}
                  >
                    <Trash2 size={16} />
                    Remover
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
