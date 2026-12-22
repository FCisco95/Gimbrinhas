# Comanda: pesquisa de base

Consultado em 22/12/2026. "Confirmado" = lido em fonte primária, salvo indicação em contrário. Preços e limites mudam: rever antes de decidir.

## Resumo: o que muda nos pressupostos

1. O QR só é exigível em documentos de programas certificados. Faturas manuais ou de tipografia podem não o ter. É preciso um caminho sem QR.
2. O QR não traz nome do fornecedor, linhas, data de vencimento nem estado de pagamento. Dá o cabeçalho e os totais; as dívidas precisam de outra fonte.
3. O plano Hobby da Vercel é só para uso pessoal ou não comercial.
4. A Vercel limita o corpo do pedido a 4,5 MB: fotos de telemóvel têm de ser comprimidas ou enviadas diretamente para o armazenamento.
5. O Postmark não recebe email no plano grátis.
6. Não foi possível confirmar uma exportação CSV das compras no e-Fatura.

## 1. Código QR da AT (Portaria 195/2020, especificação v1.1, outubro de 2020)

**Confirmado.** Fontes:
- [Especificações técnicas, PT (cópia no Internet Archive; o URL original da AT devolveu 404)](https://web.archive.org/web/20250806134217/https://info.portaldasfinancas.gov.pt/pt/apoio_contribuinte/Novas_regras_faturacao/Documents/Especificacoes_Tecnicas_Codigo_QR.pdf)
- [Especificações técnicas, EN (no portal da AT)](https://info.portaldasfinancas.gov.pt/en/tax-information/doing-business/invoicing-and-accounting-systems/qr-code/Documents/qr-code-technical-specifications.pdf)

### Regras de composição

- Cada campo é `código:valor`, sem espaços entre o código, os dois pontos e o valor.
- Separador entre campos: `*`. A ordem é a da tabela.
- Valores monetários em euros, ponto decimal, sempre 2 casas, sem separador de milhares. Outras moedas são convertidas para euros.
- Data: `AAAAMMDD`.
- `+` obrigatório; `++` opcional, mas criado sempre que existir informação. Campos opcionais sem informação são omitidos.
- Tem de existir pelo menos um espaço fiscal e no máximo três (I, J, K). Sem indicação de taxa de IVA: `I1:0`.
- Em `S`, os elementos separam-se por `;` e o `*` é proibido.

### Campos

| Código | Significado | Máx. | Obrig. |
|---|---|---|---|
| A | NIF do emitente (sem prefixo de país) | 9 | + |
| B | NIF do adquirente (consumidor final: 999999990) | 30 | + |
| C | País do adquirente | 12 | + |
| D | Tipo de documento | 2 | + |
| E | Estado do documento | 1 | + |
| F | Data do documento | 8 | + |
| G | Identificação única do documento (ex.: `FT AB2019/0035`, contém espaço) | 60 | + |
| H | ATCUD | 70 | + |
| I1 | Espaço fiscal (PT, PT-AC, PT-MA, país estrangeiro ou 0) | 5 | + |
| I2 | Base isenta de IVA (inclui operações em Imposto do Selo) | 16 | ++ |
| I3 / I4 | Base / IVA à taxa reduzida | 16 | ++ |
| I5 / I6 | Base / IVA à taxa intermédia | 16 | ++ |
| I7 / I8 | Base / IVA à taxa normal | 16 | ++ |
| J1 a J8 | Segundo espaço fiscal, mesma estrutura de I1 a I8 | 5 / 16 | ++ |
| K1 a K8 | Terceiro espaço fiscal, mesma estrutura | 5 / 16 | ++ |
| L | Não sujeito / não tributável em IVA / outras situações (ex.: regime da margem) | 16 | ++ |
| M | Imposto do Selo | 16 | ++ |
| N | Total de impostos (IVA + Selo) | 16 | + |
| O | Total do documento com impostos | 16 | + |
| P | Retenções na fonte | 16 | ++ |
| Q | 4 carateres do hash | 4 | + |
| R | N.º do certificado do programa | 4 | + |
| S | Outras informações (livre; ex.: IBAN ou referência MB) | 65 | ++ |

### Exemplos oficiais

Fatura simplificada (exemplo 5.2):

```
A:123456789*B:999999990*C:PT*D:FS*E:N*F:20190812*G:FS CDVF/12345*H:CDF7T5HD-12345*I1:PT*I7:0.65*I8:0.15*N:0.15*O:0.80*Q:YhGV*R:9999*S:NU;0.80
```

Fatura com três espaços fiscais (exemplo 5.1; quebras de linha do PDF removidas):

```
A:123456789*B:999999990*C:PT*D:FT*E:N*F:20191231*G:FT AB2019/0035*H:CSDF7T5H-0035*I1:PT*I2:12000.00*I3:15000.00*I4:900.00*I5:50000.00*I6:6500.00*I7:80000.00*I8:18400.00*J1:PT-AC*J2:10000.00*J3:25000.56*J4:1000.02*J5:75000.00*J6:6750.00*J7:100000.00*J8:18000.00*K1:PT-MA*K2:5000.00*K3:12500.00*K4:625.00*K5:25000.00*K6:3000.00*K7:40000.00*K8:8800.00*L:100.00*M:25.00*N:64000.02*O:513600.58*P:100.00*Q:kLp0*R:9999*S:TB;PT00000000000000000000000;513500.58
```

Notas de implementação (inferência nossa, não é texto da AT):
- Verificação útil: `O = bases (I2,I3,I5,I7 e equivalentes J/K) + L + N`. Confere no exemplo 5.1.
- Tolerar espaços depois dos dois pontos: alguns exemplos do PDF apresentam-nos.
- `D=NC` subtrai à despesa; `E=A` (anulado) é excluído; duplicados detetam-se por `A` + `G`.
- `B` permite confirmar que a fatura é do restaurante.

### Códigos de tipo e estado (SAF-T, Portaria 302/2016)

**Confirmado** na versão de 2016 ([cópia da Portaria 302/2016](https://web.archive.org/web/2025/https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/legislacao/diplomas_legislativos/Documents/Portaria_302_2016.pdf)); alterações posteriores não verificadas.

| Grupo | Códigos |
|---|---|
| Faturação | FT fatura, FS fatura simplificada, FR fatura-recibo, ND nota de débito, NC nota de crédito |
| Regimes anteriores / setoriais | VD, TV, TD, AA, DA, RP, RE, CS, LD, RA |
| Transporte | GR, GT, GA, GC, GD |
| Conferência e outros | CM, CC, FC, FO, NE, OU, OR, PF |
| Recibos | RC, RG |
| Estado (faturas) | N normal, S autofaturação, A anulado, R resumo, F faturado |

### Obrigatoriedade

**Confirmado (fonte secundária):** QR obrigatório desde 01/01/2022 em programas certificados; ATCUD desde 01/01/2023. Segundo parecer da OCC, documentos pré-impressos em tipografia ou de caixas registadoras não levam QR ([OCC](https://www.occ.pt/index.php/pt-pt/noticias/qr-code-em-faturas-manuais)).

## 2. NIF

**Algoritmo: confirmado** ([python-stdnum](https://github.com/arthurdejong/python-stdnum/blob/master/stdnum/pt/nif.py)). 9 dígitos; `s = 9·d1 + 8·d2 + ... + 2·d8`; dígito de controlo `= (11 - s mod 11) mod 11 mod 10`.

**Primeiros dígitos: não confirmado por completo.** O [DL 14/2013](https://diariodarepublica.pt/dr/detalhe/decreto-lei/14-2013-257001) refere 1 a 4 e o prefixo 45; a [Cegid](https://www.cegid.com/ib/pt/glossario/nif/) refere 1 a 3 (singulares), 5 (coletivas), 9 e casos especiais 45, 70, 71, 72, 74, 75, 77, 79, 98, 99. Recomendação: validar o dígito de controlo e rejeitar apenas o 0 inicial; no máximo, avisar em prefixos invulgares.

## 3. Taxas de IVA 2026

**Confirmado** ([AT, folheto de taxas 2026](https://info.portaldasfinancas.gov.pt/pt/apoio_contribuinte/Folhetos_informativos/Documents/SFP-Taxas-2026.pdf)).

| Taxa | Continente | Açores | Madeira |
|---|---|---|---|
| Reduzida | 6% | 4% | 4% |
| Intermédia | 13% | 9% | 12% |
| Normal | 23% | 16% | 22% |

## 4. CSV do e-Fatura (faturas de fornecedores)

**Não confirmado.** As [FAQ do e-Fatura](https://info.portaldasfinancas.gov.pt/pt/faturas/Pages/faqs.aspx) e as pesquisas feitas não documentam exportação nem colunas para o adquirente. Verificar entrando no portal com um NIF de empresa. Não depender disto no plano.

## 5. Email para webhook

| Serviço | Grátis | Tamanho | Domínio próprio | Estado |
|---|---|---|---|---|
| Cloudflare Email Routing + Workers | Workers: 100 000 pedidos/dia, 10 ms de CPU | 25 MiB por mensagem | Sim, na Cloudflare | Limites confirmados ([routing](https://developers.cloudflare.com/email-routing/limits/), [workers](https://developers.cloudflare.com/workers/platform/limits/)) |
| Resend inbound | 100/dia e 3 000/mês, contando enviados e recebidos | Não confirmado | Não: há subdomínio `<id>.resend.app` | Confirmado ([quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [receção](https://resend.com/docs/dashboard/receiving/introduction)) |
| Postmark inbound | **Não incluído**; a partir do plano Pro (16,50 USD/mês) | Anexos até 35 MB | Não: `hash@inbound.postmarkapp.com` | Confirmado ([preços](https://postmarkapp.com/pricing), [anexos](https://postmarkapp.com/developer/user-guide/inbound/parse-an-email)) |

A Cloudflare avisa que, no plano grátis, processar emails complexos pode exceder o limite de CPU.

## 6. Planos grátis

| Serviço | Limites | Fonte (confirmado) |
|---|---|---|
| Neon | 100 projetos; 100 CU-hora por projeto; 1 GB por projeto (20 GB no total); 5 GB de tráfego; suspende após 5 min sem uso | [planos](https://neon.com/docs/introduction/plans) |
| Supabase | 2 projetos ativos; 500 MB de base de dados; 1 GB de ficheiros (máx. 50 MB cada); 5 GB de tráfego; **pausa após 1 semana sem atividade** | [preços](https://supabase.com/pricing) |
| Vercel Hobby | **Só uso pessoal ou não comercial**; corpo do pedido e da resposta: 4,5 MB (20 MiB em beta pública para pedidos) | [termos](https://vercel.com/legal/terms), [funções](https://vercel.com/docs/functions/limitations) |
| Vercel Blob (Hobby) | 1 GB; ao exceder, acesso bloqueado durante 30 dias | [preços](https://vercel.com/docs/vercel-blob/usage-and-pricing) |
| Cloudflare R2 | 10 GB; 1 M operações classe A e 10 M classe B por mês; saída de dados grátis | [preços](https://developers.cloudflare.com/r2/pricing/) |

## 7. Integração com POS e faturação

| Produto | API pública | O que precisa | Estado |
|---|---|---|---|
| Cegid Vendus | Sim (`/ws/v1.1/`) | Chave de API por utilizador, gerada no backoffice | Confirmado ([documentação](https://www.vendus.pt/ws/v1.1/documents.doc), [ajuda](https://www.vendus.pt/ajuda/implementar-api-vendus/)); plano necessário não confirmado |
| Moloni | Sim (REST, OAuth, JSON) | Conta, Developer ID e API ativada; acesso do cliente depende do plano | Confirmado ([developers](https://www.moloni.pt/dev/)) |
| Zone Soft | Existe portal de integradores com credenciais | Pedir credenciais | Existência confirmada ([portal](https://developer.zonesoft.org/)); condições e endpoints não confirmados |

## 8. O nome "Comanda"

**Não confirmado / em aberto.** Não apareceu nenhum produto português chamado exatamente "Comanda", mas o termo é genérico na restauração e há muitas apps com ele, sobretudo brasileiras ([Saipos Comanda](https://saipos.com/comanda), [Pro Comanda](https://apps.apple.com/us/app/pro-comanda/id6443881699), eComanda, Comanda Ágil). Não foi pesquisada a base de marcas do INPI: fazê-lo antes de investir na marca. Um nome genérico é difícil de registar e de encontrar.

Software de restauração visto em Portugal: Cegid Vendus, WinREST (Grupo PIE), Zone Soft, TechRest, GloriaFood, Odoo.

## 9. Conservação e digitalização

**Confirmado** ([DL 28/2019](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/legislacao/diplomas_legislativos/Documents/Decreto_Lei_28_2019.pdf), texto original; alterações posteriores não verificadas).

- Prazo: **10 anos**, salvo disposição especial (art. 19.º).
- O papel **pode** ser digitalizado e arquivado eletronicamente (art. 23.º, n.º 1), com imagens perfeitas e legíveis, controlos de integridade e deteção de alterações (n.ºs 2 e 3).
- O original só pode ser destruído depois de garantidos esses controlos e, nas compras, após exercida a dedução (se aplicável) e feito o registo contabilístico (n.º 4).
- Exigem-se ainda cópias de segurança em local distinto (art. 27.º), controlos periódicos de legibilidade (art. 25.º), plano de arquivo (art. 26.º) e, fora da UE, autorização prévia da AT para faturas eletrónicas (art. 20.º).
- Faturas recebidas eletronicamente conservam-se em formato eletrónico (art. 28.º).

Consequência para o produto: não prometer "pode deitar o papel fora". Guardar o ficheiro original sem o recomprimir destrutivamente, com hash, e confirmar o processo com o contabilista.
