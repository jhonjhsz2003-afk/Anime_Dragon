# ValidaÃ§Ã£o AnimeDragon v27

- `npm run check`: sintaxe do worker, servidor e JavaScript da interface.
- `node --test tests/animefire-v26.test.js tests/animefire-v27.test.js tests/sources.test.js tests/provedor de incorporação externo.test.js tests/opening-skip.test.js`: testes especÃ­ficos de integraÃ§Ã£o, busca paginada, tÃ­tulos traduzidos e episÃ³dios.
- `npm test`: suÃ­te geral. Algumas suÃ­tes de interface exigem `linkedom` (`npm ci`); sem dependÃªncia instalada, os testes correspondentes nÃ£o podem executar.
- PublicaÃ§Ã£o no Cloudflare, CORS no CDN e reproduÃ§Ã£o real de cada tÃ­tulo sÃ³ podem ser confirmados apÃ³s o deploy e teste no navegador.
- **NÃ£o promete funcionamento para todos os animes**; casos sem correspondÃªncia ou fonte permitida tÃªm fallback com diagnÃ³stico.
