# Comanda

Fotografa a fatura do fornecedor. A Comanda diz-te quanto gastas, o que deves e que preços subiram, artigo a artigo.

Feita para restaurantes portugueses. Em desenvolvimento: serve para experimentar, ainda não para gerir um negócio.

## Experimentar

[Ver a demonstração](https://comanda-rouge.vercel.app): dados inventados, só de consulta.

Para mexer a sério, corre no teu computador.
Precisas de Node 24 e pnpm. Não precisas de contas nem de chaves.

```sh
pnpm install
pnpm demo      # dados fictícios em memória, sem login
pnpm dev       # app a sério, base de dados local em .data/pg
```

## O que faz

- **Entrada de faturas** por fotografia, ficheiro ou email.
- **Leitura pelo QR fiscal**: NIF do fornecedor, número, data, IVA e total vêm do código que a lei obriga a imprimir. Sem IA e sem adivinhar.
- **Linhas por IA** (opcional): lê os artigos, e tu confirmas antes de contar.
- **Memória**: depois de dizeres uma vez que `TOMATE RAMA CX` são 6 kg de tomate, nunca mais pergunta.
- **Subidas de preço** por kg, litro ou unidade, mesmo quando a embalagem muda.
- **Duplicados** apanhados antes de pagares duas vezes.
- **Dívida** por fornecedor, com pagamentos e notas de crédito.
- **Despesas recorrentes**, orçamentos por categoria, argumentos para negociar e ZIP para o contabilista.

## Como está feita

Next.js, TypeScript, Postgres (PGlite em local), Drizzle, Better Auth e Tailwind. Cada organização está isolada por Row Level Security na própria base de dados.

- [Decisões e porquês](docs/decisoes.md)
- [Roadmap](docs/roadmap.md)
- [Pesquisa: QR da AT, limites grátis, POS](docs/pesquisa.md)
- [Regras para quem contribui, pessoas ou agentes](AGENTS.md)

## Pôr em produção

1. Cria uma base Postgres e define `DATABASE_URL`, `BETTER_AUTH_SECRET` e `BETTER_AUTH_URL` (ver `.env.example`).
2. `pnpm db:migrate`
3. `pnpm build && pnpm start`, ou publica num serviço que corra Next.js.
4. Cria a primeira conta. O registo fecha-se a seguir.

O plano grátis da Vercel não permite uso comercial. Ver [decisão 6](docs/decisoes.md).

## Licença

AGPL-3.0. Podes usar e alterar; se ofereceres a app como serviço, tens de partilhar as alterações.
