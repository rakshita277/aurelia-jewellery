'use strict';
const config = require('../config');

function apiNotFound(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'That API endpoint does not exist.' });
  }
  next();
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  // Known, client-safe errors
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
  }
  // Upload errors from multer
  if (err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Each image must be 5 MB or smaller.'
      : err.code === 'LIMIT_FILE_COUNT' ? 'You can upload up to 6 images at a time.'
      : 'The upload could not be processed.';
    return res.status(400).json({ error: msg });
  }
  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large.' });
  }
  console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({
    error: 'Something went wrong on our side. Please try again.',
    ...(config.isProd ? {} : { detail: err.message }),
  });
}

module.exports = { apiNotFound, errorHandler };
