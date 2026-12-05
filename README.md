# Anime Dragon

Aplicação de catálogo e reprodução de animes hospedada em Cloudflare Workers, com arquivos estáticos em Cloudflare Assets e dados de conta/comunidade no D1.

## Requisitos

- Node.js 22.13 ou superior para desenvolvimento e publicação.
- Conta Cloudflare com Workers, Assets e D1 habilitados.
- Repositório GitHub conectado ao deploy automático, ou Wrangler autenticado para publicar manualmente.

## Desenvolvimento e validação

```bash
npm ci
npm run check
npm test
```

Para executar localmente com Wrangler:

```bash
npm run dev
```

## Publicação

```bash
npx wrangler deploy
```

O Worker é publicado na Cloudflare. O computador local é necessário somente para executar os comandos de desenvolvimento/publicação; não precisa permanecer ligado para o site funcionar.

## Banco de dados

O banco D1 configurado em `wrangler.toml` é persistente. Não crie outro banco nem altere o `database_id` ao atualizar o projeto existente.

Se o banco ainda não tiver o esquema inicial aplicado, execute uma única vez:

```bash
npm run db:remote
```

Não execute comandos de exclusão ou recriação do D1: isso apagaria contas, sessões e dados da comunidade.

## Estrutura principal

- `worker.js`: rotas HTTP e lógica do Worker.
- `server/`: catálogo, reprodução, autenticação, comunidade, mídia e cache.
- `web/`: interface e recursos estáticos do site.
- `db/schema.sql`: esquema do banco D1.
- `tests/`: testes automatizados.
- `wrangler.toml`: configuração de publicação Cloudflare.

## Segurança

Não envie `.dev.vars`, `.env`, tokens ou credenciais ao GitHub. O `.gitignore` já exclui arquivos locais de segredo. Preserve o banco D1 existente ao publicar novas versões.
