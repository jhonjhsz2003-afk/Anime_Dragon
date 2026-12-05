# ValidaÃ§Ã£o AnimeDragon v22

- `npm run check`: **passou** (sintaxe dos mÃ³dulos centrais).
- `npm run test:provedor de incorporação externo`: **10/10 passaram**.
- `node --test tests/worker.test.js tests/performance.test.js tests/sources.test.js tests/provedor de incorporação externo.test.js tests/player.test.js`: **31/31 passaram**.
- `npm test`: 139/148 passaram; 9 testes de interface existentes falharam por dependÃªncia `linkedom` nÃ£o instalada no ambiente da auditoria. NÃ£o sÃ£o evidÃªncia de regressÃ£o funcional, mas ficaram sem validaÃ§Ã£o.
- `npm ci --offline`: bloqueado por pacote npm ausente no cache. Tentativa online nÃ£o terminou a tempo.
- `npm run build`/Wrangler: **nÃ£o concluÃ­do** neste ambiente por falta de dependÃªncias instaladas.
- ReproduÃ§Ã£o real no navegador dentro do iframe: **nÃ£o verificada** (endpoint do provedor nÃ£o acessÃ­vel pelo verificador externo).
- ConferÃªncia de cÃ³digo: nenhum mÃ³dulo ou referÃªncia ao provedor anterior permanece nos arquivos entregues.

A geraÃ§Ã£o de um `iframe` com ID TMDB nÃ£o garante que um vÃ­deo esteja disponÃ­vel. A API de incorporaÃ§Ã£o Ã© anunciada pelo provedor de incorporação externo em https://provedor de incorporação externo.org/; o provedor e os titulares dos animes determinam as condiÃ§Ãµes de uso e de exibiÃ§Ã£o. O projeto nÃ£o contorna restriÃ§Ãµes nem remove publicidade de players externos.
