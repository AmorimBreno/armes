---
name: guia-infraestrutura-minima
description: Como escolher o menor nível de infraestrutura que resolve a v1 do produto.
---
# Guia de infraestrutura do produto (bancada Produto — DESC-16b)

Escolha sempre o menor nível de infraestrutura que resolve a v1 do produto. Subir de nível depois é possível; descer depois custa caro.
Assim que o usuário confirmar o nível (ou quando a escolha ficar clara na F3), chame `definir_infraestrutura` com `nivel`, `por_que` e `bancadas_necessarias`. Bancadas desnecessárias saem do caminho automático e ficam marcadas como não aplicáveis.

## Nível 1 — Local (uma pessoa)
**Para**: ferramentas pessoais, utilitários, leitores e editores de arquivos do próprio usuário.
- Sem servidor e sem contas. Roda no navegador, desktop ou aparelho local.
- Dados locais (IndexedDB/OPFS, SQLite ou arquivos locais). Exportar/importar é o backup.
- Bancadas técnicas necessárias: geralmente apenas `front-end` (ou bancadas de hardware, se for projeto físico).

## Nível 2 — Pequena equipe (algumas pessoas, com contas)
**Para**: ferramentas internas, pequenos times, clientes de um negócio.
- Login simples e papéis básicos (admin, membro).
- API REST + banco gerenciado; anexos em armazenamento de objetos.
- Bancadas técnicas necessárias: `front-end`, `api`, `banco-de-dados` (e `publicacao` se houver mobile).

## Nível 3 — Multiusuário (público ou tempo real)
**Para**: produtos públicos, colaboração em tempo real, múltiplos acessos simultâneos.
- Contas com autorização por objeto, auditoria, tempo real (WebSocket/SSE), filas e observabilidade.
- Bancadas técnicas necessárias: `front-end`, `api`, `banco-de-dados` (e `publicacao` se houver mobile).

## Segurança mínima por tipo de app
- **Todo app**: CSP restritiva, sem `innerHTML` com entrada do usuário, segredos nunca no cliente nem em `.env.example`.
- **Contas**: hash forte de senha no servidor, cookies `HttpOnly`/`Secure`/`SameSite`, limite de tentativas.
- **Upload / arquivos do usuário**: validar tipo pelo conteúdo, limitar tamanho, desativar execução de scripts embutidos.
- **Colaboração**: autorizar cada operação por objeto, não apenas na conexão.

## Como recomendar
1. Só o usuário usa e os dados ficam no aparelho? → Nível 1 (`local`).
2. Um grupo precisa compartilhar dados ou fazer login? → Nível 2 (`servidor-simples`).
3. Produto público com colaboração simultânea? → Nível 3 (`multiusuario-nuvem`).
