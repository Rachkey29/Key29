// Serverless Function untuk menarik berita Forex, Emas (XAUUSD), The Fed & Geopolitik real-time
// Deploy otomatis di Vercel pada path: /api/news
// Opsional: tambahkan Environment Variable FINNHUB_API_KEY di Vercel untuk feed Finnhub.

const TOPIC_RULES = [
  { topic: 'XAUUSD', tag: 'XAU/USD LIVE', tagStyle: 'bg-dfx-gold/20 text-dfx-gold border-dfx-gold/40', regex: /\b(gold|xau|xauusd|emas|bullion|precious metal|comex)\b/i },
  { topic: 'FED', tag: 'THE FED', tagStyle: 'bg-purple-500/20 text-purple-300 border-purple-500/40', regex: /\b(fed|fomc|powell|federal reserve|minutes|notulen|waller|bowman|bostic|williams)\b/i },
  { topic: 'RATE', tag: 'SUKU BUNGA', tagStyle: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', regex: /\b(rate|rates|interest|inflation|cpi|pce|ppi|suku bunga|inflasi|ecb|boj|boe|hike|cut|basis point)\b/i },
  { topic: 'GEO', tag: 'GEOPOLITIK', tagStyle: 'bg-dfx-red/20 text-dfx-crimson border-dfx-red/40', regex: /\b(war|tariff|tariffs|geopolit|middle east|iran|israel|ukraine|russia|china|sanction|konflik|perang|gaza|taiwan)\b/i },
  { topic: 'USD', tag: 'USD INDEX (DXY)', tagStyle: 'bg-dfx-blue/25 text-dfx-cyan border-dfx-blue/40', regex: /\b(usd|dxy|dollar|dolar|treasury|yield|nfp|payroll|jobless|retail sales|ism|pmi|gdp|eurusd|gbpusd|usdjpy|forex)\b/i }
];

// Kata kunci ketat agar hanya berita Forex, Emas, The Fed, Suku Bunga & Geopolitik yang masuk
const STRICT_RELEVANCE_REGEX = /\b(gold|xau|xauusd|emas|bullion|fed|fomc|powell|federal reserve|rate|rates|interest|inflation|cpi|pce|ppi|suku bunga|inflasi|ecb|boj|boe|usd|dxy|dollar|dolar|treasury|yield|nfp|payroll|jobless|retail sales|ism|pmi|gdp|eurusd|gbpusd|usdjpy|forex|tariff|tariffs|geopolit|middle east|iran|israel|ukraine|russia|sanction|war|konflik|perang)\b/i;

function classifyNews(title = '', summary = '') {
  const combined = `${title} ${summary}`;
  for (const rule of TOPIC_RULES) {
    if (rule.regex.test(combined)) {
      return { topic: rule.topic, tag: rule.tag, tagStyle: rule.tagStyle };
    }
  }
  return {
    topic: 'USD',
    tag: 'MARKET NEWS',
    tagStyle: 'bg-dfx-blue/25 text-dfx-cyan border-dfx-blue/40'
  };
}

function isRelevantNews(title = '', summary = '') {
  return STRICT_RELEVANCE_REGEX.test(`${title} ${summary}`);
}

function getWibDateKey(timestamp = Date.now()) {
  const d = new Date(timestamp);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function decodeEntities(text = '') {
  return String(text)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xml = '', fallbackSource = 'Live Wire') {
  const items = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];

  for (const block of itemMatches.slice(0, 12)) {
    const titleRaw = (block.match(/<title[\s\S]*?>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const descRaw = (block.match(/<description[\s\S]*?>([\s\S]*?)<\/description>/i) || [])[1] || '';
    const linkRaw = (block.match(/<link[\s\S]*?>([\s\S]*?)<\/link>/i) || [])[1] || '';
    const pubDateRaw = (block.match(/<pubDate[\s\S]*?>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
    const sourceRaw = (block.match(/<source[\s\S]*?>([\s\S]*?)<\/source>/i) || [])[1] || fallbackSource;

    const title = decodeEntities(titleRaw);
    if (!title) continue;

    const summary = decodeEntities(descRaw).slice(0, 190);
    const parsedTime = pubDateRaw ? new Date(pubDateRaw).getTime() : Date.now();
    const meta = classifyNews(title, summary);

    items.push({
      topic: meta.topic,
      tag: meta.tag,
      tagStyle: meta.tagStyle,
      title,
      summary: summary || `Update pasar terbaru dari ${decodeEntities(sourceRaw)}.`,
      source: decodeEntities(sourceRaw) || fallbackSource,
      url: decodeEntities(linkRaw),
      createdAt: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
      isNew: false
    });
  }

  return items;
}

async function fetchFromFinnhub(apiKey) {
  const url = `https://finnhub.io/api/v1/news?category=forex&token=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Finnhub HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data) || data.length === 0) return [];

  return data.slice(0, 30).map((item) => {
    const title = decodeEntities(item.headline || '');
    const summary = decodeEntities(item.summary || '').slice(0, 190);
    if (!title || !isRelevantNews(title, summary)) return null;
    const meta = classifyNews(title, summary);
    return {
      topic: meta.topic,
      tag: meta.tag,
      tagStyle: meta.tagStyle,
      title,
      summary: summary || `Berita pasar real-time dari ${item.source || 'Finnhub'}.`,
      source: item.source || 'Finnhub',
      url: item.url || '',
      createdAt: item.datetime ? item.datetime * 1000 : Date.now(),
      isNew: false
    };
  }).filter(Boolean).slice(0, 16).map((item, idx) => ({ ...item, isNew: idx === 0 }));
}

async function fetchFromRssFallback() {
  const rssUrls = [
    { url: 'https://www.fxstreet.com/rss/news', source: 'FXStreet' },
    { url: 'https://www.forexlive.com/feed/news', source: 'ForexLive' },
    { url: 'https://www.investing.com/rss/news_1.rss', source: 'Investing.com' },
    { url: 'https://www.investing.com/rss/news_11.rss', source: 'Investing Commodities' },
    { url: 'https://news.google.com/rss/search?q=XAUUSD+OR+%22gold+price%22+OR+%22Federal+Reserve%22+OR+DXY+OR+FOMC&hl=en-US&gl=US&ceid=US:en', source: 'Google News' },
    { url: 'https://news.google.com/rss/search?q=forex+OR+%22suku+bunga%22+OR+%22harga+emas%22+OR+%22The+Fed%22&hl=id&gl=ID&ceid=ID:id', source: 'Market ID' }
  ];

  const results = await Promise.allSettled(
    rssUrls.map(async (feed) => {
      const res = await fetch(feed.url, { headers: { 'User-Agent': 'DjakartaFX-NewsBot/1.1' } });
      if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
      const xml = await res.text();
      return parseRssItems(xml, feed.source);
    })
  );

  const merged = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      merged.push(...r.value);
    }
  }

  const seen = new Set();
  const unique = merged
    .filter((item) => isRelevantNews(item.title, item.summary))
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((item) => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);

  if (unique.length > 0) unique[0].isNew = true;
  return unique;
}

// Kalender Ekonomi real-time dari ForexFactory — difilter khusus HARI INI (WIB / Asia/Jakarta)
async function fetchForexFactoryCalendar() {
  const url = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
  const res = await fetch(url, { headers: { 'User-Agent': 'DjakartaFX-NewsBot/1.1', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ForexFactory HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  const todayWibKey = getWibDateKey(Date.now());
  const priorityImpact = { High: 3, Medium: 2, Low: 1 };

  return data
    .map((ev) => {
      const ts = ev.date ? new Date(ev.date).getTime() : 0;
      const wibDateKey = Number.isFinite(ts) && ts > 0 ? getWibDateKey(ts) : '';
      return {
        title: decodeEntities(ev.title || ''),
        country: decodeEntities(ev.country || 'USD'),
        impact: decodeEntities(ev.impact || 'Low'),
        actual: decodeEntities(ev.actual || ''),
        forecast: decodeEntities(ev.forecast || ''),
        previous: decodeEntities(ev.previous || ''),
        timestamp: Number.isFinite(ts) ? ts : 0,
        wibDateKey
      };
    })
    .filter((ev) =>
      ev.title &&
      ev.wibDateKey === todayWibKey &&
      (ev.impact === 'High' || ev.impact === 'Medium')
    )
    .sort((a, b) => a.timestamp - b.timestamp || (priorityImpact[b.impact] || 0) - (priorityImpact[a.impact] || 0))
    .slice(0, 20);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=45, stale-while-revalidate=90');

  try {
    const apiKey = process.env.FINNHUB_API_KEY;
    let items = [];
    let calendar = [];
    let provider = 'rss';
    let calendarProvider = 'forexfactory';

    const [newsResult, calResult] = await Promise.allSettled([
      (async () => {
        if (apiKey) {
          try {
            const fh = await fetchFromFinnhub(apiKey);
            if (fh.length > 0) return { items: fh, provider: 'finnhub' };
          } catch (err) {}
        }
        return { items: await fetchFromRssFallback(), provider: 'rss' };
      })(),
      fetchForexFactoryCalendar()
    ]);

    if (newsResult.status === 'fulfilled' && newsResult.value) {
      items = newsResult.value.items || [];
      provider = newsResult.value.provider || 'rss';
    }
    if (calResult.status === 'fulfilled' && Array.isArray(calResult.value)) {
      calendar = calResult.value;
    } else {
      calendarProvider = 'unavailable';
    }

    return res.status(200).json({
      ok: true,
      provider,
      calendarProvider,
      todayWibKey: getWibDateKey(Date.now()),
      updatedAt: Date.now(),
      items,
      calendar
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: 'Gagal mengambil berita & kalender real-time',
      todayWibKey: getWibDateKey(Date.now()),
      items: [],
      calendar: []
    });
  }
}
