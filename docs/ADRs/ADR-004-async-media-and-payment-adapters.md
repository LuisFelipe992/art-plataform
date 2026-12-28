# ADR-004: Adaptadores de Integração e Processamento Assíncrono de Mídia

**Status:** Proposta (Sprint 0)  
**Data:** 28/12/2026  

## Contexto
O gateway de pagamento, o provedor de e-mail e o canal WhatsApp ainda não foram escolhidos. Além disso, Supabase Edge Functions possuem limites de CPU, memória e timeout que inviabilizam processamento pesado síncrono de imagens/marca d'água durante o upload.

## Decisão
1. Definir portas/interfaces de domínio (`PaymentProvider`, `EmailProvider`, `WhatsAppProvider`, `ImageProcessor`) desacopladas da camada de aplicação.
2. Criar tabela `background_jobs` para enfileirar processamento de marca d'água, thumbnails, expiração de reservas de cupom e notificações assíncronas com política de retry e idempotência.
3. Para kits (bundles) no MVP, entregar os arquivos individuais dos produtos componentes em vez de gerar arquivos ZIP dinâmicos no servidor.

## Alternativas Consideradas
- Processar marca d'água e ZIP síncronos no endpoint de upload/download: rejeitado por risco de timeout e OOM.

## Consequências
- **Positivas:** troca de fornecedores sem refatorar domínio e resiliência a falhas temporárias de rede/API.
- **Negativas:** produtos recém-enviados ficam em estado `processing` até o job gerar a prévia antes da publicação.
