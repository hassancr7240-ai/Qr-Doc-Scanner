// Decides whether a scanned QR code is an official MFA verification link.
// Only links on this exact host are opened; anything else is flagged.
export const OFFICIAL_HOST = 'econsulate.mfa.gov.af';

// https://econsulate.mfa.gov.af  followed by end, "/", "?" or "#"
// (stops look-alikes such as econsulate.mfa.gov.af.evil.com or user@host tricks)
const OFFICIAL_LINK = /^https:\/\/econsulate\.mfa\.gov\.af(?::443)?(?:[/?#]|$)/i;

export function isOfficialLink(text) {
  if (typeof text !== 'string') return false;
  return OFFICIAL_LINK.test(text.trim());
}
