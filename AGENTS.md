# AGENTS.md: Gimbrinhas

App web para restaurantes portugueses: fatura entra por foto, ficheiro ou email; sai despesa, dívida e subidas de preço por artigo.
Decisões e porquês em `docs/decisoes.md`; ordem do trabalho em `docs/roadmap.md`; estado em `docs/HANDOFF.md`.

## Comandos
- `pnpm demo`: app com dados fictícios em memória, sem login. `pnpm dev`: app real com base local em `.data/pg`.
- Antes de cada commit: `pnpm typecheck`, `pnpm lint`, `pnpm test`. Antes de publicar: `pnpm build`.
- Mudou o schema: `pnpm db:generate`. Tabela nova com `org_id`: acrescentar a `TENANT_TABLES` e criar a política RLS numa migração (o teste falha se faltar).

## Regras do código
- `src/domain`: funções puras, sem base de dados. `src/server`: regras e consultas, recebem `tx`. `src/app`: ecrãs e server actions.
- Dados de negócio só através de `run` / `act` (sessão + RLS). Nunca usar `getDb()` numa página ou ação.
- Escritas em faturas e pagamentos só pelas funções de `src/server/invoices.ts`.
- Dinheiro em cêntimos inteiros; conversões só em `src/domain/money.ts`. Datas de negócio são texto `AAAA-MM-DD`.
- Input de fora (formulários, QR, IA, email) valida-se com zod antes de tocar na base de dados.
- Texto da interface em português de Portugal, tratamento por tu, frases curtas. O erro diz o que fazer a seguir.
- Usar os tokens de `globals.css` e os componentes de `src/components/ui`. Telemóvel primeiro (390 px), alvos de 44 px.
- Repositório público: nada de dados reais, conversas, faturas verdadeiras ou segredos.

## Git
Só `main`. Commits pequenos e claros. Não saltar verificações.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
