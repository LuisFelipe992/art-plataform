# Design System e experiência

## 1. Direção visual
Criativa, artística e expressiva, sem sacrificar clareza comercial. Cada loja terá identidade própria, enquanto navegação, acessibilidade e componentes-base preservam a linguagem discreta da plataforma.

## 2. Princípios
- Arte é protagonista: imagens grandes e espaço visual.
- Tipografia expressiva para títulos, altamente legível para corpo.
- Cores customizáveis dentro de limites de contraste.
- Animações discretas e respeitosas a `prefers-reduced-motion`.
- Mobile-first.
- Hierarquia clara entre loja, checkout e painel.
- Não depender apenas de cor para comunicar estado.

## 3. Tokens por loja
- `color.primary`
- `color.secondary`
- `color.accent`
- `color.background`
- `color.surface`
- `color.text`
- `color.muted`
- `font.heading`
- `font.body`
- `radius.scale`
- `button.style`
- `logo`, `favicon`

Não permitir CSS/HTML arbitrário no editor. Sanitizar conteúdo rico e validar URLs de mídia.

## 4. Telas públicas
- Home com hero/banner, destaques, categorias e coleções.
- Catálogo com filtros e busca.
- Detalhe de arte com galeria, descrição, licença, preço e CTA.
- Página de kits.
- Página de serviços personalizados.
- Formulário de briefing.
- Carrinho de produtos digitais.
- Checkout convidado.
- Páginas de status do pedido.
- Termos, privacidade, entrega e contato.

## 5. Painel
- Visão geral.
- Produtos e kits.
- Categorias/coleções.
- Encomendas e orçamentos.
- Pedidos e pagamentos.
- Clientes.
- Cupons.
- Avaliações.
- Analytics.
- Personalização com preview.
- Integrações e configurações.
- Membros/permissões (fase posterior).

## 6. Responsividade e acessibilidade
- Navegação por teclado.
- Foco visível.
- Labels e mensagens de erro associadas.
- Contraste WCAG AA como meta.
- Alvos de toque confortáveis.
- Imagens responsivas e lazy loading.
- Evitar layout shift.
- Testar larguras pequenas e zoom de 200%.

## 7. Estados de interface
Cada fluxo deve possuir loading, vazio, erro, sucesso, indisponível e confirmação. Ações destrutivas exigem confirmação. Formulários preservam dados quando possível.
