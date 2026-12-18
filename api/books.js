const { getManifest } = require('../lib/hadits-engine');

module.exports = function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');

  return res.json({
    success: true,
    manifest: getManifest(),
  });
};
