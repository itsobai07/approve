# approve

**Send a client one link. They press *Approve*, or write what to change.**

[![tests](https://github.com/itsobai07/approve/actions/workflows/test.yml/badge.svg)](https://github.com/itsobai07/approve/actions/workflows/test.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<p align="center"><img src="docs/images/demo.png" alt="The studio with two pieces of work and their answers. In front of it, two phones: a client page in Arabic with two buttons, and an English one where the poster has been stamped Approved." width="100%"></p>

"The second one, but with the old colour." It was somewhere in WhatsApp, a week ago. Which one was the second one?

approve keeps that conversation next to the work. You upload a poster, a video, a PDF or a text, and send the link. Your client needs no account: they see the work, press one of two buttons, and it is stamped with the date. When you upload a new version, the link stays the same and the old answers stay visible.

- **In Arabic and English**, each page in the direction it is read
- **Runs on your own free Cloudflare account**, so nobody else keeps your clients' files
- **No dependencies**, no build step, about 400 lines. It works without scripts in the browser

## Set it up

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/itsobai07/approve)

Or from a terminal, with Node.js 22 or later:

```bash
git clone https://github.com/itsobai07/approve
cd approve
npm install
npx wrangler deploy
npx wrangler secret put PASSWORD
```

The first deploy creates the database and the file storage. `PASSWORD` opens your studio: choose a new one with at least 10 characters. To show your name on the client's page, fill in `STUDIO` in `wrangler.jsonc`.

## What fits in the free plan

| | Limit |
|---|---|
| One file | 25 MB |
| All files together | 1 GB |
| Uploads | 1,000 a day |

These are the limits of [Workers KV](https://developers.cloudflare.com/kv/platform/limits/) in December 2026. Delete old work to make room.

## Privacy

- The link is the key. It holds 24 random characters, so nobody can guess it, but **whoever has the link can open it**. Do not use it for anything that must stay secret.
- Client pages ask search engines to stay away and are not kept by caches between you and the client.
- A file is judged by its content. Web pages and SVG files are refused, because they can carry scripts.
- Ten wrong passwords close the studio for 15 minutes for that visitor. No IP address is stored, only a scrambled mark of it.
- *Delete* removes the files and every answer for good.

## Limits

- One password, one studio. There are no team accounts.
- It does not send messages. You see new answers when you open the studio.
- An approval is a note between two people who trust each other. It is not a legal signature.

## Try it on your computer

```bash
cp .dev.vars.example .dev.vars   # then write a password in it
npx wrangler dev
```

```bash
npm test
```

The tests run the real server code against SQLite, including the things that must not work: forged passes, scripts in names, files that lie about their type, and forms from other websites.

## License

[MIT](LICENSE). The typeface is [Alexandria](https://github.com/Gue3bara/Alexandria), under the [SIL Open Font License](public/Alexandria-OFL.txt).
