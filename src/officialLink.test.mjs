// Run with: npm test
import assert from 'node:assert/strict';
import { isOfficialLink } from './officialLink.js';

const ok = [
  'https://econsulate.mfa.gov.af/VerifyDocument.aspx?id=1405/50820141055854',
  'https://ECONSULATE.MFA.GOV.AF/DocumentVerification.aspx',
  'https://econsulate.mfa.gov.af',
];
const bad = [
  'http://econsulate.mfa.gov.af/VerifyDocument.aspx?id=1',
  'https://econsulate.mfa.gov.af.evil.com/VerifyDocument.aspx',
  'https://econsulate.mfa.gov.af@evil.com/',
  'https://evil.com/?u=https://econsulate.mfa.gov.af/',
  'https://fake-econsulate.mfa.gov.af/',
  '1405/50820141055854',
  '',
];

for (const u of ok) assert.equal(isOfficialLink(u), true, u);
for (const u of bad) assert.equal(isOfficialLink(u), false, u);
console.log(`officialLink: ${ok.length + bad.length} checks passed`);
