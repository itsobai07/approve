// Everything that is remembered, except the files themselves.
const TABLES = [
  'CREATE TABLE IF NOT EXISTS proofs (key TEXT PRIMARY KEY, title TEXT NOT NULL, client TEXT NOT NULL, lang TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS versions (proof TEXT NOT NULL, n INTEGER NOT NULL, kind TEXT NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (proof, n))',
  'CREATE TABLE IF NOT EXISTS answers (id INTEGER PRIMARY KEY, proof TEXT NOT NULL, n INTEGER NOT NULL, answer TEXT NOT NULL, note TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS answers_of ON answers (proof)',
  'CREATE TABLE IF NOT EXISTS tries (visitor TEXT NOT NULL, at INTEGER NOT NULL)',
];
const QUARTER = 15 * 60000;
const ready = new WeakSet();

export async function open(db) {
  if (!ready.has(db)) {
    await db.batch(TABLES.map((sql) => db.prepare(sql)));
    ready.add(db);
  }
  const run = (sql, ...values) => db.prepare(sql).bind(...values).run();
  const rows = async (sql, ...values) => (await db.prepare(sql).bind(...values).all()).results;
  const whole = (proof, versions, answers) => ({ ...proof, versions: versions.filter((v) => v.proof === proof.key), answers: answers.filter((a) => a.proof === proof.key) });

  return {
    async proof(key) {
      const [proof] = await rows('SELECT * FROM proofs WHERE key = ?', key);
      if (!proof) return null;
      const all = whole(proof, await rows('SELECT * FROM versions WHERE proof = ? ORDER BY n', key), await rows('SELECT * FROM answers WHERE proof = ? ORDER BY id', key));
      return all.versions.length ? all : null;
    },
    // shortcut: the newest 200 are listed, add pages when an office keeps more than that
    async all() {
      const newest = 'SELECT key FROM proofs ORDER BY at DESC LIMIT 200';
      const [proofs, versions, answers] = await Promise.all([
        rows('SELECT * FROM proofs ORDER BY at DESC LIMIT 200'),
        rows(`SELECT * FROM versions WHERE proof IN (${newest}) ORDER BY n`),
        rows(`SELECT * FROM answers WHERE proof IN (${newest}) ORDER BY id`),
      ]);
      return proofs.map((p) => whole(p, versions, answers)).filter((p) => p.versions.length);
    },
    addProof: (key, title, client, lang) => run('INSERT INTO proofs VALUES (?, ?, ?, ?, ?)', key, title, client, lang, Date.now()),
    addVersion: (key, n, v) => run('INSERT INTO versions VALUES (?, ?, ?, ?, ?, ?, ?, ?)', key, n, v.kind, v.type, v.name, v.text, v.note, Date.now()),
    addAnswer: (key, n, answer, note, name) => run('INSERT INTO answers (proof, n, answer, note, name, at) VALUES (?, ?, ?, ?, ?, ?)', key, n, answer, note, name, Date.now()),
    remove: (key) => db.batch(['answers WHERE proof', 'versions WHERE proof', 'proofs WHERE key'].map((where) => db.prepare(`DELETE FROM ${where} = ?`).bind(key))),
    async tries(visitor) {
      await run('DELETE FROM tries WHERE at < ?', Date.now() - QUARTER);
      return (await rows('SELECT count(*) AS n FROM tries WHERE visitor = ?', visitor))[0].n;
    },
    addTry: (visitor) => run('INSERT INTO tries VALUES (?, ?)', visitor, Date.now()),
  };
}
