# Roadmap

Uma fase só começa quando a anterior é usada a sério.

## 1. Núcleo financeiro (em curso)
Faturas, dívida, preços por artigo, recorrentes, exportação.
**Passa quando:** um restaurante regista um mês inteiro de faturas reais e a revisão demora menos de 30 segundos por fatura.

- [ ] Medir a leitura com 20 faturas reais de fornecedores diferentes (QR lido, linhas certas, tempo de revisão)
- [ ] Base de dados e alojamento de produção
- [ ] Cópias de segurança e teste de reposição
- [ ] Recuperação de palavra-passe
- [ ] Ligar o email de faturas
- [ ] Convidar uma segunda pessoa (sócio, contabilista só de leitura)

## 2. Food cost e vendas
Fichas técnicas com os artigos já comprados, custo e margem por prato, análise do menu.
**Depende de:** saber que POS é usado. Vendus e Moloni têm API pública; Zone Soft pede credenciais.

## 3. Conciliação bancária
Importar o extrato e cruzar com as faturas por valor, data e fornecedor.

## 4. Equipa e HACCP
Turnos, ponto, checklists e temperaturas. Regras laborais e dados pessoais: rever com quem perceba antes de construir.

## 5. Menu digital
QR por mesa, alergénios, o que os clientes veem. Usa os pratos da fase 2.

## Ideias por validar
- Exportação de compras do e-Fatura para descobrir faturas em falta (não confirmado que exista)
- Vários estabelecimentos numa conta (o modelo de dados já o permite, os ecrãs não)
