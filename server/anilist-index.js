const FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA']);
const normalize = value => String(value || '').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

let cached = { until: 0, fetcher: null, byTitle: new Map() };
let pending = null;

export async function getJapaneseAnimeIndex(fetcher = globalThis.fetch) {
  const now = Date.now();
  if (cached.fetcher === fetcher && cached.until > now) return cached.byTitle;
  if (pending) return pending;
  pending = (async () => {
    const query = 'query { popular1: Page(page:1,perPage:50) { media(type:ANIME,countryOfOrigin:"JP",sort:POPULARITY_DESC) { id countryOfOrigin format status startDate { year month day } title { romaji english native } synonyms } } popular2: Page(page:2,perPage:50) { media(type:ANIME,countryOfOrigin:"JP",sort:POPULARITY_DESC) { id countryOfOrigin format status startDate { year month day } title { romaji english native } synonyms } } trending1: Page(page:1,perPage:50) { media(type:ANIME,countryOfOrigin:"JP",sort:TRENDING_DESC) { id countryOfOrigin format status startDate { year month day } title { romaji english native } synonyms } } trending2: Page(page:2,perPage:50) { media(type:ANIME,countryOfOrigin:"JP",sort:TRENDING_DESC) { id countryOfOrigin format status startDate { year month day } title { romaji english native } synonyms } } }';
    const response = await fetcher('https://graphql.anilist.co', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(6500)
    });
    if (!response.ok) throw new Error('AniList HTTP ' + response.status);
    const payload = await response.json();
    if (payload?.errors?.length) throw new Error('AniList não conseguiu montar o índice de animes.');
    const entries = ['popular1', 'popular2', 'trending1', 'trending2']
      .flatMap(key => payload?.data?.[key]?.media || []);
    if (!entries.length) throw new Error('Índice de animes japoneses indisponível.');
    const byTitle = new Map();
    for (const item of entries) {
      if (item?.countryOfOrigin !== 'JP' || !FORMATS.has(String(item.format || '').toUpperCase())) continue;
      for (const title of [item?.title?.romaji, item?.title?.english, item?.title?.native, ...(item?.synonyms || [])]) {
        const key = normalize(title);
        if (!key) continue;
        const rows = byTitle.get(key) || [];
        if (!rows.some(row => row.id === item.id)) rows.push(item);
        byTitle.set(key, rows);
      }
    }
    cached = { until: Date.now() + 1800000, fetcher, byTitle };
    return byTitle;
  })().finally(() => { pending = null; });
  return pending;
}

export function verifyJapaneseCard(card, index) {
  const id = String(card?.id || '');
  const names = [...new Set([card?.titles?.JP, card?.titles?.US, card?.titles?.BR, card?.title, card?.original_title]
    .filter(value => typeof value === 'string' && value.trim()))];
  if (!id || !names.length) return false;
  const language = String(card.original_language || card.language || '').toLowerCase();
  const countries = card.origin_country || card.production_countries || card.countries || [];
  const codes = (Array.isArray(countries) ? countries : []).map(value =>
    String(typeof value === 'string' ? value : value?.iso_3166_1 || value?.code || '').toUpperCase());
  const format = String(card.format || card.type || card.media_type || '').toLowerCase();
  if ((language && language !== 'ja') || (codes.length && !codes.includes('JP')) ||
      /live.?action|korean|dorama|drama/.test(format)) return false;
  const matches = new Map();
  for (const name of names) for (const item of index.get(normalize(name)) || []) matches.set(item.id, item);
  if (matches.size !== 1) return false;
  const anime = [...matches.values()][0];
  const status = String(card.status || '').toLowerCase();
  const sourceDate = String(card.published_at || '').slice(0, 10);
  const animeDate = anime.startDate?.year
    ? String(anime.startDate.year) + '-' + String(anime.startDate.month || 1).padStart(2, '0') + '-' + String(anime.startDate.day || 1).padStart(2, '0')
    : '';
  const released = ['completed', 'airing', 'releasing'].includes(status);
  return !(released && anime.status === 'NOT_YET_RELEASED') &&
    !(released && /^\d{4}-\d{2}-\d{2}$/.test(sourceDate) && animeDate && sourceDate < animeDate);
}

export async function verifyJapaneseCards(cards, limit = 40) {
  const unique = [...new Map((cards || []).filter(card => card?.id)
    .map(card => [String(card.id), card])).values()].slice(0, limit);
  const index = await getJapaneseAnimeIndex();
  return new Set(unique.filter(card => verifyJapaneseCard(card, index)).map(card => String(card.id)));
}
