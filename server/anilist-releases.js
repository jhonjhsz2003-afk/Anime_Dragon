import { catalogSourceJson, sourceCardToCatalog } from './catalog-source.js';

const FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA']);
const normalize = value => String(value || '').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const dateText = date => date?.year && date?.month && date?.day
  ? String(date.year).padStart(4, '0') + '-' + String(date.month).padStart(2, '0') + '-' + String(date.day).padStart(2, '0')
  : '';
const localDay = timestamp => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(timestamp * 1000));
const namesOf = media => [...new Set([
  media?.title?.romaji, media?.title?.english, media?.title?.native, ...(media?.synonyms || [])
].filter(value => typeof value === 'string' && value.trim()))];

function bestSourceCard(media, byTitle) {
  const matches = new Map();
  for (const title of namesOf(media)) for (const card of byTitle.get(normalize(title)) || []) matches.set(String(card.id), card);
  if (!matches.size) return null;
  const score = card => Number(!!card.published_at) * 4 + Number(!!card.poster_src) * 2 + Number(!!card.status);
  return [...matches.values()].sort((a, b) => score(b) - score(a))[0];
}

async function findSourceCard(media, signal) {
  for (const title of [media?.title?.english, media?.title?.romaji].filter(Boolean)) {
    try {
      const params = new URLSearchParams({ q: title, page: '1', v: '3' });
      const payload = await catalogSourceJson('/animes/pesquisar?' + params, signal);
      const wanted = new Set(namesOf(media).map(normalize));
      const exact = (payload?.data || []).filter(card =>
        Object.values(card?.titles || {}).some(value => wanted.has(normalize(value))));
      if (exact.length === 1) return exact[0];
    } catch {}
  }
  return null;
}

export async function getAniListReleases({ page = 1, now = new Date() } = {}) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);
  const startDate = Number(today.replaceAll('-', ''));
  const airingAt = Math.floor(new Date(now).getTime() / 1000);
  const query = 'query($page:Int!,$startDate:FuzzyDateInt!,$airingAt:Int!){ premieres:Page(page:$page,perPage:30){pageInfo{lastPage} media(type:ANIME,countryOfOrigin:"JP",status:NOT_YET_RELEASED,startDate_greater:$startDate,sort:START_DATE){id isAdult format startDate{year month day} title{romaji english native} synonyms}} schedule:Page(page:$page,perPage:50){pageInfo{lastPage} airingSchedules(airingAt_greater:$airingAt,sort:TIME){airingAt episode media{id isAdult countryOfOrigin format title{romaji english native} synonyms}}}}';
  const signal = AbortSignal.timeout(8500);
  const [home, response] = await Promise.all([
    catalogSourceJson('/home?v=3', signal),
    fetch('https://graphql.anilist.co', {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { page, startDate, airingAt } }), signal
    })
  ]);
  if (!response.ok) throw Object.assign(new Error('A agenda de lançamentos está temporariamente indisponível.'), { status: 503 });
  const data = await response.json();
  if (data?.errors?.length) throw Object.assign(new Error('A agenda de lançamentos está temporariamente indisponível.'), { status: 503 });

  const raw = [
    ...(home?.data?.hero?.items || []),
    ...(home?.data?.carousels || []).flatMap(row => row?.items || [])
  ].map(row => row?.anime || row?.anime_card || row?.card || row)
    .filter(card => card?.id && /^[A-Za-z0-9_-]{1,80}$/.test(String(card.id)));
  const byTitle = new Map();
  for (const card of raw) for (const title of Object.values(card.titles || {})) {
    const key = normalize(title);
    if (!key) continue;
    const list = byTitle.get(key) || [];
    list.push(card);
    byTitle.set(key, list);
  }

  const premieres = data?.data?.premieres?.media || [];
  const schedules = data?.data?.schedule?.airingSchedules || [];
  const candidates = new Map();
  for (const media of premieres) {
    const date = dateText(media.startDate);
    if (date > today && media.isAdult !== true && FORMATS.has(String(media.format || '').toUpperCase()))
      candidates.set(media.id, { media, premiereDate: date, schedule: [] });
  }
  for (const row of schedules) {
    const media = row?.media;
    if (!media || media.countryOfOrigin !== 'JP' || media.isAdult === true ||
        !FORMATS.has(String(media.format || '').toUpperCase()) || !Number.isFinite(Number(row.airingAt))) continue;
    const entry = candidates.get(media.id) || { media, premiereDate: '', schedule: [] };
    entry.schedule.push(row);
    candidates.set(media.id, entry);
  }

  const ordered = [...candidates.values()].sort((a, b) => {
    const da = a.premiereDate || (a.schedule[0] ? localDay(a.schedule[0].airingAt) : '9999-12-31');
    const db = b.premiereDate || (b.schedule[0] ? localDay(b.schedule[0].airingAt) : '9999-12-31');
    return da.localeCompare(db);
  }).slice(0, 20);

  const unresolved = ordered.filter(entry => !bestSourceCard(entry.media, byTitle)).slice(0, 8);
  const searched = await Promise.all(unresolved.map(entry => findSourceCard(entry.media, signal)));
  for (let i = 0; i < unresolved.length; i++) if (searched[i]) {
    const card = searched[i];
    for (const title of Object.values(card.titles || {})) {
      const key = normalize(title);
      if (!key) continue;
      const list = byTitle.get(key) || [];
      list.push(card);
      byTitle.set(key, list);
    }
  }

  const events = [];
  for (const entry of ordered) {
    const card = bestSourceCard(entry.media, byTitle);
    if (!card) continue;
    const anime = sourceCardToCatalog(card);
    if (entry.premiereDate && entry.premiereDate > today) {
      events.push({
        key: anime.id + ':series:' + entry.premiereDate, kind: 'series',
        air_date: entry.premiereDate, season_number: null, episode_number: null,
        episode_name: '', anime
      });
    }
    for (const row of entry.schedule) {
      const date = localDay(row.airingAt);
      if (Number(row.airingAt) * 1000 <= new Date(now).getTime()) continue;
      events.push({
        key: anime.id + ':episode:' + row.episode + ':' + date, kind: 'episode',
        air_date: date, season_number: null, episode_number: Number(row.episode) || null,
        episode_name: '', anime
      });
    }
  }
  const unique = new Map(events.map(event => [event.key, event]));
  const items = [...unique.values()].sort((a, b) =>
    a.air_date.localeCompare(b.air_date) ||
    (a.kind === b.kind ? 0 : a.kind === 'series' ? -1 : 1) ||
    String(a.anime.title).localeCompare(String(b.anime.title), 'pt-BR')
  );
  const totalPages = Math.max(
    Number(data?.data?.premieres?.pageInfo?.lastPage) || 1,
    Number(data?.data?.schedule?.pageInfo?.lastPage) || 1
  );
  return {
    ok: true, items, asOf: today,
    from: new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10),
    timeZone: 'America/Sao_Paulo', source: 'AniList + AnimeFire',
    page, totalPages, hasMore: page < totalPages,
    summary: false, phase: 'complete', partial: false, resolvedIds: []
  };
}
