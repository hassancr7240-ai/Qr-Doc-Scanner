import { config } from './config.js';
import { initDb, ensureAdminUser, closeDb } from './db.js';
import { createDocument, findById } from './services/documents.js';

const samples = [
  {
    id: '1405/1234567890123',
    full_name_en: 'Ahmad Khan',
    full_name_fa: 'احمد خان',
    full_name_ps: 'احمد خان',
    doc_type_en: 'Power of Attorney',
    doc_type_fa: 'وکالت نامه',
    doc_type_ps: 'وکالت لیک',
    date_hijri: '1405/01/15',
    date_gregorian: '2026-04-04',
    place_en: 'Kabul',
    place_fa: 'کابل',
    place_ps: 'کابل',
    serial: 'SN-1001',
    status: 'valid',
  },
  {
    id: '1405/9876543210987',
    full_name_en: 'Fatima Rahimi',
    full_name_fa: 'فاطمه رحیمی',
    full_name_ps: 'فاطمه رحيمي',
    doc_type_en: 'Birth Certificate Attestation',
    doc_type_fa: 'تصدیق سند تولد',
    doc_type_ps: 'د زیږون سند تصدیق',
    date_hijri: '1404/11/02',
    date_gregorian: '2026-01-22',
    place_en: 'Herat',
    place_fa: 'هرات',
    place_ps: 'هرات',
    serial: 'SN-2044',
    status: 'revoked',
  },
];

async function main() {
  initDb({ dbFile: config.dbFile });
  await ensureAdminUser();
  for (const doc of samples) {
    if (findById(doc.id)) {
      console.log('exists', doc.id);
      continue;
    }
    createDocument(doc, 'seed');
    console.log('created', doc.id);
  }
  closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
