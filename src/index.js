// approve: one link per piece of work, and two buttons for the client.
//   /            the studio: your list, behind a password
//   /p/<key>     what the client opens; the key can not be guessed, so the link is the only pass they need
import { clientPage, loginPage, messagePage, studioPage } from './pages.js';
import { open } from './store.js';
import { fileType } from './files.js';

const MAX_FILE = 25 * 1024 * 1024; // the most one entry in Workers KV can hold
const DAY = 86400000;
const HEADERS = {
  'content-security-policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'same-origin', // the address of a client page is a key, so other websites never see it
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
  'cache-control': 'private, no-store',
};

const html = (body, status = 200) => new Response(body, { status, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8' } });
const goTo = (where, headers = {}) => new Response(null, { status: 303, headers: { ...HEADERS, location: where, ...headers } });
const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** What went wrong, in words the person in front of the page can act on. */
class Problem extends Error {
  constructor(status, name) { super(name); this.status = status; }
}

async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
}

// Comparing two signatures instead of the texts gives nothing away about where they differ.
async function same(a, b) {
  const once = crypto.randomUUID();
  return (await sign(once, a)) === (await sign(once, b));
}

async function signedIn(request, env) {
  const [, until, mark] = /(?:^|; )studio=(\d+)\.([\w-]+)/.exec(request.headers.get('cookie') || '') || [];
  return !!until && Number(until) > Date.now() && same(mark, await sign(env.PASSWORD, `studio ${until}`));
}

async function login(request, env, store) {
  const form = await request.formData();
  const visitor = await sign(env.PASSWORD, `try ${request.headers.get('cf-connecting-ip') || ''}`); // no addresses are stored
  if (await store.tries(visitor) >= 10) throw new Problem(429, 'wait');
  if (!(await same(clean(form.get('password'), 200), env.PASSWORD))) {
    await store.addTry(visitor);
    return html(loginPage({ wrong: true }), 401);
  }
  const until = Date.now() + 30 * DAY;
  return goTo('/', { 'set-cookie': `studio=${until}.${await sign(env.PASSWORD, `studio ${until}`)}; Path=/; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=Lax` });
}

const newKey = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; // none that look alike
  let key = '';
  while (key.length < 24) for (const n of crypto.getRandomValues(new Uint8Array(32))) if (n < 228 && key.length < 24) key += letters[n % 57];
  return key;
};

