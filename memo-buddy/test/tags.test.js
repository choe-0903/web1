const test = require('node:test');
const assert = require('node:assert/strict');
const { parseTags } = require('../lib/tags');

test('#과 /로 태그를 단다', () => {
  assert.deepEqual(parseTags('견적서 보내기 #견적 /부산 #2026년_1분기'), ['견적', '부산', '2026년_1분기']);
  assert.deepEqual(parseTags('#견적,#부산\n/회의.'), ['견적', '부산', '회의']);
  assert.deepEqual(parseTags('#Maersk 그리고 #maersk'), ['Maersk']);
});

test('날짜, 링크, 경로, 번호는 태그가 아니다', () => {
  for (const text of ['12/29 회의', '12 /29', 'https://example.com/견적#부산', '/usr/local/bin', '/docs/a.txt 보기', '#1 먼저', '# 제목', '예/아니오', 'C# 코드']) {
    assert.deepEqual(parseTags(text), [], text);
  }
});
