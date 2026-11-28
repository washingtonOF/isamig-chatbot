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
