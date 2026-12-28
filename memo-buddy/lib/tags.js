// 메모에 적은 #단어와 /단어를 태그로 읽는다. 원문에서 바로 뽑으므로 따로 저장하지 않는다.
// '/'는 날짜(12/29), 링크, 파일 경로에도 쓰이므로 띄어쓰기 뒤에서 글자로 시작할 때만 인정한다.
const TAG = /(?<=^|[\s,(])(?:#(?=[\p{N}_-]*\p{L})([\p{L}\p{N}_-]+)|\/(\p{L}[\p{L}\p{N}_-]*)(?![\p{L}\p{N}_\-/\\:.]*[/\\:]))/gu;
const MAX = 10;

function parseTags(text) {
  const tags = new Map();
  for (const m of text.normalize('NFC').matchAll(TAG)) {
    const tag = m[1] ?? m[2];
    if (tags.size < MAX && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  return [...tags.values()];
}

module.exports = { parseTags };
