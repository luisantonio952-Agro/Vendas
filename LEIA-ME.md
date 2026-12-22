# Vendas Allterra (app pessoal)

PWA offline para lançar vendas e acompanhar o budget 2027. Versão 2.0: visual novo, página do parceiro, modo noturno e baixa pela planilha do BI.

- Tecnologia: Preact + TypeScript + Vite, banco local Dexie (IndexedDB), SheetJS para ler Excel, service worker (vite-plugin-pwa).
- **Nenhum dado de empresa no código**: o app começa vazio. Budget e parceiros entram pela tela "Carregar planilha de budget".
- Rodar: `npm install` e depois `npm run dev`. Gerar a versão final: `npm run build`.
- A pasta `tests/` fica fora do repositório público (usa nomes reais de parceiros).
