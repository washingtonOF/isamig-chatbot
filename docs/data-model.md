# IsaMig ChatBot — Modelo de dados proposto

Firebase Firestore, acesso inicialmente exclusivo pelo backend autenticado. Nenhum dado real durante o desenvolvimento.

| Coleção | Campos principais |
|---|---|
| workspaces | name, createdAt |
| workspaces/{id}/members | uid, role |
| workspaces/{id}/contacts | displayName, channelId, tags, createdAt, updatedAt |
| workspaces/{id}/conversations | contactId, channelId, status, mode, assignedTo, updatedAt |
| workspaces/{id}/conversations/{id}/messages | direction, text, providerMessageId, createdAt, deliveryStatus |
| workspaces/{id}/agents | name, instructions, enabled, updatedAt |
| workspaces/{id}/automations | name, trigger, actions, enabled |
| workspaces/{id}/knowledge | title, content, updatedAt |
| workspaces/{id}/channels | provider, status, externalId |

## Segurança
- Validar associação ao workspace em todas as operações; negar acesso por padrão.
- Credenciais de provedores somente no servidor, nunca nos documentos acessíveis pelo cliente.
- Deduplicar mensagens por identificador do provedor; usar timestamps do servidor.
- Separar dados fictícios de produção; definir retenção e exclusão antes de receber dados reais.
- Atendimento humano suspende respostas automáticas; alterações de estado devem ser transacionais.

## Estado
Especificação inicial. Firebase ainda não provisionado, regras e persistência ainda não implementadas. Integrações externas serão testadas posteriormente.
