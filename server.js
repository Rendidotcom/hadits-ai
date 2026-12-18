const express = require('express');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const DATA_DIR = path.join(__dirname, 'data', 'kutubus-sittah');

function normalizeArabic(text) {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLatin(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Load Kutubus Sittah compressed datasets into memory
let manifest = null;
const booksById = new Map();
const allHadiths = [];

function loadDatabase() {
  const manifestPath = path.join(DATA_DIR, 'manifest.json');
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  for (const bookMeta of manifest.books) {
    const gzPath = path.join(DATA_DIR, `${bookMeta.id}.json.gz`);
    const gzBuffer = fs.readFileSync(gzPath);
    const json = JSON.parse(zlib.gunzipSync(gzBuffer).toString('utf8'));

    const indexedRecords = json.records.map((rec) => {
      const entry = {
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
        normArab: normalizeArabic(rec.a),
        normId: normalizeLatin(`${rec.t} ${rec.p} ${rec.b}`),
      };
      allHadiths.push(entry);
      return entry;
    });

    booksById.set(json.id, {
      ...bookMeta,
      byNumber: new Map(indexedRecords.map((r) => [r.nomor, r])),
      records: indexedRecords,
    });
  }

  console.log(
    `Loaded Kutubus Sittah database: ${allHadiths.length} hadiths across ${booksById.size} books.`
  );
}

loadDatabase();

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

function formatHadithResponse(h, score) {
  const judul = h.bab
    ? `${h.kitab} — ${h.bab}`
    : `${h.kitab} No. ${h.nomor}`;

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

function searchHadiths({ keyword, kitab = 'all', sahih = 'all', limit = 15 }) {
  const raw = (keyword || '').trim();
  if (!raw) return { results: [], totalMatched: 0, queryType: 'empty' };

  const isArabic = /[\u0600-\u06FF]/.test(raw);
  const { matchedBookId, number } = detectBookAndNumber(raw);

  // Filter pool by kitab and sahih grade
  const pool =
    kitab !== 'all' && booksById.has(kitab)
      ? booksById.get(kitab).records
      : allHadiths;

  const filteredPool = pool.filter((h) => {
    if (sahih === 'sahih') return h.statusSahih === 'sahih';
    if (sahih === 'sahih_hasan') return h.statusSahih === 'sahih' || h.statusSahih === 'hasan';
    return true;
  });

  // 1. Direct lookup if query specifies book + number (or just a number with a selected kitab)
  if (number !== null && (matchedBookId || kitab !== 'all')) {
    const targetBookId = matchedBookId || kitab;
    const book = booksById.get(targetBookId);
    const exactRecord = book?.byNumber.get(number);
    if (exactRecord) {
      const passesGrade =
        sahih === 'all' ||
        (sahih === 'sahih' && exactRecord.statusSahih === 'sahih') ||
        (sahih === 'sahih_hasan' &&
          (exactRecord.statusSahih === 'sahih' || exactRecord.statusSahih === 'hasan'));
      if (passesGrade) {
        return {
          results: [formatHadithResponse(exactRecord, 100)],
          totalMatched: 1,
          queryType: 'reference',
        };
      }
    }
  }

  // 2. Pure numeric lookup across selected books
  if (/^\d{1,5}$/.test(raw)) {
    const num = Number(raw);
    const numMatches = filteredPool
      .filter((h) => h.nomor === num)
      .map((h) => formatHadithResponse(h, 100));
    return {
      results: numMatches.slice(0, limit),
      totalMatched: numMatches.length,
      queryType: 'number',
    };
  }

  const scored = [];

  if (isArabic) {
    const normQ = normalizeArabic(raw);
    const tokens = normQ.split(' ').filter((t) => t.length >= 2);
    if (!normQ) return { results: [], totalMatched: 0, queryType: 'arabic' };

    for (const h of filteredPool) {
      const idx = h.normArab.indexOf(normQ);
      if (idx !== -1) {
        // Exact substring match in Arabic matan
        let score = 95;
        if (idx === 0 || h.normArab[idx - 1] === ' ') score += 3;
        if (h.statusSahih === 'sahih') score += 2;
        scored.push({ h, score: Math.min(100, score) });
        continue;
      }

      if (tokens.length >= 2) {
        let hits = 0;
        for (const tok of tokens) {
          if (h.normArab.includes(tok)) hits++;
        }
        const ratio = hits / tokens.length;
        if (ratio >= 0.6) {
          let score = Math.round(50 + ratio * 40);
          if (h.statusSahih === 'sahih') score += 2;
          scored.push({ h, score: Math.min(93, score) });
        }
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const gradeRank = { sahih: 3, hasan: 2, unknown: 1, daif: 0 };
      return (gradeRank[b.h.statusSahih] || 0) - (gradeRank[a.h.statusSahih] || 0);
    });

    return {
      results: scored.slice(0, limit).map((s) => formatHadithResponse(s.h, s.score)),
      totalMatched: scored.length,
      queryType: 'arabic',
    };
  }

  // 3. Indonesian / Latin text search
  const normQ = normalizeLatin(raw);
  const tokens = normQ.split(' ').filter((t) => t.length >= 2);
  if (!normQ) return { results: [], totalMatched: 0, queryType: 'latin' };

  for (const h of filteredPool) {
    if (h.normId.includes(normQ)) {
      let score = 95;
      if (h.statusSahih === 'sahih') score += 3;
      scored.push({ h, score: Math.min(100, score) });
      continue;
    }

    if (tokens.length >= 1) {
      let hits = 0;
      for (const tok of tokens) {
        if (h.normId.includes(tok)) hits++;
      }
      const ratio = hits / tokens.length;
      if ((tokens.length === 1 && hits === 1) || (tokens.length > 1 && ratio >= 0.6)) {
        let score = Math.round(55 + ratio * 35);
        if (h.statusSahih === 'sahih') score += 2;
        scored.push({ h, score: Math.min(92, score) });
      }
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const gradeRank = { sahih: 3, hasan: 2, unknown: 1, daif: 0 };
    return (gradeRank[b.h.statusSahih] || 0) - (gradeRank[a.h.statusSahih] || 0);
  });

  return {
    results: scored.slice(0, limit).map((s) => formatHadithResponse(s.h, s.score)),
    totalMatched: scored.length,
    queryType: 'latin',
  };
}

// API Endpoints
app.get('/api/books', (req, res) => {
  res.json({
    success: true,
    manifest,
  });
});

app.get('/api/hadits', (req, res) => {
  const keyword = String(req.query.keyword || '').trim();
  const kitab = String(req.query.kitab || 'all');
  const sahih = String(req.query.sahih || 'all');
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));

  if (!keyword) {
    return res.status(400).json({
      success: false,
      message: 'Masukkan kata kunci teks Arab, terjemahan Indonesia, atau nomor hadits.',
    });
  }

  const { results, totalMatched, queryType } = searchHadiths({
    keyword,
    kitab,
    sahih,
    limit,
  });

  if (results.length === 0) {
    return res.json({
      success: false,
      message: 'Hadits tidak ditemukan pada filter yang dipilih.',
      results: [],
      totalMatched: 0,
      queryType,
    });
  }

  return res.json({
    success: true,
    data: results[0],
    results,
    totalMatched,
    queryType,
  });
});

app.get('/api/hadits/:kitab/:nomor', (req, res) => {
  const book = booksById.get(req.params.kitab);
  const nomor = Number(req.params.nomor);
  if (!book) {
    return res.status(404).json({ success: false, message: 'Kitab tidak ditemukan.' });
  }
  const record = book.byNumber.get(nomor);
  if (!record) {
    return res.status(404).json({ success: false, message: 'Nomor hadits tidak ditemukan.' });
  }
  return res.json({
    success: true,
    data: formatHadithResponse(record, 100),
  });
});

// Static assets
app.use(express.static(path.join(__dirname), { extensions: ['html'] }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Hadits AI server running at http://${HOST}:${PORT}`);
});
