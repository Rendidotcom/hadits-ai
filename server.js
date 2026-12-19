const express = require('express');
const path = require('path');
const {
  ensureLoaded,
  getManifest,
  searchHadiths,
  getHadithByBookAndNumber,
} = require('./lib/hadits-engine');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.get('/api/books', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({
    success: true,
    manifest: getManifest(),
  });
});

app.get('/api/hadits', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');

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
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const result = getHadithByBookAndNumber(req.params.kitab, req.params.nomor);

  if (result.error === 'book_not_found') {
    return res.status(404).json({ success: false, message: 'Kitab tidak ditemukan.' });
  }
  if (result.error === 'hadith_not_found') {
    return res.status(404).json({ success: false, message: 'Nomor hadits tidak ditemukan.' });
  }

  return res.json({
    success: true,
    data: result.data,
  });
});

app.all('/api/*', (req, res) => {
  res.status(404).json({ success: false, message: 'Endpoint API tidak ditemukan.' });
});

// Static assets
app.use(express.static(path.join(__dirname), { extensions: ['html'] }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

if (require.main === module) {
  // Pre-warm database & inverted index on boot for standalone server
  ensureLoaded();
  app.listen(PORT, HOST, () => {
    console.log(`Hadits AI server running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
