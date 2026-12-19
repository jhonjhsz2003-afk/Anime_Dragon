# Catálogo NexusToons no AnimeDragon

A aba **Mangás** usa a Catálogo API da NexusToons no servidor Cloudflare Worker. O navegador nunca recebe `NEXUS_CLIENT_SECRET`. O catálogo é paginado; filtros de tipo, situação, atualização, nota, gênero e busca refinam os resultados. A ficha mostra os capítulos disponíveis e abre o endereço oficial da Nexus para leitura.

## Configurar localmente

Na pasta do projeto, crie `.dev.vars` (já ignorado pelo Git) com:

```dotenv
NEXUS_CLIENT_SECRET=cole_a_chave_secreta_do_app
```

Rode `npm run dev` e abra o endereço local impresso pelo Wrangler.

## Configurar no Cloudflare

Na pasta do projeto, configure o secret no Worker `site`:

```powershell
npx wrangler secret put NEXUS_CLIENT_SECRET
```

Cole a chave quando solicitado. Depois publique a versão atualizada:

```powershell
npx wrangler deploy
```

O `client_id` público está em `wrangler.toml` como `anime-dragon`. Nunca coloque o segredo nos arquivos do site, navegador, Git ou mensagens. Se a chave for rejeitada, confira a chave no painel da Nexus e substitua o secret pelo mesmo comando. Sem secret, a página informa que falta configurar a integração; erros de credenciais aparecem na própria página.
