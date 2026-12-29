// What a file is, judged by its first bytes. Its name and the type a browser claims can say anything.
const starts = (bytes, text, at = 0) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

export function fileType(b) {
  if (starts(b, '\x89PNG')) return 'image/png';
  if (starts(b, '\xff\xd8\xff')) return 'image/jpeg';
  if (starts(b, 'GIF8')) return 'image/gif';
  if (starts(b, 'RIFF') && starts(b, 'WEBP', 8)) return 'image/webp';
  if (starts(b, 'ftypavif', 4)) return 'image/avif';
  if (starts(b, 'ftyphei', 4) || starts(b, 'ftypmif1', 4)) return ''; // iPhone photos that most browsers can not show
  if (starts(b, 'ftyp', 4)) return 'video/mp4';
  if (starts(b, '\x1a\x45\xdf\xa3')) return 'video/webm';
  if (starts(b, '%PDF-')) return 'application/pdf';
  return '';
}
