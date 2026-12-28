# ADR-003: Guest Checkout Seguro e Autorização de Downloads por Grants

**Status:** Proposta (Sprint 0)  
**Data:** 28/12/2026  

## Contexto
O checkout de produtos digitais deve funcionar sem cadastro prévio (`RF-022`, `RF-027`), mas os arquivos originais são privados (`RN-004`) e só podem ser baixados após confirmação server-to-server do pagamento (`RN-005`).

## Decisão
1. **Guest Access Token:** na criação do pedido convidado, gerar token criptográfico aleatório (256 bits), armazenar apenas seu hash SHA-256 em `orders.guest_access_token_hash` com expiração, nunca usando `order_number` como segredo.
2. **Vinculação Posterior:** o vínculo de um `customer` convidado a um `auth.users` só ocorre após prova de posse do e-mail via Supabase Auth (OTP/Magic Link).
3. **Download Grants:** após confirmação do pagamento, emitir registros em `download_grants` (com `expires_at` e `max_downloads`). O download passa por Edge Function que valida grant, pedido pago e limite, incrementa `download_count` atomicamente, grava `download_logs` e retorna Signed URL de curta duração (60s).

## Alternativas Consideradas
- Expor Signed URL longa no e-mail de confirmação: rejeitado por impossibilitar revogação (reembolso) e controle de limite de downloads.

## Consequências
- **Positivas:** controle total de revogação, auditoria de downloads e proteção contra enumeração/IDOR.
- **Negativas:** exige Edge Function dedicada no fluxo de download e tela de consulta por link seguro.
