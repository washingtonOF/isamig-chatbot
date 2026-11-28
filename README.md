# IsaMig ChatBot

Painel de atendimento e campanhas simuladas para um único operador. Use dados fictícios no laboratório.

## Executar localmente

1. Use Node.js 22 ou superior e rode `npm ci`.
2. Copie `.env.example` para `.env` e configure um `ADMIN_TOKEN` aleatório com pelo menos 32 caracteres.
3. Rode `npm start` e acesse `http://127.0.0.1:3000`. Use HTTPS para acesso remoto.

Para sincronizar a carteira, os mailings e as campanhas, configure `FIREBASE_PROJECT_ID` e `FIREBASE_SERVICE_ACCOUNT_JSON` no ambiente do servidor. Trate os valores como segredos. O blueprint do Render continua no plano gratuito e o acesso ao Firestore passa pela API autenticada.

## Importar e segmentar

- Em **Mailing**, crie uma lista ou selecione uma existente. Valide um CSV UTF-8 separado por vírgula ou ponto e vírgula, ou um Excel `.xlsx` com os dados na primeira aba. Os arquivos têm limite de 500 KB e 5.000 linhas.
- Use as colunas `nome`, `telefone`, `autorizacao` e `data_autorizacao`. Declare autorização com `sim` e use uma data no formato `AAAA-MM-DD` ou uma célula de data do Excel.
- Revise a prévia antes de salvar. O telefone brasileiro normalizado identifica duplicados. Um contato cadastrado pode integrar mais de um mailing com o mesmo cadastro. O limite é de 100 contatos na carteira e 30 mailings.
- Em **Campanhas** ou **Mailing**, combine mailing e etiqueta, escolha contatos elegíveis e revise a personalização com `{nome}`. O histórico registra a simulação.
- Após a autenticação, a carteira, os mailings e as campanhas são sincronizados quando o Firebase está configurado. Em divergência entre alterações locais e remotas, o painel preserva a versão local e oferece resolução explícita.

A configuração mantém os canais em modo de simulação. Backups JSON podem ser exportados, inspecionados e consultados em prévia somente leitura.

## Validação

Rode `npm test` e `npm audit --omit=dev --audit-level=moderate`. Os testes automatizados usam dados fictícios e executam sem credenciais de produção.
