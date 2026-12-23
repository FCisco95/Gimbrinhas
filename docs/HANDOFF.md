# Handoff (23/12/2026)

## Estado
- A app chama-se Gimbrinhas desde 23/12/2026. O nome antigo, "comanda", fica nos identificadores internos (papel `comanda_app`, `COMANDA_DEMO`, cookie, pasta local, projeto e endereço na Vercel): mudá-los não traz nada a quem usa.
- Núcleo financeiro construído: entrada (foto, ficheiro, email), QR da AT, revisão, duplicados, dívida, preços por artigo, recorrentes, ZIP, login.
- Demonstração: https://gimbrinhas-app.vercel.app. Só de consulta, dados inventados, sem base de dados. `pnpm demo` em local deixa gravar.
- Cada push para `main` publica a demonstração (Vercel ligada ao GitHub).
- Revisão independente de segurança e dinheiro feita; o que foi provado está corrigido e com teste.

- Teste guiado em `/testar` (só na demonstração): cinco tarefas com a barra amarela, leitura do QR das faturas de quem testa no próprio aparelho, resultado por mensagem. Tarefas e resumo em `src/domain/guided-test.ts`.
- Marca do restaurante: logótipo em `public/marca`, cores e letra em `src/app/globals.css`. Dá para adicionar ao ecrã principal do telemóvel.

## Por provar
- Leitura das linhas pelo Claude: só testada com respostas simuladas, falta `ANTHROPIC_API_KEY`.
- Email pelo Resend: feito pela documentação e com testes, nunca recebeu um email verdadeiro.
- Fotografias verdadeiras de faturas, câmara de telemóvel, Safari.
- Postgres alojado: o driver e as migrações passam contra o PGlite por rede, não contra um servidor Neon ou Supabase.
- Primeira visita à demonstração depois de parada: cerca de 7 s; num teste com três visitas ao mesmo tempo, uma bloqueou mais de 20 s.

## Próximo passo
Juntar 20 faturas reais, correr em local com `pnpm dev` e uma chave da API, e medir: QR lido, linhas certas, segundos de revisão. Não guardar as faturas no repositório.

## Bloqueios (decisões do dono)
- Alojamento e base de dados de produção (o plano grátis da Vercel não permite uso comercial).
- Chave da API e quem a paga.

## Limites conhecidos
- Sem recuperação de palavra-passe nem segunda pessoa na mesma conta.
- Anexos de email acima de 4 MB são ignorados sem aviso.
- Dois registos no mesmo instante, em servidores diferentes, podiam passar os dois; ficariam em restaurantes separados.
