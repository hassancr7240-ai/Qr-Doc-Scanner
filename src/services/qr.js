import QRCode from 'qrcode';
import { config } from '../config.js';
import { isValidDocumentId, normalizeDocumentId } from '../utils/validation.js';

/**
 * QR encodes BASE_URL + "/DocumentVerification.aspx?id=" + id
 */
export function verificationUrl(id) {
  const normalized = normalizeDocumentId(id);
  return `${config.baseUrl}/DocumentVerification.aspx?id=${encodeURIComponent(normalized)}`;
}

export async function generateQrPng(id) {
  const normalized = normalizeDocumentId(id);
  if (!isValidDocumentId(normalized)) {
    const err = new Error('Malformed document id');
    err.code = 'INVALID_ID';
    throw err;
  }
  const url = verificationUrl(normalized);
  return QRCode.toBuffer(url, {
    type: 'png',
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}
