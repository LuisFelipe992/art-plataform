import { useOutletContext } from 'react-router-dom';
import type { PublicStoreBundle } from './storefrontService';

export function StoreLegalPage() {
  const { store, settings } = useOutletContext<PublicStoreBundle>();

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }} aria-labelledby="legal-title">
      <div>
        <h1 id="legal-title">Políticas e Contato — {store.name}</h1>
        <p className="muted">Informações de licenciamento, entrega digital, privacidade e atendimento.</p>
      </div>

      <div>
        <h2>Contato</h2>
        <p className="muted">
          E-mail: {settings?.contact_email || 'Não informado'}
          {settings?.whatsapp_number ? ` • WhatsApp: ${settings.whatsapp_number}` : ''}
        </p>
      </div>

      <div>
        <h2>Termos de Uso e Licença</h2>
        <p className="muted">{settings?.policies?.terms || 'Uso pessoal ou comercial conforme licença descrita em cada obra.'}</p>
      </div>

      <div>
        <h2>Política de Privacidade (LGPD)</h2>
        <p className="muted">{settings?.policies?.privacy || 'Coletamos apenas os dados estritamente necessários para entrega dos arquivos digitais.'}</p>
      </div>

      <div>
        <h2>Entrega e Reembolso</h2>
        <p className="muted">
          {settings?.policies?.delivery || 'Arquivos digitais liberados após confirmação de pagamento via link seguro.'}{' '}
          {settings?.policies?.refund || ''}
        </p>
      </div>
    </section>
  );
}
