import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { TextEncoder, TextDecoder, URL, crypto: globalThis.crypto, btoa, atob };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(new URL('../core.js', import.meta.url), 'utf8'), ctx);
const C = ctx.SubsCore;
const plain = x => JSON.parse(JSON.stringify(x));

test('nothing is billed before the next charge you entered', () => {
  const s = C.normalize({ name: 'x', price: 1, day: 31, renews: '2026-10-31' });
  assert.equal(C.nextOccurrence(s, '2026-09-30'), '2026-10-31');
  assert.deepEqual(plain(C.occurrences(s, '2026-09-01', '2026-09-30')), []);
});

test('v1 records migrate: string price, day → next renewal, tags kept as a string', () => {
  const s = C.normalize({ id: 'a', name: ' Netflix ', domain: 'https://www.netflix.com/br', price: '39,90', currency: 'BRL', cycle: 'monthly', day: 31, tags: 'streaming, Casa,streaming' }, '2026-09-24');
  assert.deepEqual(plain(s), { id: 'a', name: 'Netflix', domain: 'netflix.com', price: 39.9, currency: 'BRL', cycle: 'monthly', day: 31, renews: '2026-08-31', tags: 'streaming, casa', status: 'active', notes: '' });
});

test('day 31 clamps to the last day of short months', () => {
  const s = C.normalize({ name: 'x', price: 1, cycle: 'monthly', renews: '2026-01-31' });
  assert.deepEqual(plain(C.occurrences(s, '2026-02-01', '2026-05-31')), ['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  assert.equal(C.nextOccurrence(s, '2027-02-01'), '2027-02-28');
});

test('a clamped renewal date keeps the intended day', () => {
  const s = C.normalize({ name: 'x', price: 1, day: 31, renews: '2026-02-28' });
  assert.equal(s.day, 31);
  assert.deepEqual(plain(C.occurrences(s, '2026-03-01', '2026-03-31')), ['2026-03-31']);
});

test('yearly plans renew on their month, weekly every 7 days', () => {
  const y = C.normalize({ name: 'y', price: 120, cycle: 'yearly', renews: '2026-03-15' });
  assert.deepEqual(plain(C.occurrences(y, '2026-01-01', '2027-12-31')), ['2026-03-15', '2027-03-15']);
  const w = C.normalize({ name: 'w', price: 10, cycle: 'weekly', renews: '2026-09-01' });
  assert.deepEqual(plain(C.occurrences(w, '2026-09-10', '2026-09-30')), ['2026-09-15', '2026-09-22', '2026-09-29']);
  assert.equal(C.monthlyValue(w).toFixed(4), (10 * 52 / 12).toFixed(4));
  assert.equal(C.monthlyValue(y), 10);
});

test('import rejects junk, accepts arrays and {subs:[…]}, never throws', () => {
  assert.deepEqual(plain(C.parseImport('not json').errors), ['json']);
  assert.deepEqual(plain(C.parseImport('{"a":1}').errors), ['shape']);
  const r = C.parseImport(JSON.stringify([{ name: 'ok', price: '5' }, { price: 3 }, null, { name: '<img src=x onerror=alert(1)>', price: 'abc', currency: 'XXX', cycle: 'daily' }]));
  assert.equal(r.items.length, 2);
  assert.deepEqual(plain(r.errors), [2, 3]);
  assert.equal(r.items[1].price, 0);
  assert.equal(r.items[1].currency, 'BRL');
  assert.equal(r.items[1].cycle, 'monthly');
  assert.equal(C.parseImport(JSON.stringify({ subs: [{ name: 'z' }] })).items.length, 1);
});

test('domains are reduced to a bare hostname or dropped', () => {
  assert.equal(C.cleanDomain('AWS.amazon.com/console'), 'aws.amazon.com');
  assert.equal(C.cleanDomain('javascript:alert(1)'), '');
  assert.equal(C.cleanDomain('"><script>'), '');
});

test('ICS is valid RFC 5545: CRLF, UID, DTSTAMP, real dates, VALARM, folding, escaping', () => {
  const subs = [
    C.normalize({ id: 'm31', name: 'Hosting; VPS, EU', price: 10, currency: 'USD', day: 31, renews: '2026-10-31', tags: 'infra, work', notes: 'line1\nline2' }),
    C.normalize({ id: 'y1', name: 'Domain', price: 80, cycle: 'yearly', renews: '2027-02-10' }),
    C.normalize({ id: 'p1', name: 'Paused', price: 5, renews: '2026-10-01', status: 'paused' }),
    C.normalize({ id: 'long', name: 'Assinatura com um nome bem comprido — ação, café, pão e mais coisas até passar de setenta e cinco bytes', price: 1, renews: '2026-10-05' }),
  ];
  const ics = C.toICS(subs, { today: '2026-09-30', now: new Date(Date.UTC(2026, 8, 30, 12, 0, 0)) });
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'bare LF found');
  const lines = ics.split('\r\n');
  for (const l of lines) assert.ok(new TextEncoder().encode(l).length <= 75, `line over 75 octets: ${l}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.equal((unfolded.match(/BEGIN:VEVENT/g) || []).length, 3, 'paused plans are not exported');
  assert.match(unfolded, /UID:m31@pays\.lucafchala\.com/);
  assert.match(unfolded, /DTSTAMP:20260930T120000Z/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261031\r\nDTEND;VALUE=DATE:20261101/);
  assert.match(unfolded, /RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20270210\r\nDTEND;VALUE=DATE:20270211\r\nRRULE:FREQ=YEARLY/);
  assert.match(unfolded, /SUMMARY:Hosting\\; VPS\\, EU/);
  assert.match(unfolded, /DESCRIPTION:USD 10\.00\\nline1\\nline2/);
  assert.match(unfolded, /CATEGORIES:infra,work/);
  assert.equal((unfolded.match(/BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P1D/g) || []).length, 3);
  for (const m of unfolded.matchAll(/VALUE=DATE:(\d{4})(\d{2})(\d{2})/g)) assert.ok(C.isISO(`${m[1]}-${m[2]}-${m[3]}`), `invalid date ${m[0]}`);
});

test('ISO validation rejects impossible dates', () => {
  assert.equal(C.isISO('2026-09-31'), false);
  assert.equal(C.isISO('2028-02-29'), true);
  assert.equal(C.isISO('2026-2-1'), false);
});

test('price history: an edit that changes the price records the old one', () => {
  const prev = C.normalize({ id: 'n', name: 'Netflix', price: 39.9, renews: '2026-10-05' });
  const next = C.normalize({ id: 'n', name: 'Netflix', price: 44.9, renews: '2026-10-05' });
  const rec = C.withPriceHistory(prev, next, '2026-09-24');
  assert.deepEqual(plain(rec.priceHistory), [{ date: '2026-09-24', price: 39.9, currency: 'BRL' }]);
  // an edit that keeps the price keeps the history as is
  const again = C.withPriceHistory(rec, C.normalize({ ...plain(rec), notes: 'x' }), '2026-09-25');
  assert.equal(again.priceHistory.length, 1);
  // survives a save/load round trip through normalize
  assert.deepEqual(plain(C.normalize(plain(again)).priceHistory), plain(rec.priceHistory));
});

test('price history: records without it keep the exact old shape', () => {
  const s = C.normalize({ id: 'a', name: 'x', price: 1, renews: '2026-10-01', priceHistory: [{ date: 'nope', price: 'x' }] });
  assert.equal('priceHistory' in s, false);
});

test('encrypted backup: round trip, wrong passphrase, envelope detection', async () => {
  const data = JSON.stringify([{ id: 'a', name: 'Netflix', price: 39.9 }]);
  const blob = await C.encryptBackup(data, 'correct horse battery', 100000);
  assert.equal(C.isEncryptedBackup(blob), true);
  assert.equal(C.isEncryptedBackup(data), false);
  assert.doesNotMatch(blob, /Netflix/);
  assert.equal(await C.decryptBackup(blob, 'correct horse battery'), data);
  await assert.rejects(C.decryptBackup(blob, 'wrong'), /bad-pass/);
  const tampered = JSON.parse(blob); tampered.ct = tampered.ct.slice(0, -4) + 'AAAA';
  await assert.rejects(C.decryptBackup(JSON.stringify(tampered), 'correct horse battery'), /bad-pass/);
  await assert.rejects(C.decryptBackup('{"format":"subs-backup","v":1,"kdf":{"iterations":10}}', 'x'), /bad-file/);
});

test('imported junk in name/notes is dropped, not turned into "[object Object]"', () => {
  const s = C.normalize({ name: { a: 1 }, notes: ['x'], price: 1, renews: '2026-10-01' });
  assert.equal(s.name, '');
  assert.equal(s.notes, '');
  const n = C.normalize({ name: 42, notes: 'ok', price: 1, renews: '2026-10-01' });
  assert.equal(n.name, '42');
  assert.equal(n.notes, 'ok');
});

test('AwesomeAPI answer: ask prices as numbers, anything unusable is null', () => {
  const ok = { USDBRL: { ask: '5.6812' }, EURBRL: { ask: '6.0791' } };
  assert.deepEqual(plain(C.parseAwesome(ok)), { USD: 5.6812, EUR: 6.0791, date: null });
  const quota = { status: 429, code: 'QuotaExceeded', message: 'Quota exceeded.' };
  for (const bad of [null, undefined, '', [], {}, quota, { USDBRL: ok.USDBRL }, { ...ok, EURBRL: { ask: 'x' } }, { ...ok, USDBRL: { ask: '0' } }, { ...ok, USDBRL: { ask: '-5' } }, { ...ok, EURBRL: { ask: '100' } }]) {
    assert.equal(C.parseAwesome(bad), null, JSON.stringify(bad));
  }
});

test('Frankfurter answer: EUR/BRL is the cross rate, and the older quote date is kept', () => {
  const q = (quote, rate, o = {}) => ({ date: '2026-12-22', base: 'USD', quote, rate, ...o });
  const r = C.parseFrankfurter([q('BRL', 5.6784), q('EUR', 0.93399, { date: '2026-12-21' })]);
  assert.equal(r.USD, 5.6784);
  assert.ok(Math.abs(r.EUR - 6.07972) < 1e-4, String(r.EUR));
  assert.equal(r.date, '2026-12-21');
  const eur = q('EUR', 0.9);
  for (const bad of [null, undefined, '', {}, [], [null], { message: 'not found' }, [eur], [q('BRL', 5.6)], [q('BRL', 5.6), q('EUR', 0)], [q('BRL', 0), eur], [q('BRL', -5), q('EUR', -0.9)], [q('BRL', 100), eur], [q('BRL', 90), eur], [q('BRL', 5.6, { base: 'EUR' }), eur], [q('BRL', 5.6, { date: undefined }), eur], [q('BRL', 5.6, { date: '2026-02-30' }), eur]]) {
    assert.equal(C.parseFrankfurter(bad), null, JSON.stringify(bad));
  }
});

test('saving an edit without touching the date keeps the billing day and the past charges', () => {
  const s = C.normalize({ name: 'x', price: 1, renews: '2026-10-31' });
  const next = C.nextOccurrence(s, '2026-11-10');
  assert.equal(next, '2026-11-30');
  assert.deepEqual(plain(C.keepAnchor(s, next, 'monthly', '2026-11-10')), { renews: '2026-10-31', day: 31 });
  assert.deepEqual(plain(C.keepAnchor(s, '2026-11-29', 'monthly', '2026-11-10')), { renews: '2026-11-29' });
  assert.deepEqual(plain(C.keepAnchor(s, next, 'yearly', '2026-11-10')), { renews: next });
  assert.deepEqual(plain(C.keepAnchor(null, next, 'monthly', '2026-11-10')), { renews: next });
});

test('.ics: a yearly charge on Feb 29 repeats every year, and a lone CR is escaped', () => {
  const ics = C.toICS([C.normalize({ name: 'a\rX-EVIL:1', price: 1, cycle: 'yearly', renews: '2028-02-29' })], { today: '2028-01-01' });
  assert.match(ics, /RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1/);
  assert.doesNotMatch(ics, /\r(?!\n)/);
});
