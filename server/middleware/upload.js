'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { badRequest } = require('../utils/http');

fs.mkdirSync(config.uploadDir, { recursive: true });

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  // Never trust the client's file name: use random names and an extension derived from the MIME type.
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXT[file.mimetype]}`),
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) =>
    EXT[file.mimetype] ? cb(null, true) : cb(badRequest('Only JPG, PNG or WebP images are allowed.')),
});

/** Checks the real file signature (the MIME type sent by the browser can be faked). */
function looksLikeImage(file) {
  const fd = fs.openSync(file.path, 'r');
  const buf = Buffer.alloc(12);
  fs.readSync(fd, buf, 0, 12, 0);
  fs.closeSync(fd);
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true; // PNG
  return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP'; // WebP
}

const publicUrl = (file) => `${config.uploadUrlPrefix}/${file.filename}`;

/** Removes an uploaded file given its public URL. Ignores seeded artwork under /images. */
function removeUpload(url) {
  if (!url || !url.startsWith(`${config.uploadUrlPrefix}/`)) return;
  const file = path.join(config.uploadDir, path.basename(url));
  try { fs.rmSync(file, { force: true }); } catch { /* file already gone or locked: not fatal */ }
}

module.exports = { upload, looksLikeImage, publicUrl, removeUpload };