/** Reads one version from the form: a file, or a text. */
async function readWork(form) {
  const file = form.get('file');
  const text = clean(form.get('text'), 20000);
  const note = clean(form.get('note'), 1000);
  if (file && typeof file !== 'string' && file.size) {
    if (file.size > MAX_FILE) throw new Problem(413, 'large');
    const bytes = await file.arrayBuffer();
    const type = fileType(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
    if (!type) throw new Problem(415, 'type');
    return { kind: type.split('/')[0] === 'application' ? 'pdf' : type.split('/')[0], type, name: clean(file.name, 120), bytes, note, text: '' };
  }
  if (!text) throw new Problem(400, 'empty');
  return { kind: 'text', type: '', name: '', bytes: null, note, text };
}

// Phones ask for a video in pieces, and iPhones refuse to play one that can not be served that way.
function send(bytes, type, request) {
  const headers = { ...HEADERS, 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400' };
  const size = bytes.byteLength;
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '') || [];
  if (!from && !to) return new Response(bytes, { headers });
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}` } });
}

async function client(request, env, store, key, rest) {
  const proof = await store.proof(key);
  if (!proof) throw new Problem(404, 'gone');
  const url = new URL(request.url);
  const lang = ['ar', 'en'].includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : proof.lang;

  const file = /^file\/(\d{1,4})$/.exec(rest);
  if (file && request.method === 'GET') {
    const version = proof.versions.find((v) => v.n === Number(file[1]));
    const bytes = version?.type && await env.FILES.get(`${key}/${version.n}`, 'arrayBuffer');
    if (!bytes) throw new Problem(404, 'gone');
    return send(bytes, version.type, request);
  }
  if (rest === 'answer' && request.method === 'POST') {
    const form = await request.formData();
    const latest = proof.versions.at(-1).n;
    const answer = form.get('answer');
    const note = clean(form.get('note'), 2000);
    // Someone may have left the page open while a newer version arrived. Their answer was not about that one.
    if (Number(form.get('version')) !== latest) return goTo(`/p/${key}?lang=${lang}&newer`);
    if (!['approved', 'changes'].includes(answer) || (answer === 'changes' && !note)) return goTo(`/p/${key}?lang=${lang}&say`);
    if (proof.answers.filter((a) => a.n === latest).length >= 20) throw new Problem(429, 'wait');
    await store.addAnswer(key, latest, answer, note, clean(form.get('name'), 80));
    return goTo(`/p/${key}?lang=${lang}&sent`);
  }
  if (!rest && request.method === 'GET') {
    const hint = ['newer', 'say', 'sent'].find((h) => url.searchParams.has(h));
    return html(clientPage({ proof, lang, hint, studio: env.STUDIO || '', zone: request.cf?.timezone }));
  }
  throw new Problem(404, 'gone');
}

async function studio(request, env, store, path) {
  const url = new URL(request.url);
  if (request.method === 'GET' && path === '') {
    return html(studioPage({ proofs: await store.all(), origin: url.origin, zone: request.cf?.timezone, made: url.searchParams.get('made') }));
  }
  if (request.method !== 'POST') throw new Problem(404, 'gone');
  if (path === 'logout') return goTo('/', { 'set-cookie': 'studio=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });

  const add = async (key, n, work) => {
    if (work.bytes) await env.FILES.put(`${key}/${n}`, work.bytes); // the file first: a version without its file would be a broken page
    await store.addVersion(key, n, work);
  };
  if (path === 'proofs') {
    const form = await request.formData();
    const title = clean(form.get('title'), 120);
    if (!title) throw new Problem(400, 'title');
    const work = await readWork(form);
    const key = newKey();
    await store.addProof(key, title, clean(form.get('client'), 80), form.get('lang') === 'ar' ? 'ar' : 'en');
    await add(key, 1, work);
    return goTo(`/?made=${key}#${key}`);
  }
  const [, key, what] = /^proofs\/(\w{24})\/(versions|delete)$/.exec(path) || [];
  const proof = key && await store.proof(key);
  if (!proof) throw new Problem(404, 'gone');
  if (what === 'versions') {
    await add(key, (proof.versions.at(-1)?.n || 0) + 1, await readWork(await request.formData()));
    return goTo(`/?made=${key}#${key}`);
  }
  await Promise.all(proof.versions.filter((v) => v.type).map((v) => env.FILES.delete(`${key}/${v.n}`)));
  await store.remove(key);
  return goTo('/');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const lang = /^ar\b/.test(request.headers.get('accept-language') || '') ? 'ar' : 'en';
    try {
      if (!['GET', 'POST'].includes(request.method)) throw new Problem(405, 'gone');
      // Forms on other websites must not be able to act in your name.
      if (request.method === 'POST' && request.headers.get('origin') !== url.origin) throw new Problem(403, 'elsewhere');
      const store = await open(env.DB);
      const [, key, , rest = ''] = /^\/p\/(\w{24})(\/(.*))?$/.exec(url.pathname) || [];
      if (key) return await client(request, env, store, key, rest);
      if ((env.PASSWORD || '').length < 10) return html(messagePage('setup', 'en'), 503);
      if (url.pathname === '/login' && request.method === 'POST') return await login(request, env, store);
      if (!await signedIn(request, env)) return url.pathname === '/' ? html(loginPage({})) : goTo('/');
      return await studio(request, env, store, url.pathname.slice(1));
    } catch (e) {
      if (e instanceof Problem) return html(messagePage(e.message, lang), e.status);
      console.error(e);
      return html(messagePage('broken', lang), 500);
    }
  },
};
