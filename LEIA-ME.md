# Vendas Allterra (app pessoal)

PWA offline para lançar vendas e acompanhar o budget 2027. Etapa 1: base, cadastros, lançamento e lista de vendas.

- Tecnologia: Preact + TypeScript + Vite, banco local Dexie (IndexedDB), SheetJS para ler Excel, service worker (vite-plugin-pwa).
- **Nenhum dado de empresa no código**: o app começa vazio. Budget e parceiros entram pela tela "Carregar planilha de budget".
- Rodar: `npm install` e depois `npm run dev`. Gerar a versão final: `npm run build`.
- A pasta `tests/` fica fora do repositório público (usa nomes reais de parceiros).
