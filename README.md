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

## WhatsApp Web experimental

A página **Conexões** permite iniciar o pareamento pelo QR Code usando Baileys. No celular, abra **WhatsApp → Configurações → Aparelhos conectados → Conectar aparelho** e leia o QR exibido no painel. A sessão local é gravada em `sessions/whatsapp`, diretório ignorado pelo Git.

Nesta fase, o sistema recebe mensagens individuais, aplica o filtro de conteúdo e o limite de 200 caracteres e exibe as mensagens no painel. O envio é exclusivamente manual, para um número informado pelo operador; não há resposta automática, campanhas ou envio em massa pelo conector. Mensagens de grupos e status são ignoradas. O histórico de mensagens desta primeira fase fica em memória e é limpo quando o processo reinicia.

**Hospedagem:** o serviço atual do Render está no plano gratuito. O sistema de arquivos desse plano não é persistente e o serviço pode suspender após inatividade. Mantenha a página **Conexões** aberta durante os testes (ela consulta o estado periodicamente); uma reinicialização pode exigir novo pareamento. Para manter a conexão e a sessão estáveis continuamente, será necessário posteriormente escolher uma hospedagem com processo sempre ativo e armazenamento persistente.

**Segurança:** use somente o número secundário de testes. A integração usa Baileys, uma biblioteca não oficial, sem vínculo com a Meta/WhatsApp. A versão está fixada em 6.7.22 para incluir a correção de segurança publicada para versões anteriores. Não coloque arquivos da pasta de sessão em commits, backups públicos ou chamados de suporte.

## Validação

Rode `npm test` e `npm audit --omit=dev --audit-level=moderate`. Os testes automatizados usam dados fictícios e executam sem credenciais de produção.

## Agente de inteligência artificial

A aba **Agente de IA** reúne perfil, provedor, consumo e simulador de múltiplos turnos. As automações e respostas diretas da base do Firebase têm prioridade. O simulador também aplica regras locais para descadastro, revisão humana e confirmação de interesse. A opção **Usar apenas automações locais** permite testar sem consultar o provedor. Durante indisponibilidade do Firebase, o painel usa os rascunhos locais correspondentes e os padrões do laboratório.

O Gemini é opcional e começa desativado. Para habilitá-lo, use uma chave de um projeto dedicado do Google AI Studio com **faturamento desativado** e um modelo disponível na sua cota gratuita. Configure `GEMINI_API_KEY` e `AI_FREE_TIER_CONFIRMED=true` exclusivamente no servidor. Esse sinal registra a confirmação do operador. A aplicação não consulta o faturamento do Google. Em seguida, habilite a IA na aba de configuração. A estimativa de US$ 0,00 pressupõe esse plano gratuito. O projeto não provisiona serviços nem altera o faturamento.

O modelo recebe somente o contexto limitado da simulação fictícia, filtrado para excluir padrões de dados sensíveis e instruções manipulativas. Ele devolve uma intenção, referências, evidências de qualificação e uma resposta curta redigida para o turno. O servidor valida o texto e mantém o controle do funil e do encaminhamento, sem ferramentas para executar ações externas. A qualificação registra objetivo e prazo, sem solicitar CPF ou dados bancários e sem aprovação de crédito.

Os limites diário e mensal usam UTC. O Firestore reserva uma estimativa conservadora antes de cada chamada e registra entrada e saída quando há medição do provedor. Falhas sem medição mantêm a reserva no período para evitar gasto repetido. Quando o orçamento se esgota, o provedor falha ou o modo local é selecionado, as regras locais continuam operando.

### Modos e diagnóstico do laboratório

**Automático (híbrido)** dá prioridade a uma automação ou resposta direta da base. **Gemini prioritário** tenta consultar o provedor primeiro, com resposta local quando necessário. **Somente automações locais** não usa o provedor. Ambos os modos com Gemini exigem que **Usar IA na simulação** esteja salvo no Firebase. Descadastro, proteção de dados e encaminhamento local continuam prioritários em todos os modos.

O diagnóstico explica a decisão de cada turno. **Testar conexão com o Gemini** usa uma solicitação técnica fictícia com o modelo salvo e consome a mesma cota. O teste pode ser usado com a IA desativada no perfil e exige a configuração gratuita do servidor, o Firebase e saldo de tokens.

### Respostas conversacionais

Em **Gemini prioritário**, o assistente usa o perfil salvo e redige a resposta sempre que puder atender com segurança. A origem exibida diferencia **Resposta gerada pelo Gemini**, **Resposta local · classificação Gemini** e **Resposta local**. Perguntas sobre valores, aprovação e situação de proposta seguem para uma resposta local segura. Dúvidas de negócio precisam de referência pertinente ou são respondidas com orientação para revisão humana.

Cada conversa mantém um resumo com indicadores de objetivo, prazo, apresentação e perguntas de qualificação. A simulação envia ao Gemini até seis mensagens recentes filtradas, com até 300 caracteres cada, e até três referências da base. O teto de saída é de 512 tokens, cobertos pela reserva transacional. O resumo não guarda dados pessoais.

Saudações e conversas sociais mantêm a etapa atual e não exigem referência. Com uma mensagem vaga, o agente convida o cliente a explicar o que precisa. Um interesse explícito ou uma dúvida substantiva pode abrir a etapa de consulta. O laboratório indica separadamente os motivos de substituição de uma resposta gerada, como referência ausente, repetição, pergunta prematura, segurança ou sugestão indevida de encaminhamento.
