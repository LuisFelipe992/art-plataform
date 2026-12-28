import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type PaymentMethodKind = 'pix_manual' | 'bank_transfer' | 'paypal' | 'mercado_pago' | 'asaas' | 'efi';

interface PaymentConnectionRow {
  id: string;
  store_id: string;
  provider: PaymentMethodKind | string;
  status: string;
  external_account_reference: string | null;
  details: Record<string, string>;
}

const PROVIDER_LABELS: Record<string, string> = {
  pix_manual: 'Pix (Chave do Lojista)',
  bank_transfer: 'Transferência Bancária',
  paypal: 'PayPal',
  mercado_pago: 'Mercado Pago (Confirmação Automática)',
  asaas: 'Asaas (Confirmação Automática)',
  efi: 'Efí / Gerencianet (Confirmação Automática)',
};

export function PaymentSettingsAdminTab({ storeId }: { storeId: string }) {
  const [connections, setConnections] = useState<PaymentConnectionRow[]>([]);
  const [provider, setProvider] = useState<PaymentMethodKind>('pix_manual');
  const [holderName, setHolderName] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [bankName, setBankName] = useState('');
  const [agency, setAgency] = useState('');
  const [account, setAccount] = useState('');
  const [paypalEmail, setPaypalEmail] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
  }, [storeId]);

  async function handleSave(e: FormEvent) {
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
      } else {
        details = { holder_name: holderName.trim(), mode: 'webhook_auto' };
        ref = holderName.trim() || provider;
      }

      const isManual = provider === 'pix_manual' || provider === 'bank_transfer' || provider === 'paypal';

      const { error: upErr } = await supabase.from('payment_connections').upsert(
        {
          store_id: storeId,
          provider,
          status: isManual ? 'active' : 'pending',
          external_account_reference: ref,
          details,
        },
        { onConflict: 'store_id,provider' }
      );
      if (upErr) throw new Error(upErr.message);

      setFeedback(
        isManual
          ? `${PROVIDER_LABELS[provider]} salvo e ativado na vitrine!`
          : `${PROVIDER_LABELS[provider]} registrado! Configure a API Key nos Secrets do Supabase e o Webhook para confirmação automática.`
      );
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
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
      <form className="form-stack" style={{ marginTop: 0 }} onSubmit={handleSave}>
        <h3>Adicionar Forma de Recebimento</h3>
        <p className="muted" style={{ margin: 0 }}>
          Configure sua chave Pix, conta bancária ou PayPal para receber diretamente dos clientes.
        </p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {feedback && <div className="alert alert-success" role="status">{feedback}</div>}

        <div className="field">
          <label htmlFor="pay-provider">Tipo de recebimento</label>
          <select
            id="pay-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as PaymentMethodKind)}
            style={{ minHeight: '44px', padding: '0.5rem' }}
          >
            <option value="pix_manual">Pix (Chave Pix — confirmação manual)</option>
            <option value="bank_transfer">Conta Bancária (TED / Transferência — manual)</option>
            <option value="paypal">PayPal (E-mail / Link — manual)</option>
            <option value="mercado_pago">Mercado Pago (Pix/Cartão automático via Webhook)</option>
            <option value="asaas">Asaas (Pix/Boleto/Cartão automático via Webhook)</option>
            <option value="efi">Efí / Gerencianet (Pix automático via Webhook)</option>
          </select>
        </div>

        {(provider === 'mercado_pago' || provider === 'asaas' || provider === 'efi') && (
          <div className="alert alert-success" style={{ margin: 0 }}>
            <strong>Webhook automático:</strong> aponte o painel do provedor para{' '}
            <code>https://gahbkrpaciafkdmtrcba.supabase.co/functions/v1/payment-webhook</code>
          </div>
        )}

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
            <label htmlFor="pay-pix-key">Chave Pix (CPF, CNPJ, E-mail, Telefone ou Aleatória)</label>
            <input
              id="pay-pix-key"
              type="text"
              required
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="Ex.: seuemail@gmail.com"
            />
          </div>
        )}

        {provider === 'bank_transfer' && (
          <>
            <div className="field">
              <label htmlFor="pay-bank">Banco</label>
              <input
                id="pay-bank"
                type="text"
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Ex.: Nubank / Itaú / Banco do Brasil"
              />
            </div>
            <div className="field">
              <label htmlFor="pay-agency">Agência</label>
              <input
                id="pay-agency"
                type="text"
                value={agency}
                onChange={(e) => setAgency(e.target.value)}
                placeholder="0001"
              />
            </div>
            <div className="field">
              <label htmlFor="pay-account">Conta com dígito</label>
              <input
                id="pay-account"
                type="text"
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="123456-7"
              />
            </div>
          </>
        )}

        {provider === 'paypal' && (
          <div className="field">
            <label htmlFor="pay-paypal">E-mail do PayPal ou link PayPal.me</label>
            <input
              id="pay-paypal"
              type="text"
              required
              value={paypalEmail}
              onChange={(e) => setPaypalEmail(e.target.value)}
              placeholder="seuemail@paypal.com"
            />
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Salvando...' : 'Salvar forma de pagamento'}
        </button>
      </form>

      <div>
        <h3>Formas de Pagamento Ativas ({connections.length})</h3>
        {connections.length === 0 ? (
          <p className="muted">Nenhuma forma de pagamento cadastrada ainda. Adicione Pix, Conta ou PayPal ao lado.</p>
        ) : (
          <ul className="store-list">
            {connections.map((c) => (
              <li key={c.id} className="store-item">
                <div>
                  <strong>{PROVIDER_LABELS[c.provider] ?? c.provider}</strong>
                  <div className="muted">
                    {c.details?.holder_name ? `${c.details.holder_name} • ` : ''}
                    {c.external_account_reference}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleRemove(c.id)}
                  aria-label={`Remover ${PROVIDER_LABELS[c.provider] ?? c.provider}`}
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
  );
}
