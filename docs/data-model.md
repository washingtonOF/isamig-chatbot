# IsaMig ChatBot — Modelo de dados de operador único

Uso exclusivo do proprietário. Não haverá cadastro de usuários, empresas ou painel Master. A chave administrativa existente protege a API. Firebase Firestore será acessado exclusivamente pelo servidor.

| Coleção | Campos principais |
|---|---|
| contacts | displayName, channelId, tags, createdAt, updatedAt |
| conversations | contactId, channelId, status, mode, updatedAt |
| conversations/{id}/messages | direction, text, providerMessageId, createdAt, deliveryStatus |
| settings/agent | name, instructions, enabled, updatedAt |
| automations | keyword, reply, enabled |
| knowledge | title, content, updatedAt |
| channels | provider, status, externalId |

## Segurança
- Negar acesso direto de clientes ao Firestore; autenticar toda operação administrativa no servidor.
- Manter credenciais exclusivamente no servidor.
- Deduplicar mensagens e usar timestamps do servidor.
- Separar testes de produção; definir retenção e exclusão antes de receber dados reais.
- Atendimento humano suspende respostas automáticas; mudanças de estado transacionais.

## Estado
Modelo proposto; Firebase não provisionado. Módulo antigo de autorização multiempresa não é utilizado. WhatsApp será integrado após a estrutura.

## Carteira e campanhas do laboratório

O documento `lab/contacts` armazena a carteira de contatos, um vetor opcional `mailings` nos registros legados e uma revisão numérica. Cada mailing contém `id`, `name` e `contactIds`, que referenciam os contatos da mesma carteira. A API grava a carteira e as listas na mesma transação e mantém registros de descadastro. O backup de versão 1 aceita carteiras anteriores e inclui os mailings quando presentes.

A gravação de `lab/campaigns` usa revisão numérica. Campanhas segmentadas armazenam os nomes do mailing e da etiqueta usados na simulação junto com os destinatários, para conservar o contexto histórico após alterações nas listas. O vínculo automático no painel compara o estado local à revisão anterior de cada documento e solicita resolução quando as duas versões divergem.

## Agente híbrido

`settings/agent` mantém nome, personalidade, tom, instruções, ativação, modelo e limites de tokens. As credenciais do provedor permanecem no ambiente do servidor. Backups anteriores continuam compatíveis com os padrões dos novos campos.

`aiUsage/{AAAA-MM}` guarda totais mensais e diários em UTC. Cada total contém tokens de entrada, de saída, reservas pendentes ou sem medição e número de solicitações. As reservas e conciliações são transacionais. As métricas ficam fora do backup do laboratório e o documento não contém mensagens nem credenciais.

O campo opcional `agentState` em cada conversa guarda apenas indicadores booleanos de objetivo e prazo conhecidos, identificação do assistente virtual e temas de qualificação já perguntados. O laboratório independente reinicia seu resumo ao reiniciar a simulação. Conversas e backups anteriores aceitam o campo ausente.
