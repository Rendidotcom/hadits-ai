import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const gzip = promisify(zlib.gzip);

const BOOKS = [
  {
    id: 'bukhari',
    name: 'Shahih al-Bukhari',
    imam: 'Imam Muhammad bin Ismail al-Bukhari (w. 256 H)',
    gadingSlug: 'bukhari',
    fawazSlug: 'bukhari',
    defaultGrade: 'Shahih (Muttafaq / Imam al-Bukhari)',
    isSahihCollection: true,
  },
  {
    id: 'muslim',
    name: 'Shahih Muslim',
    imam: 'Imam Muslim bin al-Hajjaj an-Naisaburi (w. 261 H)',
    gadingSlug: 'muslim',
    fawazSlug: 'muslim',
    defaultGrade: 'Shahih (Imam Muslim)',
    isSahihCollection: true,
  },
  {
    id: 'abudawud',
    name: 'Sunan Abu Dawud',
    imam: 'Imam Abu Dawud Sulaiman as-Sijistani (w. 275 H)',
    gadingSlug: 'abu-daud',
    fawazSlug: 'abudawud',
    defaultGrade: null,
    isSahihCollection: false,
  },
  {
    id: 'tirmidzi',
    name: "Jami' at-Tirmidzi",
    imam: 'Imam Muhammad bin Isa at-Tirmidzi (w. 279 H)',
    gadingSlug: 'tirmidzi',
    fawazSlug: 'tirmidhi',
    defaultGrade: null,
    isSahihCollection: false,
  },
  {
    id: 'nasai',
    name: "Sunan an-Nasa'i",
    imam: "Imam Ahmad bin Syu'aib an-Nasa'i (w. 303 H)",
    gadingSlug: 'nasai',
    fawazSlug: 'nasai',
    defaultGrade: null,
    isSahihCollection: false,
  },
  {
    id: 'ibnumajah',
    name: 'Sunan Ibnu Majah',
    imam: 'Imam Muhammad bin Yazid Ibnu Majah (w. 273 H)',
    gadingSlug: 'ibnu-majah',
    fawazSlug: 'ibnmajah',
    defaultGrade: null,
    isSahihCollection: false,
  },
];

