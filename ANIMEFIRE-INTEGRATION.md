# IntegraÃ§Ã£o AnimeDragon â†” AnimeFire

## Origem do conteÃºdo

O Worker do AnimeDragon consulta somente `https://api.animefire.one` para catÃ¡logo, detalhes, temporadas, episÃ³dios e fontes de reproduÃ§Ã£o. A API Ã© consultada por GET no mÃ³dulo `server/anfire.js`.

A integraÃ§Ã£o DragonGIF permanece separada e continua disponÃ­vel para GIFs, stickers e avatares. NÃ£o enviar dados do AnimeDragon para AnimeFire.

## Rotas internas do AnimeDragon

Todas as rotas abaixo sÃ£o do prÃ³prio domÃ­nio do AnimeDragon:

| Rota | Uso |
|---|---|
| `GET /api/catalog/home` | Destaques, tendÃªncias, populares e episÃ³dios recentes |
| `GET /api/catalog/search?q=nome&page=1` | Pesquisa de animes |
| `GET /api/catalog/discover?page=1&genre=...&audio=...` | Explorar catÃ¡logo |
| `GET /api/catalog/tv/{animeId}` | Detalhes, temporadas e recomendaÃ§Ãµes |
| `GET /api/catalog/tv/{animeId}/season/{season}` | EpisÃ³dios de uma temporada |
| `GET /api/catalog/tv/{animeId}/recommendations` | RecomendaÃ§Ãµes do AnimeFire |
| `GET /api/catalog/tv/{animeId}/videos` | Metadado de trailer fornecido pela API, se existir |
| `GET /api/playback?id={animeId}&season={n}&episode={n}&episodeId={episodeId}&provider=animefire` | Fontes do episÃ³dio selecionado |
| `GET /api/playback/providers` | Provedores habilitados no player |

## IDs

- `animeId` Ã© um identificador opaco de texto do AnimeFire. NÃ£o converter para nÃºmero.
- `episodeId` Ã© o ID opaco do episÃ³dio. Preferir enviÃ¡-lo ao player para evitar ambiguidades entre temporadas ou episÃ³dios especiais.
- `episode_number` e `season_number` sÃ£o nÃºmeros de exibiÃ§Ã£o/organizaÃ§Ã£o; nÃ£o substituem o ID do episÃ³dio.
- O D1 do AnimeDragon armazena `anime_id` como texto para comentÃ¡rios, reaÃ§Ãµes, coleÃ§Ãµes e progresso.

## Dados que continuam exclusivos do AnimeDragon

As rotas `/api/community/*` e `/api/auth/*` usam o D1 do AnimeDragon. Permanecem no segundo site:

- contas, sessÃµes e perfis;
- comentÃ¡rios de animes e episÃ³dios, respostas e reaÃ§Ãµes;
- favoritos, listas e status da biblioteca;
- histÃ³rico, progresso e atividade.

Essas operaÃ§Ãµes nÃ£o sÃ£o enviadas ao AnimeFire. O Worker consulta detalhes do AnimeFire apenas para validar a existÃªncia do anime quando necessÃ¡rio.

## ReproduÃ§Ã£o e abertura

O player aceita apenas streams HTTPS do host aprovado `akumast.net`, no caminho `/i/`, retornados pela resposta do AnimeFire. Fontes offline ou hosts diferentes sÃ£o ignorados.

Os capÃ­tulos retornados junto ao stream sÃ£o preservados. O botÃ£o de pular abertura usa capÃ­tulos do tipo `Intro` ou `Opening`; nÃ£o consulta AniSkip nem outro serviÃ§o externo.

## GIFs

DragonGIF continua como integraÃ§Ã£o independente. A polÃ­tica de seguranÃ§a permite a API AnimeFire, o host de streams AnimeFire e a URL pÃºblica configurada do DragonGIF. NÃ£o hÃ¡ integraÃ§Ã£o ativa com TMDB, AniList, AniSkip ou provedor de incorporação externo para catÃ¡logo/episÃ³dios/reproduÃ§Ã£o.
