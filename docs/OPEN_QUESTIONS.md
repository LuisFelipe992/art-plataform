# Questões em Aberto (Bloqueadores de Decisão)

**Versão:** 1.0.0  
**Data:** 28/12/2026  

Apenas questões que bloqueiam escolhas arquiteturais, contratuais ou de implementação nas próximas sprints.

---

## 1. Bloqueadores para Sprint 3–4 (Pagamentos, Mídia e Checkout)

1. **Gateway de Pagamento e Modelo de Recebimento (`D-004` / `RN-014`):**
   - Qual provedor será adotado no piloto: **Asaas**, **Mercado Pago** ou **Efí**?
   - **Critério de decisão:** Para o piloto (1 loja), a loja usará sua própria conta/API Key armazenada no Vault (`payment_connections`)? Quando houver 2+ lojas, cada loja conectará sua própria conta (OAuth/BYO key) ou haverá subcontas?
   - *Nota:* Não é possível implementar o adaptador concreto nem os testes de webhook sem essa definição.

2. **Processamento de Imagens e Limite de Arquivos:**
   - Qual será o tamanho máximo aceito para upload de artes originais (ex.: 20 MB, 50 MB, 200 MB) e quais formatos exatos (PNG, JPG, PSD, AI, PDF, ZIP)?
   - Se os originais forem muito grandes ou formatos vetoriais/proprietários (PSD/AI), o lojista fará upload de uma imagem base separada para gerar a prévia, ou o backend precisará de um worker dedicado fora das Supabase Edge Functions?

3. **Provedor de E-mail Transacional:**
   - Qual provedor será usado para envio de confirmação de pedido, link de acesso convidado e entrega de encomendas (ex.: Resend, Postmark, Amazon SES)? Há domínio próprio já configurado para SPF/DKIM/DMARC?

---

## 2. Bloqueadores para Sprint 5–6 (Encomendas, Comunicação e Lançamento)

4. **Política de Sinal e Saldo em Encomendas:**
   - O percentual de sinal padrão será livre por serviço/orçamento (ex.: 50% sinal + 50% na aprovação) ou fixo?
   - Em caso de cancelamento pelo cliente durante a produção, qual a regra de reembolso do sinal? (Impacta textos legais e fluxo de refund).

5. **WhatsApp Business:**
   - O canal de WhatsApp entrará no MVP da loja piloto ou ficará para a fase pós-piloto? Caso entre no MVP, qual provedor oficial será contratado?

6. **Hosting do Frontend:**
   - Preferência entre **Vercel** ou **Cloudflare Pages** para hospedar o app React/Vite?

7. **Política Fiscal e Termos Legais:**
   - Quem será o controlador de dados na LGPD (plataforma ou cada loja) e como será tratada a emissão de nota fiscal (fora da plataforma no MVP)?
