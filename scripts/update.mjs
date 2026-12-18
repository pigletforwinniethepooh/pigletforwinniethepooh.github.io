// 每日更新《快要到達家了》全港場次：抓 WMOOV 全港場次表，寫入 data.json。
// 用法：node scripts/update.mjs [--dry-run] [--days 15]
// 抓取或解析失敗時 exit non-zero，舊 data.json 原封不動（唔會寫入空資料）。
import { writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = join(ROOT, 'data.json');
const MOVIE_ID = 74083;
const RELEASE_DATE = '2026-12-18';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const daysIdx = args.indexOf('--days');
const DAYS = daysIdx >= 0 ? Math.max(1, parseInt(args[daysIdx + 1], 10) || 15) : 15;

// 已知戲院嘅顯示名／標籤／地區／地址；新戲院會用 WMOOV 原名，標籤取原名。
const CINEMAS = [
  { match: /高先/, cinema: '高先電影院', cinemaTag: '高先', area: '堅尼地城', address: '堅尼地城吉席街二號' },
  { match: /百老匯\s*電影中心|電影中心/, cinema: '百老匯電影中心', cinemaTag: '電影中心', area: '油麻地', address: '九龍油麻地眾坊街3號駿發花園' },
];

// 映後分享場（WMOOV 場次表冇呢個資料，要人手對官方公佈）。
// 來源：高先電影有限公司 IG @goldenscenehk 2026-12-12 公佈【12.17-20 映後分享場】
// https://www.instagram.com/p/Dg4ErlDT0N6/
// 之後有新分享場公佈，喺呢度加一行（日期 時間 戲院 → 嘉賓），更新時會自動標返。
const SHARING = {
  '2026-12-17 19:20 高先電影院': '姜雯潔',
  '2026-12-18 21:30 高先電影院': '文念中、姜雯潔',
  '2026-12-19 19:00 高先電影院': '姜雯潔、李維怡、葉曉文',
  '2026-12-20 15:00 高先電影院': '姜雯潔',
};

function todayHKT() {
  // en-CA 格式係 YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong' }).format(new Date());
}

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function nowHKT() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Hong_Kong', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+08:00`;
}

const decode = s => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
const stripTags = s => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function parseDay(html, dateISO, todayISO) {
  if (!html.includes('快要到達家了') || !html.includes('上映場次')) {
    throw new Error(`${dateISO}: 頁面唔似場次表（可能被擋或改版）`);
  }
  const shows = [];
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const row of rows) {
    // WMOOV 每行有隱藏嘅 14 位時間戳，例如 20261217192000
    const stamp = row.match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\d{2}/);
    if (!stamp) continue;
    const date = `${stamp[1]}-${stamp[2]}-${stamp[3]}`;
    if (date !== dateISO) continue;
    const time = `${stamp[4]}:${stamp[5]}`;
    const text = stripTags(row);

    // 戲院名：行入面第一條連結嘅文字
    const firstLink = row.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
    const rawCinema = firstLink ? stripTags(firstLink[1]) : '';
    if (!rawCinema) continue;
    const known = CINEMAS.find(c => c.match.test(rawCinema));
    const cinema = known ? known.cinema : rawCinema.replace(/\s+/g, ' ').trim();
    const cinemaTag = known ? known.cinemaTag : cinema;
    const area = known ? known.area : '';
    const address = known ? known.address : '';

    const houseM = text.match(/(\d+)\s*院/);
    const house = houseM ? `${houseM[1]}院` : '';
    const priceM = text.match(/\$\s*(\d+)/);
    const price = priceM ? parseInt(priceM[1], 10) : null;

    const seatM = text.match(/(大量|一般|小量|極小|滿座)/);
    const seatWord = seatM ? seatM[1] : '';
    const soldOut = seatWord === '滿座';
    const seatLabel = soldOut ? '滿座' : (seatWord ? `座位${seatWord}` : '');

    // 買飛連結：行入面指向戲院官方售票嘅外連（唔係 wmoov 自己嘅連結）
    const hrefs = [...row.matchAll(/href\s*=\s*"([^"]+)"/gi)].map(m => decode(m[1]));
    let ticketUrl = hrefs.find(h => {
      try { return !/(^|\.)wmoov\.com$/.test(new URL(h).hostname); } catch { return false; }
    }) || null;
    if (ticketUrl) {
      const u = new URL(ticketUrl);
      u.searchParams.delete('utm_source');
      ticketUrl = u.toString();
    }

    const status = date < RELEASE_DATE ? '優先場'
      : (todayISO < RELEASE_DATE ? '預售中' : '售票中');

    const sharing = SHARING[`${date} ${time} ${cinema}`] || '';
    shows.push({ date, time, cinema, cinemaTag, area, address, house, price, seatLabel, soldOut, status, sharing, ticketUrl });
  }
  return shows;
}

async function fetchDay(dateISO) {
  const url = `https://wmoov.com/movie/showtimes/${MOVIE_ID}?date=${dateISO}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; almost-home-showtimes/1.0)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`${dateISO}: HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const today = todayHKT();
  const all = [];
  for (let i = 0; i < DAYS; i++) {
    const dateISO = addDays(today, i);
    const html = await fetchDay(dateISO);
    const shows = parseDay(html, dateISO, today);
    console.log(`${dateISO}: ${shows.length} 場`);
    all.push(...shows);
  }
  // 去重 + 按時間排
  const seen = new Set();
  const shows = all.filter(s => {
    const k = `${s.date} ${s.time} ${s.cinema} ${s.house} ${s.ticketUrl || ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  if (shows.length === 0) {
    throw new Error('抓到 0 場，當解析失敗處理，保留舊 data.json');
  }

  const data = {
    title: '快要到達家了',
    englishTitle: 'Almost Home',
    updatedAt: nowHKT(),
    source: `WMOOV 香港電影場次 (https://wmoov.com/movie/showtimes/${MOVIE_ID})`,
    shows,
  };

  if (dryRun) {
    console.log(`\n[dry-run] 共 ${shows.length} 場，唔寫檔。`);
    console.log(JSON.stringify(shows, null, 2));
    return;
  }
  // 每5分鐘跑一次：場次冇變就唔寫檔，免得 data.json（同 commit）每5分鐘郁一次。
  // updatedAt 即係場次最後有變嘅時間。
  if (existsSync(DATA_PATH)) {
    try {
      const old = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
      if (JSON.stringify(old.shows) === JSON.stringify(shows)) {
        console.log(`場次冇變（${shows.length} 場），唔寫檔。`);
        return;
      }
    } catch { /* 舊檔讀唔到就照寫新嘅 */ }
  }
  const tmp = DATA_PATH + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, DATA_PATH);
  console.log(`已寫入 data.json：${shows.length} 場，${new Set(shows.map(s => s.cinema)).size} 間戲院。`);
}

main().catch(err => {
  console.error('更新失敗，舊 data.json 冇郁過：', err.message);
  process.exit(1);
});
