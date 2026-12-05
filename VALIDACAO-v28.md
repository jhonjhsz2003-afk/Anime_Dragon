# AnimeDragon v28 â€” validaÃ§Ã£o e limitaÃ§Ãµes

## MudanÃ§as

- provedor de incorporação externo Ã© a Ãºnica fonte configurada. AnimeFire foi removido do fluxo, mÃ³dulos, variÃ¡veis de ambiente e CSP.
- A data do TMDB nÃ£o bloqueia o clique nos episÃ³dios jÃ¡ listados. O iframe pode informar indisponibilidade; nÃ£o hÃ¡ consulta oficial do provedor de incorporação externo que confirme antecipadamente o vÃ­deo.
- Os detalhes TMDB tÃªm cache mais curto, mas o site nÃ£o tem acesso antecipado a episÃ³dios ainda nÃ£o cadastrados pelo TMDB.
- Perfil e Minha lista exibem Favoritos, Minha lista, Acompanhando, somente adicionados explicitamente. O histÃ³rico de reproduÃ§Ã£o continua independente.
- 30 molduras CSS; 13 cores fixas e 14 RGB animadas. PreferÃªncias antigas preservadas por leitura compatÃ­vel. Duas tabelas v28 sÃ£o criadas automaticamente no D1 na inicializaÃ§Ã£o.
- Ranking consultado com cache curto no navegador e Worker. SÃ³ pontua um dia de sessÃ£o ativa depois de 8 minutos; nÃ£o comprova vÃ­deo assistido dentro de iframe.

## Testes neste ambiente

- `npm run check`: passou.
- `node --test tests/*.test.js`: 161 testes, 152 passaram; 9 ficaram com erro por falta da dependÃªncia de desenvolvimento `linkedom` neste ambiente. Esses 9 testes devem ser executados em ambiente com `npm ci` instalado corretamente, como GitHub Actions.
- 20 testes selecionados de integraÃ§Ã£o, perfil, legados e interface do provedor de incorporação externo: passaram.
- NÃ£o houve validaÃ§Ã£o de deploy no Cloudflare nem da reproduÃ§Ã£o real do iframe em navegador remoto neste ambiente.

## PublicaÃ§Ã£o

1. FaÃ§a backup do estado do seu repositÃ³rio e preserve o D1 e os secrets TMDB_API_KEY e AUTH_SECRET.
2. Extraia o ZIP, entre na pasta `AnimeDragon` e execute `powershell -NoProfile -ExecutionPolicy Bypass -File .\SUBIR-GITHUB.ps1`.
3. Verifique a compilaÃ§Ã£o no GitHub Actions, implante no Cloudflare e cheque `/api/health` para confirmar `28.0.0`.
4. Confira os episÃ³dios jÃ¡ listados do TMDB cujo calendÃ¡rio marca uma estreia futura, o perfil de uma conta existente, a troca de moldura e nome RGB e o ranking.

NÃ£o use a incorporaÃ§Ã£o sem verificar autorizaÃ§Ã£o para disponibilizar os vÃ­deos.