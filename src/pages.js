// Every page is plain HTML that works without scripts. `h` escapes whatever is put into it.
const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const raw = (text) => ({ text });
const h = (parts, ...values) => raw(parts.reduce((out, part, i) => {
  const v = values[i - 1];
  return out + [v].flat().map((x) => (x?.text !== undefined ? x.text : x === false || x === undefined || x === null ? '' : escape(x))).join('') + part;
}));

const WORDS = {
  en: {
    version: (n, of) => (of > 1 ? `Version ${n} of ${of}` : 'First version'),
    approve: 'Approve', change: 'Ask for a change', what: 'What should be different?', send: 'Send', name: 'Your name', optional: 'optional',
    stamp: 'Approved', by: (name) => `by ${name}`, wanted: 'You asked for a change', after: 'The next version will appear at this same link.', undo: 'Changed your mind? You can still answer again.',
    newer: 'A newer version arrived while you were looking. This is the latest one.', say: 'Write in a few words what should be different.', earlier: 'Earlier', see: 'See it', openFile: 'Open the file', other: 'العربية', otherLang: 'ar', from: (who) => `Sent by ${who}`,
    approvedOn: 'Approved', askedOn: 'Change asked',
  },
  ar: {
    version: (n, of) => (of > 1 ? `النسخة ${n} من ${of}` : 'النسخة الأولى'),
    approve: 'موافق', change: 'أريد تعديلاً', what: 'ما الذي تريد تغييره؟', send: 'إرسال', name: 'اسمك', optional: 'اختياري',
    stamp: 'تمّت الموافقة', by: (name) => `من ${name}`, wanted: 'طلبت تعديلاً', after: 'ستظهر النسخة التالية على هذا الرابط نفسه.', undo: 'غيّرت رأيك؟ ما زال بإمكانك الإجابة من جديد.',
    newer: 'وصلت نسخة أحدث أثناء مشاهدتك. هذه هي الأخيرة.', say: 'اكتب بكلمات قليلة ما الذي تريد تغييره.', earlier: 'سابقاً', see: 'مشاهدة', openFile: 'فتح الملف', other: 'English', otherLang: 'en', from: (who) => `من ${who}`,
    approvedOn: 'موافقة', askedOn: 'طلب تعديل',
  },
};

const when = (at, lang, zone) => {
  const format = (timeZone) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone }).format(at);
  try { return format(zone || 'UTC'); } catch { return format('UTC'); }
};

const page = (lang, title, body, script = '') => `<!doctype html>${h`<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css">${script && raw(`<script src="${script}" defer></script>`)}</head><body>${body}</body></html>`.text}`;

const work = (proof, v, t) => ({
  image: () => h`<img src="/p/${proof.key}/file/${v.n}" alt="${v.name || proof.title}">`,
  video: () => h`<video src="/p/${proof.key}/file/${v.n}" controls playsinline preload="metadata"></video>`,
  pdf: () => h`<a class="paper" href="/p/${proof.key}/file/${v.n}" target="_blank" rel="noopener"><b>${v.name || 'PDF'}</b><span>${t.openFile}</span></a>`,
  text: () => h`<p class="words" dir="auto">${v.text}</p>`,
}[v.kind]());

