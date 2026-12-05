# AnimeDragon + AnimeFire (Cloudflare Workers)

O AnimeDragon consulta a API AnimeFire pelo próprio Worker Cloudflare. O navegador do visitante chama apenas rotas do mesmo domínio (`/api/...`); não precisa acessar `api.animefire.one` diretamente, configurar CORS no browser, nem manter o Node.js do seu PC ligado.

## Fluxo

1. O navegador chama `/api/catalog/...` no domínio do AnimeDragon.
2. `worker.js` encaminha a consulta ao módulo `server/anfire.js`.
3. `server/anfire.js` consulta `https://api.animefire.one`.
4. O Worker normaliza os dados e devolve catálogo, detalhes, episódios ou fontes ao site.
5. O player valida as fontes retornadas e aceita apenas HTTPS em `akumast.net/i/`.

## Rotas usadas pelo site

| Método e rota | Retorno |
|---|---|
| `GET /api/health` | Estado e origem do catálogo |
| `GET /api/catalog/home` | Destaques, tendências, populares e episódios recentes |
| `GET /api/catalog/search?q=naruto&page=1` | Resultados de pesquisa |
| `GET /api/catalog/discover?page=1&genre=action&audio=dublado` | Explorar catálogo |
| `GET /api/catalog/tv/{animeId}` | Detalhes, temporadas e recomendações |
| `GET /api/catalog/tv/{animeId}/season/{season}` | Episódios da temporada |
| `GET /api/catalog/tv/{animeId}/recommendations` | Recomendações |
| `GET /api/catalog/tv/{animeId}/videos` | Trailer, quando informado pela origem |
| `GET /api/playback?id={animeId}&season=1&episode=1&episodeId={episodeId}&provider=animefire` | Fontes de reprodução |
| `GET /api/playback/providers` | Provedores disponíveis |

**Importante:** `animeId` e `episodeId` são IDs opacos em texto. Não os converta para números. Guarde o `animefire_episode_id` que vem junto de cada episódio e envie esse ID ao `/api/playback`.

## Exemplo no frontend

```js
const search = await fetch('/api/catalog/search?q=' + encodeURIComponent('Naruto'))
  .then(r => r.json());

const animeId = search.results[0].id;
const detail = await fetch(`/api/catalog/tv/${encodeURIComponent(animeId)}`)
  .then(r => r.json());

const seasonNumber = detail.item.seasons[0].season_number;
const season = await fetch(`/api/catalog/tv/${encodeURIComponent(animeId)}/season/${seasonNumber}`)
  .then(r => r.json());

const episode = season.season.episodes[0];
const playback = await fetch(
  `/api/playback?id=${encodeURIComponent(animeId)}` +
  `&season=${seasonNumber}&episode=${episode.episode_number}` +
  `&episodeId=${encodeURIComponent(episode.animefire_episode_id)}&provider=animefire`
).then(r => r.json());

if (playback.available) {
  // playback.streams contém as fontes validadas pelo Worker.
}
```

## Publicar na Cloudflare

Este repositório usa Cloudflare Workers + Static Assets (`wrangler.toml`), com D1 para os recursos de conta/comunidade. Não é necessário hospedar o player Node.js do PC.

Na pasta que contém `package.json` e `wrangler.toml`:

```bash
npm ci
npm run check
npm test
npm run deploy
```

O deploy exige autenticação da conta Cloudflare no Wrangler e o banco D1 já configurado no `wrangler.toml`. O site e as rotas `/api/...` ficam no mesmo domínio HTTPS.

## Diagnóstico

- `GET /api/health`: deve informar `catalogSource: "AnimeFire"` e `playbackProviders: ["animefire"]`.
- Se a pesquisa falhar, verifique o status da origem AnimeFire e os logs do Worker.
- Se o episódio aparecer mas não houver vídeo, confira `available` e `reason` em `/api/playback`. Uma fonte offline, inválida ou fora do host aprovado é descartada intencionalmente.
- A disponibilidade da API e dos streams AnimeFire depende do serviço de origem; nenhum proxy pode garantir 100% de disponibilidade externa.