function normalizeFullText(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[\[\]"'.,;:!?()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeHeadTailKey(norm) {
  if (!norm) return '';
  const head = norm.slice(0, 60);
  const tail = norm.slice(-100);
  return `${head}|${tail}`;
}

function normalizeArabicKey(text) {
  return (text || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function translateSectionTitle(title) {
  if (!title) return '';
  const clean = title.trim();
  const map = [
    [/^Introduction$/i, 'Muqaddimah (Pendahuluan)'],
    [/^Revelation$/i, 'Kitab Wahyu'],
    [/^Belief$/i, 'Kitab Iman'],
    [/^Knowledge$/i, 'Kitab Ilmu'],
    [/^Ablutions.*$/i, 'Kitab Wudhu'],
    [/^Bathing.*$/i, 'Kitab Mandi (Ghusl)'],
    [/^Menstrual.*$/i, 'Kitab Haid'],
    [/^Rubbing hands and feet.*$/i, 'Kitab Tayammum'],
    [/^Prayers.*$/i, 'Kitab Shalat'],
    [/^Times of the Prayers$/i, 'Kitab Waktu-Waktu Shalat'],
    [/^Call to Prayers.*$/i, 'Kitab Adzan'],
    [/^Friday Prayer$/i, 'Kitab Shalat Jumat'],
    [/^Fear Prayer$/i, 'Kitab Shalat Khauf'],
    [/^The Two Festivals.*$/i, 'Kitab Dua Hari Raya (Idain)'],
    [/^Witr Prayer$/i, 'Kitab Shalat Witir'],
    [/^Invoking Allah for Rain.*$/i, 'Kitab Shalat Istisqa'],
    [/^Eclipses$/i, 'Kitab Shalat Gerhana'],
    [/^Prostration during Recital.*$/i, 'Kitab Sujud Tilawah'],
    [/^Shortening the Prayers.*$/i, 'Kitab Mengqashar Shalat'],
    [/^Prayer at Night.*$/i, 'Kitab Shalat Malam (Tahajjud)'],
    [/^Virtues of Prayer.*$/i, 'Kitab Keutamaan Shalat di Masjid Makkah & Madinah'],
    [/^Actions while Praying$/i, 'Kitab Perbuatan dalam Shalat'],
    [/^Forgetfulness in Prayer$/i, 'Kitab Sujud Sahwi'],
    [/^Funerals.*$/i, 'Kitab Jenazah'],
    [/^Obligatory Charity Tax.*$/i, 'Kitab Zakat'],
    [/^Hajj.*$/i, 'Kitab Haji'],
    [/^`Umrah.*$/i, 'Kitab Umrah'],
    [/^Fasting$/i, 'Kitab Puasa'],
    [/^Praying at Night in Ramadaan.*$/i, 'Kitab Shalat Tarawih'],
    [/^Virtues of the Night of Qadr$/i, 'Kitab Keutamaan Lailatul Qadar'],
    [/^Retiring to a Mosque.*$/i, "Kitab I'tikaf"],
    [/^Sales and Trade$/i, 'Kitab Jual Beli'],
    [/^The Book of Faith$/i, 'Kitab Iman'],
    [/^The Book of Purification$/i, 'Kitab Thaharah (Bersuci)'],
    [/^The Book of Menstruation$/i, 'Kitab Haid'],
    [/^The Book of Prayers$/i, 'Kitab Shalat'],
    [/^The Book of Mosques and Places of Prayer$/i, 'Kitab Masjid dan Tempat Shalat'],
    [/^The Book of Prayer - Travellers$/i, 'Kitab Shalat Musafir'],
    [/^The Book of Prayer - Friday$/i, 'Kitab Shalat Jumat'],
    [/^The Book of Prayer - Two Eids$/i, 'Kitab Shalat Dua Hari Raya'],
    [/^The Book of Prayer - Rain$/i, 'Kitab Shalat Istisqa'],
    [/^The Book of Prayer - Eclipses$/i, 'Kitab Shalat Gerhana'],
    [/^The Book of Prayer - Funerals$/i, 'Kitab Jenazah'],
    [/^The Book of Zakat$/i, 'Kitab Zakat'],
    [/^The Book of Fasting$/i, 'Kitab Puasa'],
    [/^The Book of I'tikaf$/i, "Kitab I'tikaf"],
    [/^The Book of Pilgrimage$/i, 'Kitab Haji'],
    [/^The Book of Marriage$/i, 'Kitab Nikah'],
    [/^The Book of Divorce$/i, 'Kitab Talak'],
    [/^The Book of Transactions$/i, 'Kitab Jual Beli (Muamalah)'],
    [/^The Book Pertaining to the Remembrance of Allah.*$/i, 'Kitab Dzikir, Doa, Taubat & Istighfar'],
    [/^Purification \(Kitab Al-Taharah\)$/i, 'Kitab Thaharah (Bersuci)'],
    [/^Prayer \(Kitab Al-Salat\)$/i, 'Kitab Shalat'],
  ];
  for (const [regex, idTitle] of map) {
    if (regex.test(clean)) return idTitle;
  }
  return clean;
}

function extractPerawi(indText) {
  if (!indText) return '';
  const matches = [...indText.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim());
  if (matches.length === 0) return '';
  return matches[matches.length - 1];
}

function formatGrade(grades, isSahihCollection, defaultGrade) {
  if (isSahihCollection) {
    return {
      derajat: 'Shahih',
      derajatDetail: defaultGrade,
      statusSahih: 'sahih',
    };
  }
  if (!Array.isArray(grades) || grades.length === 0) {
    return {
      derajat: 'Belum Terklasifikasi',
      derajatDetail: 'Belum tersedia keterangan takhrij pada indeks',
      statusSahih: 'unknown',
    };
  }

  const priority = ['Al-Albani', 'Shuaib Al Arnaut', 'Zubair Ali Zai', 'Darussalam'];
  const sorted = [...grades].sort((a, b) => {
    const ia = priority.indexOf(a.name);
    const ib = priority.indexOf(b.name);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const primary = sorted[0]?.grade || '';
  const lower = primary.toLowerCase();
  let statusSahih = 'unknown';
  let derajat = primary;

  if (lower.includes('daif') || lower.includes('dhaif') || lower.includes('mawdu') || lower.includes('munkar') || lower.includes('shadh')) {
    statusSahih = 'daif';
    derajat = lower.includes('mawdu') ? `Maudhu' (${primary})` : `Dha'if (${primary})`;
  } else if (lower.includes('sahih') || lower.includes('authentic')) {
    statusSahih = 'sahih';
    derajat = lower.includes('hasan') ? `Hasan Shahih (${primary})` : `Shahih (${primary})`;
  } else if (lower.includes('hasan')) {
    statusSahih = 'hasan';
    derajat = `Hasan (${primary})`;
  }

  const detail = sorted.map((g) => `${g.name}: ${g.grade}`).join(' | ');
  return { derajat, derajatDetail: detail, statusSahih };
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

async function main() {
  const outDir = path.join(process.cwd(), 'data', 'kutubus-sittah');
  await fs.mkdir(outDir, { recursive: true });

  const manifestBooks = [];
  let grandTotal = 0;

  for (const book of BOOKS) {
    console.log(`Downloading ${book.name}...`);
    const [gadingData, fawazInd, fawazAra] = await Promise.all([
      fetchJson(`https://raw.githubusercontent.com/gadingnst/hadith-api/master/books/${book.gadingSlug}.json`),
      fetchJson(`https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ind-${book.fawazSlug}.min.json`),
      fetchJson(`https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ara-${book.fawazSlug}.min.json`),
    ]);

    const sections = fawazInd?.metadata?.sections || fawazAra?.metadata?.sections || {};

    const fIndExact = new Map();
    const fIndHeadTail = new Map();
    for (const h of fawazInd.hadiths || []) {
      if (h.text && h.text.trim()) {
        const norm = normalizeFullText(h.text);
        if (!fIndExact.has(norm)) fIndExact.set(norm, h);
        const ht = makeHeadTailKey(norm);
        if (!fIndHeadTail.has(ht)) fIndHeadTail.set(ht, h);
      }
    }

    const fAraByNum = new Map();
    const fAraByTail = new Map();
    for (const h of fawazAra.hadiths || []) {
      fAraByNum.set(h.hadithnumber, h);
      if (h.text && h.text.trim()) {
        const normA = normalizeArabicKey(h.text);
        const tailA = normA.slice(-90);
        if (tailA.length > 20 && !fAraByTail.has(tailA)) fAraByTail.set(tailA, h);
      }
    }

    let sahihCount = 0;
    let hasanCount = 0;
    let daifCount = 0;
    let unknownCount = 0;
    let emptyArab = 0;
    let emptyInd = 0;

    const records = gadingData.map((item) => {
      const matan = (item.arab || '').trim();
      const terjemah = (item.id || '').trim();
      if (!matan) emptyArab++;
      if (!terjemah) emptyInd++;

      const norm = normalizeFullText(terjemah);
      const ht = makeHeadTailKey(norm);
      let fIndMatch = fIndExact.get(norm) || fIndHeadTail.get(ht);
      let fAraMatch = fIndMatch ? fAraByNum.get(fIndMatch.hadithnumber) : null;

      if (!fAraMatch && matan) {
        const tailA = normalizeArabicKey(matan).slice(-90);
        if (tailA.length > 20) {
          fAraMatch = fAraByTail.get(tailA) || null;
        }
      }

      const grades = (fIndMatch?.grades?.length ? fIndMatch.grades : fAraMatch?.grades) || [];
      const gradeInfo = formatGrade(grades, book.isSahihCollection, book.defaultGrade);

      if (gradeInfo.statusSahih === 'sahih') sahihCount++;
      else if (gradeInfo.statusSahih === 'hasan') hasanCount++;
      else if (gradeInfo.statusSahih === 'daif') daifCount++;
      else unknownCount++;

      const refBook = fIndMatch?.reference?.book ?? fAraMatch?.reference?.book;
      const rawSection = refBook !== undefined && sections[String(refBook)] ? sections[String(refBook)] : '';
      const bab = translateSectionTitle(rawSection);
      const perawi = extractPerawi(terjemah);

      return {
        n: item.number,
        a: matan,
        t: terjemah,
        p: perawi,
        b: bab,
        d: gradeInfo.derajat,
        dd: gradeInfo.derajatDetail,
        s: gradeInfo.statusSahih,
      };
    });

    const payload = {
      id: book.id,
      name: book.name,
      imam: book.imam,
      total: records.length,
      records,
    };

    const jsonStr = JSON.stringify(payload);
    const gz = await gzip(Buffer.from(jsonStr, 'utf8'), { level: 9 });
    await fs.writeFile(path.join(outDir, `${book.id}.json.gz`), gz);

    grandTotal += records.length;
    manifestBooks.push({
      id: book.id,
      name: book.name,
      imam: book.imam,
      total: records.length,
      emptyArab,
      emptyInd,
      sahihCount,
      hasanCount,
      daifCount,
      unknownCount,
      gzipKB: Math.round(gz.length / 1024),
    });

    console.log(
      `Saved ${book.id}.json.gz (${Math.round(gz.length / 1024)} KB) — ${records.length} hadits (sahih: ${sahihCount}, hasan: ${hasanCount}, daif: ${daifCount}, unknown: ${unknownCount})`
    );
  }

  const manifest = {
    title: 'Database Kutubus Sittah Lengkap (Arab & Terjemahan Indonesia)',
    totalHadits: grandTotal,
    totalKitab: manifestBooks.length,
    sources: [
      {
        name: 'gadingnst/hadith-api',
        url: 'https://github.com/gadingnst/hadith-api',
        license: 'MIT License (Gratis & Bebas Royalti)',
      },
      {
        name: 'fawazahmed0/hadith-api',
        url: 'https://github.com/fawazahmed0/hadith-api',
        license: 'The Unlicense / Public Domain (Gratis & Bebas Royalti)',
      },
    ],
    books: manifestBooks,
    generatedAt: new Date().toISOString(),
  };

  await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nDone! Total Kutubus Sittah: ${grandTotal} hadits across 6 books.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
