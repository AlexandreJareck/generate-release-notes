# 🚀 Release Notes Generator
 
Ferramenta para geração automática de Release Notes a partir de Work Items do Azure DevOps, utilizando IA (Anthropic Claude ou Google Gemini).
 
---
 
## Como funciona
 
```
Release no Azure DevOps
        ↓
Busca Work Items linkados via API
        ↓
Envia para o modelo de IA escolhido
        ↓
Gera Release Note em markdown e salva localmente
```
 
---
 
## Pré-requisitos
 
- Node.js v18+
- Conta no [Azure DevOps](https://dev.azure.com) (gratuita)
- Chave de API do [Google AI Studio](https://aistudio.google.com) ou [Anthropic](https://console.anthropic.com)
---
 
## Instalação
 
```bash
# Clone ou baixe o projeto
git clone <seu-repo>
cd release-notes-generator
 
# Nenhuma dependência externa necessária — Node puro
```
 
---
 
## Configuração
 
Renomeie o arquivo `.env.example` para `.env` e preencha as variáveis:
 
```env
# Azure DevOps
AZURE_ORG=sua-organizacao
AZURE_PROJECT=Nome do Projeto
AZURE_RELEASE_ID=1
AZURE_PAT=seu_personal_access_token
 
# Versão da release
RELEASE_VERSION=v1.0.0
 
# Provedor de IA: anthropic | gemini
AI_PROVIDER=gemini
 
# Chaves (preencha apenas a do provedor escolhido)
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=sua_google_key
```
 
### Como gerar o PAT Token (Azure DevOps)
 
1. Acesse `https://dev.azure.com/{sua-org}/_usersSettings/tokens`
2. Clique em **New Token**
3. Defina as permissões: **Work Items (Read)** + **Build (Read)**
4. Copie o token gerado — ele só é exibido uma vez
---
 
## Uso
 
```bash
node release-notes.mjs
```
 
O arquivo gerado será salvo na mesma pasta com o nome:
 
```
release-notes-v1.0.0-release1.md
```
 
---
 
## Estrutura do projeto
 
```
.
├── release-notes.mjs   # Script principal
├── .env                # Variáveis de ambiente (não sobe para o Git)
├── .env.example        # Modelo de configuração
├── .gitignore
└── README.md
```
 
---
 
## Provedores de IA suportados
 
| Provedor | Variável | Modelo utilizado |
|---|---|---|
| Google Gemini | `AI_PROVIDER=gemini` | gemini-2.5-flash |
| Anthropic Claude | `AI_PROVIDER=anthropic` | claude-sonnet-4-20250514 |
 
---
 
## Exemplo de saída
 
```markdown
## Release Notes — v1.0.0
**Data:** 10/05/2026
 
### Novidades
- **#1 Autenticação via JWT** — Login com email e senha retornando token válido por 24h.
 
### Correções
- **#2 Erro 500 no filtro de categoria** — Corrigida falha ao chamar GET /products com parâmetro vazio.
 
### Melhorias Técnicas
- **#3 Paginação em /orders** — Adicionados parâmetros page e limit com ordenação por data.
```
 
---
 
## Observações
 
- O arquivo `.env` nunca deve ser commitado no repositório
- Os Work Items precisam estar linkados à Release no Azure DevOps para serem encontrados
- Commits devem referenciar Work Items com `#ID` na mensagem para o link ser criado automaticamente