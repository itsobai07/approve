import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { fileType } from '../src/files.js';

// The two Cloudflare services, played by SQLite and a Map.
function cloudflare() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql, values = []) => ({
    bind: (...v) => prepare(sql, v),
    run: async () => db.prepare(sql).run(...values),
    all: async () => ({ results: db.prepare(sql).all(...values) }),
  });
  const files = new Map();
  return {
    PASSWORD: 'correct horse battery',
    DB: { prepare, batch: async (list) => { for (const s of list) await s.run(); } },
    FILES: { put: async (k, v) => { files.set(k, v); }, get: async (k) => files.get(k) || null, delete: async (k) => { files.delete(k); } },
    files,
  };
}

const HOME = 'https://approve.example';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...Array(200).fill(7)]);

function office(env = cloudflare()) {
  let cookie = '';
  const go = async (path, fields, headers = {}) => {
    let body;
    if (fields) { body = new FormData(); for (const [k, v] of Object.entries(fields)) body.append(k, v); }
    const r = await worker.fetch(new Request(HOME + path, { method: fields ? 'POST' : 'GET', body, headers: { cookie, ...(fields && { origin: HOME }), ...headers } }), env);
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, to: r.headers.get('location'), headers: r.headers, text: r.headers.get('content-type')?.startsWith('text/html') ? await r.text() : null, raw: r };
  };
  return { env, go, signIn: () => go('/login', { password: env.PASSWORD }), signOut: () => { cookie = ''; } };
}

const image = (bytes = PNG, name = 'poster.png') => new File([bytes], name, { type: 'image/png' });
async function sent(o, fields = {}) {
  await o.signIn();
  const r = await o.go('/proofs', { title: 'Spring poster', client: 'Rose House', lang: 'en', file: image(), ...fields });
  assert.strictEqual(r.status, 303, r.text);
  return /made=(\w{24})/.exec(r.to)[1];
}

