const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function resolveDataDir() {
  const candidates = [
    path.join(__dirname, '..', 'data', 'kutubus-sittah'),
    path.join(process.cwd(), 'data', 'kutubus-sittah'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'manifest.json'))) {
      return dir;
    }
  }
  return candidates[0];
}

const DATA_DIR = resolveDataDir();

let initialized = false;
let manifest = null;
const booksById = new Map();
const allHadiths = [];
const arabWordIndex = new Map();
const latinWordIndex = new Map();
let hitCounts = null;

// Simple bounded in-memory query cache
const queryCache = new Map();
const MAX_CACHE_SIZE = 300;

const ARABIC_STRIP_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ARABIC_CHAR_MAP = {
  '\u0623': 'ا', // أ
  '\u0625': 'ا', // إ
  '\u0622': 'ا', // آ
  '\u0671': 'ا', // ٱ
  '\u0649': 'ي', // ى
  '\u0629': 'ه', // ة
  '\u0624': 'و', // ؤ
  '\u0626': 'ي', // ئ
};
const ARABIC_NORM_RE = /[\u0623\u0625\u0622\u0671\u0649\u0629\u0624\u0626]/g;
const NON_ARABIC_RE = /[^\u0600-\u06FF\s]+/g;

function normalizeArabic(text) {
  if (!text) return '';
  return text
    .replace(ARABIC_STRIP_RE, '')
    .replace(ARABIC_NORM_RE, (ch) => ARABIC_CHAR_MAP[ch])
    .replace(NON_ARABIC_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLatin(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function addToIndex(indexMap, text, docIdx) {
  if (!text) return;
  let start = 0;
  const len = text.length;
  while (start < len) {
    let end = text.indexOf(' ', start);
    if (end === -1) end = len;
    if (end - start >= 2) {
      const w = text.slice(start, end);
      let list = indexMap.get(w);
      if (!list) {
        indexMap.set(w, [docIdx]);
      } else if (list[list.length - 1] !== docIdx) {
        list.push(docIdx);
      }
    }
    start = end + 1;
  }
}

function ensureLoaded() {
  if (initialized) return;

  const t0 = Date.now();
  const manifestPath = path.join(DATA_DIR, 'manifest.json');
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  for (const bookMeta of manifest.books) {
    const gzPath = path.join(DATA_DIR, `${bookMeta.id}.json.gz`);
    const gzBuffer = fs.readFileSync(gzPath);
    const json = JSON.parse(zlib.gunzipSync(gzBuffer).toString('utf8'));

    const indexedRecords = [];
    for (const rec of json.records) {
      const docIdx = allHadiths.length;
      const normArab = normalizeArabic(rec.a);
      const normId = normalizeLatin(`${rec.t} ${rec.p || ''} ${rec.b || ''}`);

      const entry = {
        idx: docIdx,
        kitabId: json.id,
        kitab: json.name,
        imam: json.imam,
        nomor: rec.n,
        matan: rec.a,
        terjemah: rec.t,
        perawi: rec.p || '-',
        bab: rec.b || json.name,
        derajat: rec.d || 'Belum Terklasifikasi',
        derajatDetail: rec.dd || '',
        statusSahih: rec.s || 'unknown',
        normArab,
        normId,
      };

      allHadiths.push(entry);
      indexedRecords.push(entry);
      addToIndex(arabWordIndex, normArab, docIdx);
      addToIndex(latinWordIndex, normId, docIdx);
    }

    booksById.set(json.id, {
      ...bookMeta,
      byNumber: new Map(indexedRecords.map((r) => [r.nomor, r])),
      records: indexedRecords,
    });
  }

  hitCounts = new Uint16Array(allHadiths.length);
  initialized = true;
  console.log(
    `Loaded & indexed Kutubus Sittah: ${allHadiths.length} hadiths across ${booksById.size} books in ${Date.now() - t0}ms.`
  );
}

function getManifest() {
  ensureLoaded();
  return manifest;
}

function detectBookAndNumber(rawKeyword) {
  const q = rawKeyword.toLowerCase().trim();
  const bookAliases = [
    { id: 'bukhari', pattern: /\b(bukhari|bukhori|shahih\s*al-?bukhari)\b/i },
    { id: 'muslim', pattern: /\b(muslim|shahih\s*muslim)\b/i },
    { id: 'abudawud', pattern: /\b(abu\s*da[uw]ud|abudaud|abudawud)\b/i },
    { id: 'tirmidzi', pattern: /\b(tirmidzi|tirmidhi|at-?tirmidzi)\b/i },
    { id: 'nasai', pattern: /\b(nasa'?i|an-?nasa'?i)\b/i },
    { id: 'ibnumajah', pattern: /\b(ibnu?\s*majah|ibnmajah)\b/i },
  ];

  let matchedBookId = null;
  for (const alias of bookAliases) {
    if (alias.pattern.test(q)) {
      matchedBookId = alias.id;
      break;
    }
  }

  const numMatch = q.match(/\b(\d{1,5})\b/);
  const number = numMatch ? Number(numMatch[1]) : null;
  return { matchedBookId, number };
}

function passesFilters(h, kitab, sahih) {
  if (kitab !== 'all' && h.kitabId !== kitab) return false;
  if (sahih === 'sahih') return h.statusSahih === 'sahih';
  if (sahih === 'sahih_hasan') return h.statusSahih === 'sahih' || h.statusSahih === 'hasan';
  return true;
}

function formatHadithResponse(h, score) {
  const judul = h.bab ? `${h.kitab} — ${h.bab}` : `${h.kitab} No. ${h.nomor}`;

  const penjelasanParts = [];
  penjelasanParts.push(`Kitab sumber: ${h.kitab} (${h.imam}), Hadits Nomor ${h.nomor}.`);
  if (h.derajatDetail) {
    penjelasanParts.push(`Keterangan Takhrij / Derajat Riwayat: ${h.derajatDetail}.`);
  }
  penjelasanParts.push(
    'Sumber data terbuka gratis & bebas royalti: gadingnst/hadith-api (MIT) dan fawazahmed0/hadith-api (Public Domain / Unlicense).'
  );

  return {
    id: `${h.kitabId}-${h.nomor}`,
    kitabId: h.kitabId,
    kitab: h.kitab,
    bab: h.bab || '-',
    nomor: h.nomor,
    judul,
    perawi: h.perawi || '-',
    derajat: h.derajat,
    statusSahih: h.statusSahih,
    matan: h.matan,
    terjemah: h.terjemah,
    penjelasan: penjelasanParts.join(' '),
    score,
  };
}

function rankAndFormat(scored, limit) {
  const gradeRank = { sahih: 3, hasan: 2, unknown: 1, daif: 0 };
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (gradeRank[b.h.statusSahih] || 0) - (gradeRank[a.h.statusSahih] || 0);
  });

  return scored.slice(0, limit).map((s) => formatHadithResponse(s.h, s.score));
}

function searchWithIndex(tokens, indexMap, kitab, sahih, isArabic, normQ) {
  const minHits = tokens.length === 1 ? 1 : Math.max(1, Math.ceil(tokens.length * 0.6));
  const candidates = [];
  hitCounts.fill(0);

  for (let i = 0; i < tokens.length; i++) {
    const posting = indexMap.get(tokens[i]);
    if (!posting) continue;
    for (let j = 0; j < posting.length; j++) {
      const docIdx = posting[j];
      const prev = hitCounts[docIdx];
      hitCounts[docIdx] = prev + 1;
      if (prev === 0) {
        candidates.push(docIdx);
      }
    }
  }

  const scored = [];
  for (let i = 0; i < candidates.length; i++) {
    const docIdx = candidates[i];
    const hits = hitCounts[docIdx];
    if (hits < minHits) continue;

    const h = allHadiths[docIdx];
    if (!passesFilters(h, kitab, sahih)) continue;

    const haystack = isArabic ? h.normArab : h.normId;
    const exactIdx = haystack.indexOf(normQ);

    if (exactIdx !== -1) {
      let score = 95;
      if (exactIdx === 0 || haystack[exactIdx - 1] === ' ') score += 3;
      if (h.statusSahih === 'sahih') score += 2;
      scored.push({ h, score: Math.min(100, score) });
    } else {
      const ratio = hits / tokens.length;
      let score = Math.round((isArabic ? 52 : 55) + ratio * 37);
      if (h.statusSahih === 'sahih') score += 2;
      scored.push({ h, score: Math.min(93, score) });
    }
  }

  return scored;
}

function searchHadiths({ keyword, kitab = 'all', sahih = 'all', limit = 15 }) {
  ensureLoaded();

  const raw = (keyword || '').trim();
  if (!raw) return { results: [], totalMatched: 0, queryType: 'empty' };

  const cacheKey = `${raw}|${kitab}|${sahih}|${limit}`;
  const cached = queryCache.get(cacheKey);
  if (cached) return cached;

  const isArabic = /[\u0600-\u06FF]/.test(raw);
  const { matchedBookId, number } = detectBookAndNumber(raw);

  // 1. Direct lookup if query specifies book + number (or number + selected kitab)
  if (number !== null && (matchedBookId || kitab !== 'all')) {
    const targetBookId = matchedBookId || kitab;
    const book = booksById.get(targetBookId);
    const exactRecord = book?.byNumber.get(number);
    if (exactRecord && passesFilters(exactRecord, targetBookId, sahih)) {
      const output = {
        results: [formatHadithResponse(exactRecord, 100)],
        totalMatched: 1,
        queryType: 'reference',
      };
      cacheResult(cacheKey, output);
      return output;
    }
  }

  // 2. Pure numeric lookup across selected books
  if (/^\d{1,5}$/.test(raw)) {
    const num = Number(raw);
    const matches = [];
    const booksToCheck = kitab !== 'all' && booksById.has(kitab) ? [booksById.get(kitab)] : [...booksById.values()];
    for (const book of booksToCheck) {
      const rec = book.byNumber.get(num);
      if (rec && passesFilters(rec, kitab, sahih)) {
        matches.push(formatHadithResponse(rec, 100));
      }
    }
    const output = {
      results: matches.slice(0, limit),
      totalMatched: matches.length,
      queryType: 'number',
    };
    cacheResult(cacheKey, output);
    return output;
  }

  const normQ = isArabic ? normalizeArabic(raw) : normalizeLatin(raw);
  if (!normQ) return { results: [], totalMatched: 0, queryType: isArabic ? 'arabic' : 'latin' };

  const tokens = [...new Set(normQ.split(' ').filter((t) => t.length >= 2))];
  const indexMap = isArabic ? arabWordIndex : latinWordIndex;

  let scored = tokens.length > 0 ? searchWithIndex(tokens, indexMap, kitab, sahih, isArabic, normQ) : [];

  // Fallback substring scan only if inverted index had 0 matches (e.g. partial subword query)
  if (scored.length === 0 && normQ.length >= 3) {
    const pool = kitab !== 'all' && booksById.has(kitab) ? booksById.get(kitab).records : allHadiths;
    for (let i = 0; i < pool.length; i++) {
      const h = pool[i];
      if (!passesFilters(h, kitab, sahih)) continue;
      const haystack = isArabic ? h.normArab : h.normId;
      if (haystack.includes(normQ)) {
        let score = 90;
        if (h.statusSahih === 'sahih') score += 3;
        scored.push({ h, score });
      }
    }
  }

  const output = {
    results: rankAndFormat(scored, limit),
    totalMatched: scored.length,
    queryType: isArabic ? 'arabic' : 'latin',
  };

  cacheResult(cacheKey, output);
  return output;
}

function cacheResult(key, value) {
  if (queryCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = queryCache.keys().next().value;
    queryCache.delete(oldestKey);
  }
  queryCache.set(key, value);
}

function getHadithByBookAndNumber(kitabId, nomor) {
  ensureLoaded();
  const book = booksById.get(kitabId);
  if (!book) return { error: 'book_not_found' };
  const record = book.byNumber.get(Number(nomor));
  if (!record) return { error: 'hadith_not_found' };
  return { data: formatHadithResponse(record, 100) };
}

module.exports = {
  ensureLoaded,
  getManifest,
  searchHadiths,
  getHadithByBookAndNumber,
};
