'use strict';
// QR PNG generation. Encodes BASE_URL + VERIFY_PATH + ?id=<id>.
const QRCode = require('qrcode');
const config = require('./config');

function qrPng(id) {
  return QRCode.toBuffer(config.verifyUrlFor(id), {
    type: 'png', width: 512, margin: 2, errorCorrectionLevel: 'M',
  });
}

/** File-name-safe form of an id: "1405/316865" becomes "1405-316865". Ids contain only digits and one slash, so this is unique. */
function safeFileName(id) {
  return String(id).replace(/[^A-Za-z0-9-]+/g, '-');
}

module.exports = { qrPng, safeFileName };
