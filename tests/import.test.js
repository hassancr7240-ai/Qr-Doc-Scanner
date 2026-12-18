import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { withTestServer, sampleDocument, adminSession } from './helpers.js';
import { importRows, parseUpload } from '../src/services/import.js';
import { findById, createDocument } from '../src/services/documents.js';

describe('import', () => {
  it('imports valid CSV rows and reports row errors', async () => {
    await withTestServer(async () => {
      const csv = [
        'id,full_name_en,full_name_fa,full_name_ps,doc_type_en,doc_type_fa,doc_type_ps,date_hijri,date_gregorian,place_en,place_fa,place_ps,serial,status',
        '1405/1111111111111,A,آ,آ,Type,نوع,ډول,1405/01/01,2026-03-21,Kabul,کابل,کابل,S1,valid',
        'bad-id,A,آ,آ,Type,نوع,ډول,1405/01/01,2026-03-21,Kabul,کابل,کابل,S2,valid',
        '1405/2222222222222,B,ب,ب,Type,نوع,ډول,1405/01/02,2026-03-22,Herat,هرات,هرات,S3,valid',
      ].join('\n');

      const rows = await parseUpload(Buffer.from(csv, 'utf8'), 'docs.csv');
      const result = importRows(rows, 'admin');
      assert.equal(result.created, 2);
      assert.equal(result.errors.length, 1);
      assert.equal(result.errors[0].row, 3);
      assert.ok(findById('1405/1111111111111'));
      assert.ok(findById('1405/2222222222222'));
    });
  });

  it('upserts when requested', async () => {
    await withTestServer(async () => {
      createDocument(sampleDocument({ id: '1405/3333333333333', serial: 'OLD' }), 'admin');
      const rows = [
        [
          'id',
          'full_name_en',
          'full_name_fa',
          'full_name_ps',
          'doc_type_en',
          'doc_type_fa',
          'doc_type_ps',
          'date_hijri',
          'date_gregorian',
          'place_en',
          'place_fa',
          'place_ps',
          'serial',
          'status',
        ],
        [
          '1405/3333333333333',
          'Updated',
          'آ',
          'آ',
          'Type',
          'نوع',
          'ډول',
          '1405/01/01',
          '2026-03-21',
          'Kabul',
          'کابل',
          'کابل',
          'NEW',
          'valid',
        ],
      ];
      const result = importRows(rows, 'admin', { upsert: true });
      assert.equal(result.updated, 1);
      assert.equal(findById('1405/3333333333333').serial, 'NEW');
      assert.equal(findById('1405/3333333333333').full_name_en, 'Updated');
    });
  });

  it('import API requires auth', async () => {
    await withTestServer(async ({ base }) => {
      const res = await fetch(`${base}/admin/api/import`, { method: 'POST' });
      assert.equal(res.status, 401);
    });
  });

  it('import API accepts CSV for authenticated admin', async () => {
    await withTestServer(async ({ base }) => {
      const session = await adminSession(base);
      const csv = [
        'id,full_name_en,full_name_fa,full_name_ps,doc_type_en,doc_type_fa,doc_type_ps,date_hijri,date_gregorian,place_en,place_fa,place_ps,serial,status',
        '1405/4444444444444,C,ج,ج,Type,نوع,ډول,1405/02/01,2026-04-20,Kabul,کابل,کابل,S4,valid',
      ].join('\n');

      const res = await fetch(`${base}/admin/api/import?upsert=false`, {
        method: 'POST',
        headers: {
          Cookie: session.cookie,
          'x-csrf-token': session.csrf,
          'Content-Type': 'text/csv',
          'x-filename': 'docs.csv',
        },
        body: Buffer.from(csv, 'utf8'),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.created, 1);
    });
  });
});