test('the studio stays closed without the password', async () => {
  const o = office();
  assert.match((await o.go('/')).text, /type="password"/);
  assert.strictEqual((await o.go('/proofs', { title: 'x', text: 'y' })).to, '/');
  assert.strictEqual((await o.go('/login', { password: 'wrong' })).status, 401);
  const inside = await o.signIn();
  assert.match(inside.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.match((await o.go('/')).text, /Send something for approval/);
});

test('a forged or expired pass does not open it', async () => {
  const o = office();
  await o.signIn();
  o.signOut();
  for (const cookie of ['studio=99999999999999.abc', 'studio=1.abc', 'studio=x']) assert.match((await o.go('/', null, { cookie })).text, /type="password"/);
});

test('ten wrong passwords close the door for a while, for that visitor only', async () => {
  const o = office();
  const from = (ip) => ({ 'cf-connecting-ip': ip });
  for (let i = 0; i < 10; i++) assert.strictEqual((await o.go('/login', { password: 'no' }, from('1.1.1.1'))).status, 401);
  assert.strictEqual((await o.go('/login', { password: o.env.PASSWORD }, from('1.1.1.1'))).status, 429);
  assert.strictEqual((await o.go('/login', { password: o.env.PASSWORD }, from('2.2.2.2'))).status, 303);
});

test('it refuses to run without a proper password', async () => {
  const o = office({ ...cloudflare(), PASSWORD: 'short' });
  const r = await o.go('/');
  assert.strictEqual(r.status, 503);
  assert.match(r.text, /secret put PASSWORD/);
});

test('from the link to the stamp', async () => {
  const o = office();
  const key = await sent(o);
  o.signOut(); // the client has no account
  const page = await o.go(`/p/${key}`);
  assert.match(page.text, /Spring poster/);
  assert.match(page.text, /First version/);
  assert.doesNotMatch(page.text, /Rose House/, 'the client name is for the studio only');
  assert.doesNotMatch(page.text, /class="stamp/);
  const file = await o.go(`/p/${key}/file/1`);
  assert.strictEqual(file.headers.get('content-type'), 'image/png');
  assert.strictEqual((await file.raw.arrayBuffer()).byteLength, PNG.length);
  const answer = await o.go(`/p/${key}/answer?lang=en`, { version: '1', answer: 'approved', name: 'Lina' });
  assert.strictEqual(answer.to, `/p/${key}?lang=en&sent`);
  assert.match((await o.go(answer.to)).text, /class="stamp fresh"><b>Approved<\/b>.*by Lina/s);
  await o.signIn();
  assert.match((await o.go('/')).text, /class="approved[^]*Approved .* by Lina/);
});

test('a change needs words, and the next version asks again', async () => {
  const o = office();
  const key = await sent(o);
  assert.match((await o.go(`/p/${key}/answer`, { version: '1', answer: 'changes', note: '  ' })).to, /&say$/);
  await o.go(`/p/${key}/answer`, { version: '1', answer: 'changes', note: 'The second one, but with the old colour' });
  assert.match((await o.go('/')).text, /The second one, but with the old colour/);
  await o.go(`/proofs/${key}/versions`, { text: 'New wording' });
  const page = (await o.go(`/p/${key}`)).text;
  assert.match(page, /Version 2 of 2/);
  assert.match(page, /New wording/);
  assert.match(page, /with the old colour/, 'what was said before stays visible');
  assert.match((await o.go(`/p/${key}/answer`, { version: '1', answer: 'approved' })).to, /&newer$/, 'an answer about an old version does not count for the new one');
  assert.match((await o.go('/')).text, /class="waiting/);
});

test('the page speaks Arabic', async () => {
  const o = office();
  const key = await sent(o, { lang: 'ar' });
  const page = (await o.go(`/p/${key}`)).text;
  assert.match(page, /<html lang="ar" dir="rtl">/);
  assert.match(page, /موافق/);
  assert.match((await o.go(`/p/${key}?lang=en`)).text, /<html lang="en" dir="ltr">/);
});

test('what people type is shown, never run', async () => {
  const o = office();
  const evil = '"><script>alert(1)</script>';
  const key = await sent(o, { title: evil, note: evil });
  await o.go(`/p/${key}/answer`, { version: '1', answer: 'changes', note: evil, name: evil });
  for (const text of [(await o.go(`/p/${key}`)).text, (await o.go('/')).text]) assert.doesNotMatch(text, /<script>alert/);
});

test('files are judged by their content, not by their name', async () => {
  const o = office();
  await o.signIn();
  const page = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
  assert.strictEqual((await o.go('/proofs', { title: 'x', file: image(page, 'nice.png') })).status, 415);
  assert.strictEqual((await o.go('/proofs', { title: 'x', file: image(new TextEncoder().encode('<svg onload="x()">'), 'a.svg') })).status, 415);
  assert.strictEqual((await o.go('/proofs', { title: 'x' })).status, 400);
  const mp4 = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode('ftypisom')]);
  assert.strictEqual(fileType(mp4), 'video/mp4');
});

test('a video can be fetched in pieces', async () => {
  const o = office();
  const key = await sent(o);
  const part = async (range) => { const r = await o.go(`/p/${key}/file/1`, null, { range }); return [r.status, r.headers.get('content-range'), (await r.raw.arrayBuffer()).byteLength]; };
  assert.deepStrictEqual(await part('bytes=0-1'), [206, 'bytes 0-1/208', 2]);
  assert.deepStrictEqual(await part('bytes=200-'), [206, 'bytes 200-207/208', 8]);
  assert.deepStrictEqual(await part('bytes=-5'), [206, 'bytes 203-207/208', 5]);
  assert.strictEqual((await part('bytes=900-'))[0], 416);
});

test('other websites can not act in your name', async () => {
  const o = office();
  const key = await sent(o);
  assert.strictEqual((await o.go(`/proofs/${key}/delete`, { x: '' }, { origin: 'https://evil.example' })).status, 403);
  assert.strictEqual((await o.go(`/p/${key}`)).status, 200);
});

test('deleting removes the files and the answers', async () => {
  const o = office();
  const key = await sent(o);
  assert.strictEqual(o.env.files.size, 1);
  assert.strictEqual((await o.go(`/proofs/${key}/delete`, { x: '' })).to, '/');
  assert.strictEqual(o.env.files.size, 0);
  assert.strictEqual((await o.go(`/p/${key}`)).status, 404);
  assert.strictEqual((await o.go(`/p/${'A'.repeat(24)}`)).status, 404);
});

test('nothing is kept by caches or search engines', async () => {
  const o = office();
  const key = await sent(o);
  const { headers } = await o.go(`/p/${key}`);
  assert.match(headers.get('cache-control'), /private, no-store/);
  assert.match(headers.get('x-robots-tag'), /noindex/);
  assert.match(headers.get('content-security-policy'), /default-src 'none'/);
});
