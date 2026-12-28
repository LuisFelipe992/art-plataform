# Checklist de Produção e Go-Live

**Versão:** 1.0.0  
**Data:** 28/12/2026  

## 1. Segurança, RLS e Storage
- [x] `ENABLE ROW LEVEL SECURITY` ativo em 100% das tabelas do schema `public` (migrations `0001`–`0010`).
- [x] `payment_connection_secrets` isolada com zero políticas para `anon`/`authenticated`.
- [x] Views públicas (`public_storefront_settings`, `public_storefront_themes`) sem `draft_config`.
- [x] Buckets privados (`product-originals`, `commission-references`, `commission-deliverables`) sem leitura pública direta.
- [x] `product-previews` com escrita restrita ao `service_role` e leitura pública para a vitrine.
- [x] `store-assets` bloqueia `.svg`.

## 2. Pendências Externas Antes do Deploy em Produção
- [ ] Escolher gateway de pagamento (`Asaas`, `Mercado Pago` ou `Efí`) e configurar credenciais reais no Supabase Vault de produção.
- [ ] Escolher provedor de e-mail transacional (ex.: Resend/Postmark/SES) e configurar SPF/DKIM/DMARC.
- [ ] Definir provedor e consentimento LGPD de WhatsApp (ou manter desativado no piloto).
- [ ] Escolher hosting estático final (Vercel ou Cloudflare Pages) com HTTPS e variáveis `VITE_SUPABASE_*` de produção.
- [ ] Revisar termos de uso, política de privacidade (LGPD) e política fiscal da loja piloto.
