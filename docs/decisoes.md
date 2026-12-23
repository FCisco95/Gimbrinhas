# Decisões

Cada uma diz o que se escolheu, porquê e o que faria mudar de ideias.

## 1. Começar pelo núcleo financeiro
O maior ganho é passar de registar despesas por fornecedor para as ter por artigo, sem trabalho manual. RH, HACCP e menu digital são produtos à parte e ficam para depois de este ser usado todos os dias.

## 2. O QR fiscal primeiro, a IA depois
As faturas de programas certificados trazem um QR com NIF, número, data, IVA e total. É exato e grátis. A IA só é precisa para as linhas, que o QR não traz. Quando os dois discordam, ganha o QR e a pessoa é avisada.

## 3. Nada conta sem confirmação humana
Uma fatura lida entra "por rever". Só depois de confirmada conta para dívida, despesa e preços. A leitura pode errar; as contas não.

## 4. Postgres sem fornecedor preso
Em local corre PGlite, que é Postgres dentro do processo: qualquer pessoa arranca o projeto sem criar contas. Em produção serve qualquer Postgres por `DATABASE_URL`. Sugestão: Neon, porque o plano grátis não fica em pausa até alguém o reativar, como o do Supabase ao fim de uma semana parado.

## 5. Isolamento na base de dados
Toda a leitura e escrita corre com um papel sem privilégios, com RLS forçada e a organização fixada por transação. As chaves estrangeiras incluem a organização. Um erro no código da app não mostra dados de outro restaurante.

## 6. Alojamento
A demonstração pública é não comercial e pode viver no plano Hobby da Vercel. O uso diário por um restaurante é comercial: pede Vercel Pro ou outro alojamento (a app é um servidor Next.js normal). Por decidir antes de entrarem dados reais.

A demonstração não tem base de dados: cada instância cria a mesma cópia em memória, por isso é só de consulta. Guardar em memória foi testado e falhava, porque a Vercel responde a partir de várias instâncias. Com `DATABASE_URL` passa a gravar.

## 7. Ficheiros na base de dados, por agora
Menos um serviço para configurar, a mesma RLS e uma só cópia de segurança. A cerca de 300 KB por fatura, 1 GB dá para umas 3000. Mudar para armazenamento de objetos quando passar de 500 MB.

## 8. Modelo de IA: Claude Haiku 5.5
Extração de alto volume em que o erro se vê na revisão. Sobe-se de modelo com `EXTRACTION_MODEL` se as correções forem muitas. Falta medir com faturas reais.

## 9. Preço real é a média ponderada
O custo de um artigo é o que se pagou a dividir pela quantidade, não a média dos preços. A subida compara-se com a compra anterior do mesmo artigo ao mesmo fornecedor. Notas de crédito e ofertas não são preços.

## 10. Não prometer o fim do papel
A lei (DL 28/2019) só deixa destruir o original com condições. A app guarda o ficheiro tal como entrou e o seu hash; o que se deita fora decide-se com o contabilista.

## 11. Licença AGPL-3.0
Código aberto agora, sem deixar que alguém o venda como serviço fechado. Os autores podem mudar de licença mais tarde.

## 12. Aspeto: a marca do restaurante

Verde-garrafa e creme do logótipo, linho por baixo do papel, títulos em Kalnia e texto em Jost, como no site do restaurante. Dourado quer dizer "à espera de alguém" e a cor de vinho fica só para dinheiro a perder. O logótipo não se altera; o ícone usa o "g" dele dentro da cápsula da montra.

## 13. Teste guiado: ler o QR no aparelho

A demonstração é pública, por isso continua a não receber faturas verdadeiras. No teste, o QR é lido no browser: nada é enviado nem guardado, e o resumo leva só contagens e as respostas às tarefas. A leitura do servidor insiste mais, com tratamento de imagem.