/** What the client opens. */
export function clientPage({ proof, lang, hint, studio, zone }) {
  const t = WORDS[lang];
  const v = proof.versions.at(-1);
  const last = proof.answers.filter((a) => a.n === v.n).at(-1);
  const old = [...proof.answers.filter((a) => a !== last)].reverse();
  const ask = h`<form class="ask" method="post" action="/p/${proof.key}/answer?lang=${lang}">
    <input type="hidden" name="version" value="${v.n}">
    <label class="who"><span>${t.name} <i>${t.optional}</i></span><input name="name" maxlength="80" autocomplete="name" value="${last?.name}"></label>
    <button class="yes" name="answer" value="approved">${t.approve}</button>
    <details ${hint === 'say' && raw('open')}><summary>${t.change}</summary>
      <label><span>${t.what}</span><textarea name="note" rows="4" maxlength="2000" dir="auto"></textarea></label>
      <button name="answer" value="changes">${t.send}</button></details></form>`;
  return page(lang, proof.title, h`<header class="bar"><span>${studio && t.from(studio)}</span><a href="?lang=${t.otherLang}" lang="${t.otherLang}">${t.other}</a></header>
  <main class="client">
    <div class="head"><h1 dir="auto">${proof.title}</h1><p>${t.version(v.n, proof.versions.length)}, <time>${when(v.at, lang, zone)}</time></p></div>
    ${(hint === 'newer' || hint === 'say') && h`<p class="hint" role="status">${t[hint]}</p>`}
    <figure class="sheet ${v.kind}"><i></i><i></i><i></i><i></i>${work(proof, v, t)}
      ${last?.answer === 'approved' && h`<div class="stamp ${hint === 'sent' && 'fresh'}"><b>${t.stamp}</b><span>${when(last.at, lang, zone)}</span>${last.name && h`<span>${t.by(last.name)}</span>`}</div>`}</figure>
    ${v.note && h`<p class="note" dir="auto">${v.note}</p>`}
    ${last ? h`<section class="done" role="status">${last.answer === 'changes' && h`<h2>${t.wanted}</h2><blockquote dir="auto">${last.note}</blockquote><p>${t.after}</p>`}
      <details class="again"><summary>${t.undo}</summary>${ask}</details></section>` : ask}
    ${(old.length > 0 || proof.versions.length > 1) && h`<section class="past"><h2>${t.earlier}</h2><ol>${old.map((a) => h`<li><b>${t.version(a.n, 2).replace(/ (of|من) 2$/, '')}</b> <span>${a.answer === 'approved' ? t.approvedOn : t.askedOn}${a.name && ` ${t.by(a.name)}`}, <time>${when(a.at, lang, zone)}</time></span>${a.note && h`<blockquote dir="auto">${a.note}</blockquote>`}</li>`)}</ol>
      ${proof.versions.slice(0, -1).filter((x) => x.type).map((x) => h`<a href="/p/${proof.key}/file/${x.n}" target="_blank" rel="noopener">${t.version(x.n, 2).replace(/ (of|من) 2$/, '')}: ${t.see}</a>`)}</section>`}
  </main>`);
}

const workFields = (id) => h`<label class="drop"><span>A picture, a video or a PDF, up to 25 MB</span><input type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/quicktime,video/webm,application/pdf"></label>
  <label><span>Or a text</span><textarea name="text" rows="3" maxlength="20000" dir="auto"></textarea></label>
  <label><span>A note for the client <i>optional</i></span><input name="note" maxlength="1000" dir="auto" id="note-${id}"></label>`;

