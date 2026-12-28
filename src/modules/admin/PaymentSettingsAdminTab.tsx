import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

interface PaymentConnectionRow {
  id: string;
  store_id: string;
  provider: 'asaas' | 'mercado_pago' | 'efi' | 'sandbox';
  status: 'pending' | 'active' | 'disabled' | 'revoked';
  external_account_reference: string | null;
}

export function PaymentSettingsAdminTab({ storeId }: { storeId: string }) {
  const [connections, setConnections] = useState<PaymentConnectionRow[]>([]);
  const [provider, setProvider] = useState<'sandbox' | 'asaas' | 'mercado_pago' | 'efi'>('sandbox');
  const [accountRef, setAccountRef] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadConnections() {
    const { data, error: err } = await supabase
      .from('payment_connections')
      .select('id, store_id, provider, status, external_account_reference')
      .eq('store_id', storeId);
    if (err) {
      setError(err.message);
      return;
    }
    setConnections((data ?? []) as PaymentConnectionRow[]);
  }

  useEffect(() => {
    void loadConnections();
  }, [storeId]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const { error: upErr } = await supabase.from('payment_connections').upsert(
        {
          store_id: storeId,
          provider,
          status: provider === 'sandbox' ? 'active' : 'pending',
          external_account_reference: accountRef.trim() || null,
        },
        { onConflict: 'store_id,provider' }
      );
      if (upErr) throw new Error(upErr.message);

      setFeedback(
        provider === 'sandbox'
          ? 'Conexão Sandbox ativada para testes locais de Pix e Webhook.'
          : `Provedor ${provider} registrado (pendente de configuração de chave secreta no Vault/Edge Secrets).`
      );
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configuração de pagamento.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
      <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSave}>
        <h3>Recebimento & Gateway (Pix)</h3>
        <p className="muted" style={{ margin: 0 }}>
          Escolha o provedor de recebimento da loja. Chaves secretas (API Key / Webhook Secret) nunca são salvas no navegador — ficam apenas no Supabase Vault.
        </p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {feedback && <div className="alert alert-success" role="status">{feedback}</div>}

        <div className="field">
          <label htmlFor="pay-provider">Provedor / Gateway</label>
          <select
            id="pay-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'sandbox' | 'asaas' | 'mercado_pago' | 'efi')}
            style={{ minHeight: '44px', padding: '0.5rem' }}
          >
            <option value="sandbox">Sandbox (Testes locais sem dinheiro real)</option>
            <option value="asaas">Asaas (Pix / Boleto / Cartão — requer chave no Vault)</option>
            <option value="mercado_pago">Mercado Pago (Pix / Cartão — requer chave no Vault)</option>
            <option value="efi">Efí / Gerencianet (Pix — requer certificado no Vault)</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="pay-account-ref">Referência da conta recebedora (opcional)</label>
          <input
            id="pay-account-ref"
            type="text"
            value={accountRef}
            onChange={(e) => setAccountRef(e.target.value)}
            placeholder="Ex.: id-subconta ou chave-pix-referencia"
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Salvando...' : 'Salvar conexão de pagamento'}
        </button>
      </form>

      <div>
        <h3>Conexões Configuradas</h3>
        {connections.length === 0 ? (
          <p className="muted">Nenhuma conexão configurada ainda. Ative o modo Sandbox ao lado para testar o checkout.</p>
        ) : (
          <ul className="store-list">
            {connections.map((c) => (
              <li key={c.id} className="store-item">
                <div>
                  <strong>{c.provider.toUpperCase()}</strong>
                  <div className="muted">
                    Ref: {c.external_account_reference || 'padrão'}
                  </div>
                </div>
                <span className="badge">{c.status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
