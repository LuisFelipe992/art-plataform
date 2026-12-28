# Especificação de Storage, Validação de Arquivos e Workers Assíncronos

**Versão:** 1.0.0  
**Data:** 28/12/2026  
**Status:** Revisão 2 Sprint 0

---

## 1. Buckets e Políticas de Acesso

| Bucket | Visibilidade | Conteúdo | Quem lê | Quem grava |
|---|---|---|---|---|
| `store-assets` | Público | Logos e banners | Público | `owner` via Edge Function (`{store_id}/...`) |
| `product-previews` | Público | Thumbnails e prévias com marca d'água | Público | **Exclusivo `service_role` / Worker** |
| `product-originals` | **Privado** | Artes originais à venda | Edge Function (Signed URL 60s) | `owner` via Signed Upload URL + validação |
| `commission-references` | **Privado** | Anexos de briefing do cliente | `customer` dono / `owner` (Signed URL) | `customer` via Signed Upload URL + validação |
| `commission-deliverables` | **Privado** | Entregas finais de encomenda | Edge Function (Signed URL 60s) | `owner` via Signed Upload URL + validação |

---

## 2. Validação de Arquivos por Conteúdo Real (Magic Bytes)

Nunca confiar na extensão do arquivo ou no header `Content-Type` enviado pelo browser. Todo upload passa por verificação server-side dos **primeiros bytes (magic bytes)**:

| Contexto | Formatos Permitidos | Magic Bytes / Regras | Tamanho Máx. Sugerido (MVP) |
|---|---|---|---|
| `store-assets` | `PNG`, `JPEG`, `WEBP` | **SVG bloqueado** (risco de Stored XSS); bloquear HTML/JS/executáveis | 5 MB |
| `product-originals` | `PNG`, `JPEG`, `WEBP`, `PDF`, `ZIP` *(ver regras de ZIP na seção 2.1)* | Validar header real + calcular SHA-256 (`checksum`) | 100 MB (a confirmar em `OPEN_QUESTIONS`) |
| `commission-references` | `PNG`, `JPEG`, `WEBP`, `PDF` | Validar magic bytes; rejeitar scripts/executáveis | 10 MB por anexo |
| `commission-deliverables` | `PNG`, `JPEG`, `WEBP`, `PDF`, `ZIP` | Validar magic bytes + SHA-256 | 100 MB |

Se o conteúdo real divergir do MIME declarado, o arquivo é marcado como `rejected`, removido do bucket e o evento é registrado em `audit_logs`.

### 2.1 Riscos de Arquivos ZIP e Anexos + Versionamento Imutável
- **Riscos de ZIP e Anexos:**
  - *Zip Bomb (Decompression Bomb):* Nunca descompactar ZIPs arbitrariamente em Edge Functions com memória limitada. Quando aceito como entrega empacotada pelo lojista, validar magic bytes (`PK\x03\x04`), tamanho máximo do arquivo e, se houver inspeção de manifesto central, rejeitar entradas com path traversal (`../`), links simbólicos ou extensões executáveis (`.exe`, `.bat`, `.sh`, `.js`, `.html`, `.svg`).
  - *Anexos de clientes (`commission-references`):* Não aceitar ZIPs em anexos de briefing no MVP (apenas `PNG`, `JPEG`, `WEBP`, `PDF`), reduzindo superfície de ataque para o artista ao abrir referências.
- **Imutabilidade de Versões em Produtos e Kits:**
  - Substituir o arquivo de um produto **nunca** sobrescreve o `storage_path` existente: cria uma nova linha em `product_files` com `version = anterior + 1` e novo `storage_path`, marcando a versão anterior como `status = 'archived'` (sem apagar o objeto privado enquanto houver pedidos históricos).
  - Nos **kits (bundles)**, `order_items.metadata_snapshot.bundle_items_snapshot` congela `{ product_id, product_file_id, version, checksum }` no momento da compra, garantindo que substituições futuras nunca alterem entregas de pedidos anteriores.

---

## 3. Autenticação e Isolamento dos Workers Assíncronos

- **Execução:** Workers (Edge Functions agendadas ou worker externo dedicado para imagens pesadas) autenticam-se com credencial de serviço dedicada, **nunca** exposta ao frontend.
- **Consumo de Fila (`background_jobs`):**
  - Query atômica com `SELECT ... FROM background_jobs WHERE status = 'pending' AND run_at <= now() AND (locked_until IS NULL OR locked_until < now()) ORDER BY run_at ASC LIMIT 5 FOR UPDATE SKIP LOCKED`.
  - Atualiza `status = 'running'`, `locked_until = now() + interval '5 minutes'`, `locked_by = worker_id`.
- **Isolamento por Tenant:** Todo job carrega `store_id` e valida que o arquivo/produto pertence ao mesmo `store_id` antes de gravar em `product-previews/{store_id}/{product_id}/...`.

---

## 4. Retry, Idempotência e Falhas Permanentes (`dead_letter`)

- **Idempotência:** `background_jobs.idempotency_key` (`UNIQUE`) impede enfileiramento duplicado (ex.: `watermark:<product_file_id>:v<version>`).
- **Política de Retry:** Backoff exponencial em caso de falha transitória (`run_at = now() + (2 ^ attempts) * interval '30 seconds'`), até `max_attempts` (padrão `5`).
- **Falha Permanente (`dead_letter`):** Ao atingir `attempts >= max_attempts`, `status = 'dead_letter'`, `last_error` é registrado e `product_media.processing_status = 'failed'`. O produto **não** é publicado (`status` permanece `draft`/`processing`) e o painel do lojista exibe alerta para reenvio manual.

---

## 5. Comportamento de URLs Assinadas Após Revogação

1. **Emissão:** `consume_download_grant()` valida e incrementa `download_count` atomicamente no PostgreSQL antes de solicitar a Signed URL ao Storage.
2. **TTL Curto (60 segundos):** A Signed URL gerada expira em **60 segundos**.
3. **Revogação (Reembolso / Chargeback / Manual):**
   - Ao definir `download_grants.revoked_at = now()`, **qualquer nova tentativa de download é bloqueada imediatamente** (`403 Forbidden`).
   - *Limitação conhecida e aceita:* Uma Signed URL já emitida nos últimos 60 segundos continua válida no gateway do Storage até completar seu TTL de 60s. O TTL curto reduz essa janela residual ao mínimo operacional sem exigir proxy de streaming pesado no MVP.