/** Your own list. */
export function studioPage({ proofs, origin, zone, made }) {
  const state = (p) => {
    const v = p.versions.at(-1);
    const a = p.answers.filter((x) => x.n === v.n).at(-1);
    if (!a) return ['waiting', `Waiting since ${when(v.at, 'en', zone)}`];
    return a.answer === 'approved' ? ['approved', `Approved ${when(a.at, 'en', zone)}${a.name && ` by ${a.name}`}`] : ['changes', `Change asked ${when(a.at, 'en', zone)}${a.name && ` by ${a.name}`}`];
  };
  return page('en', 'Approve', h`<header class="bar"><b>Approve</b><form method="post" action="/logout"><button class="plain">Sign out</button></form></header>
  <main class="studio">
    <form class="new" method="post" action="/proofs" enctype="multipart/form-data"><h1>Send something for approval</h1>
      <label><span>What is it?</span><input name="title" required maxlength="120" placeholder="Poster for the spring sale" dir="auto"></label>
      <div class="pair"><label><span>Client <i>only you see this</i></span><input name="client" maxlength="80" dir="auto"></label>
      <label><span>Language of the page</span><select name="lang"><option value="en">English</option><option value="ar">العربية</option></select></label></div>
      ${workFields('new')}<button class="yes">Make the link</button></form>
    <section class="list"><h2>${proofs.length ? 'Sent' : 'Nothing sent yet'}</h2>${proofs.length === 0 && h`<p>Your first link will appear here, with the client’s answer next to it.</p>`}
    ${proofs.map((p) => {
      const [kind, says] = state(p);
      const v = p.versions.at(-1);
      const link = `${origin}/p/${p.key}`;
      const answer = p.answers.filter((x) => x.n === v.n).at(-1);
      return h`<article id="${p.key}" class="${kind} ${made === p.key && 'made'}"><a class="thumb ${v.kind}" href="${link}" target="_blank" rel="noopener" aria-label="Open ${p.title}">${v.kind === 'image' ? h`<img src="/p/${p.key}/file/${v.n}" alt="" loading="lazy">` : h`<span>${v.kind}</span>`}</a>
      <div><h3 dir="auto">${p.title}</h3><p>${p.client && `${p.client}. `}Version ${v.n}.</p><p class="state">${says}</p>${answer?.note && h`<blockquote dir="auto">${answer.note}</blockquote>`}
      <p class="do"><input class="link" readonly value="${link}" aria-label="Link for the client"><button type="button" class="copy" data-link="${link}" hidden>Copy the link</button><a href="https://wa.me/?text=${encodeURIComponent(link)}" target="_blank" rel="noopener noreferrer">WhatsApp</a></p>
      <details><summary>New version</summary><form method="post" action="/proofs/${p.key}/versions" enctype="multipart/form-data">${workFields(p.key)}<button class="yes">Replace it at the same link</button></form></details>
      <details><summary>Delete</summary><form method="post" action="/proofs/${p.key}/delete"><p>The link stops working, and the files and answers are gone for good.</p><button class="danger">Delete for good</button></form></details></div></article>`;
    })}</section>
  </main>`, '/studio.js');
}

export const loginPage = ({ wrong }) => page('en', 'Approve', h`<main class="small"><form method="post" action="/login"><h1>Approve</h1>
  <label><span>Password</span><input type="password" name="password" required autofocus autocomplete="current-password"></label>${wrong && h`<p class="hint" role="alert">That is not the password.</p>`}<button class="yes">Open the studio</button></form></main>`);

const MESSAGES = {
  gone: [['Nothing here', 'The link may be old, or a letter of it got lost. Ask for it again.'], ['لا يوجد شيء هنا', 'قد يكون الرابط قديماً أو نقص منه حرف. اطلبه من جديد.']],
  wait: [['Too many tries', 'Wait 15 minutes and try again.'], ['محاولات كثيرة', 'انتظر 15 دقيقة ثم حاول من جديد.']],
  large: [['This file is too large', 'The limit is 25 MB. For a video, export a smaller copy.']],
  type: [['This kind of file can not be shown', 'Use PNG, JPEG, WebP, GIF, AVIF, MP4, WebM or PDF.']],
  empty: [['There is nothing to approve yet', 'Go back and add a file or a text.']],
  title: [['It needs a name', 'Go back and say what it is.']],
  elsewhere: [['This came from another website', 'Open the page again and send it from there.'], ['وصل هذا الطلب من موقع آخر', 'افتح الصفحة من جديد وأرسله منها.']],
  broken: [['Something broke on our side', 'Nothing was lost. Try again in a minute.'], ['حدث خطأ من جهتنا', 'لم يضع شيء. حاول من جديد بعد دقيقة.']],
  setup: [['One step left: choose a password', 'It needs at least 10 characters. Run: npx wrangler secret put PASSWORD']],
};
export function messagePage(name, lang) {
  const [title, text] = MESSAGES[name][lang === 'ar' ? 1 : 0] || MESSAGES[name][0];
  return page(MESSAGES[name][1] ? lang : 'en', title, h`<main class="small"><h1>${title}</h1><p>${text}</p></main>`);
}
