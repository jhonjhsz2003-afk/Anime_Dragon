# Integração AnimeDragon ↔ AnimeFire

## Origem do conteúdo

O Worker do AnimeDragon consulta somente `https://api.animefire.one` para catálogo, detalhes, temporadas, episódios e fontes de reprodução. A API é consultada por GET no módulo `server/anfire.js`.

A integração DragonGIF permanece separada e continua disponível para GIFs, stickers e avatares. Não enviar dados do AnimeDragon para AnimeFire.

## Rotas internas do AnimeDragon

Todas as rotas abaixo são do próprio domínio do AnimeDragon:

| Rota | Uso |
|---|---|
| `GET /api/catalog/home` | Destaques, tendências, populares e episódios recentes |
| `GET /api/catalog/search?q=nome&page=1` | Pesquisa de animes |
| `GET /api/catalog/discover?page=1&genre=...&audio=...` | Explorar catálogo |
| `GET /api/catalog/tv/{animeId}` | Detalhes, temporadas e recomendações |
| `GET /api/catalog/tv/{animeId}/season/{season}` | Episódios de uma temporada |
| `GET /api/catalog/tv/{animeId}/recommendations` | Recomendações do AnimeFire |
| `GET /api/catalog/tv/{animeId}/videos` | Metadado de trailer fornecido pela API, se existir |
| `GET /api/playback?id={animeId}&season={n}&episode={n}&episodeId={episodeId}&provider=animefire` | Fontes do episódio selecionado |
| `GET /api/playback/providers` | Provedores habilitados no player |

## IDs

- `animeId` é um identificador opaco de texto do AnimeFire. Não converter para número.
- `episodeId` é o ID opaco do episódio. Preferir enviá-lo ao player para evitar ambiguidades entre temporadas ou episódios especiais.
- `episode_number` e `season_number` são números de exibição/organização; não substituem o ID do episódio.
- O D1 do AnimeDragon armazena `anime_id` como texto para comentários, reações, coleções e progresso.

## Dados que continuam exclusivos do AnimeDragon

As rotas `/api/community/*` e `/api/auth/*` usam o D1 do AnimeDragon. Permanecem no segundo site:

- contas, sessões e perfis;
- comentários de animes e episódios, respostas e reações;
- favoritos, listas e status da biblioteca;
- histórico, progresso e atividade.

Essas operações não são enviadas ao AnimeFire. O Worker consulta detalhes do AnimeFire apenas para validar a existência do anime quando necessário.

## Reprodução e abertura

O player aceita apenas streams HTTPS do host aprovado `akumast.net`, no caminho `/i/`, retornados pela resposta do AnimeFire. Fontes offline ou hosts diferentes são ignorados.

Os capítulos retornados junto ao stream são preservados. O botão de pular abertura usa capítulos do tipo `Intro` ou `Opening`; não consulta AniSkip nem outro serviço externo.

## GIFs

DragonGIF continua como integração independente. A política de segurança permite a API AnimeFire, o host de streams AnimeFire e a URL pública configurada do DragonGIF. Não há integração ativa com TMDB, AniList, AniSkip ou StreamBetter para catálogo/episódios/reprodução.
