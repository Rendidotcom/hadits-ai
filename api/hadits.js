const { searchHadiths } = require('../lib/hadits-engine');

module.exports = function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400');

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
};
