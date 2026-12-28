const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store, safeName } = require('../lib/store');
const { findClaude, readResult, decode, rank, validDue } = require('../lib/claude');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'memo-buddy-'));

test('저장한 메모는 다시 켜도 그대로다', async () => {
  const dir = temp();
  const body = '첫 줄\n---\ntitle: "가짜"\n---\n끝\n';
  const memo = await new Store(dir).create(body, [{ name: 'a.txt', data: Buffer.from('1') }, { name: 'A.txt', data: Buffer.from('2') }]);
  const again = new Store(dir).get(memo.id);
  assert.deepEqual(again, memo);
  assert.equal(again.body, body);
  assert.deepEqual(again.attachments, ['a.txt', '2_A.txt']);
});

test('깨진 메모 파일은 건너뛰고 지우지 않는다', () => {
  const dir = temp();
  new Store(dir);
  const bad = path.join(dir, 'memos', 'bad.md');
  fs.writeFileSync(bad, '???');
  assert.equal(new Store(dir).list().length, 0);
  assert.ok(fs.existsSync(bad));
});

test('지운 메모는 늦게 온 정리 결과로 되살아나지 않는다', async () => {
  const store = new Store(temp());
  const memo = await store.create('x');
  await store.remove(memo.id, async (p) => fs.rmSync(p, { recursive: true }));
  assert.equal(store.update(memo.id, { title: 'y' }), undefined);
  assert.equal(fs.existsSync(store.memoPath(memo.id)), false);
});

test('첨부 이름은 폴더를 벗어나지 못한다', () => {
  assert.equal(safeName('..\\..\\evil.exe'), 'evil.exe');
  assert.equal(safeName('../../a?.txt'), 'a_.txt');
  assert.equal(safeName('CON.txt'), '_CON.txt');
});

test('Windows에서 Claude Code를 찾는다', () => {
  const env = { USERPROFILE: 'C:\\Users\\me', APPDATA: 'C:\\Users\\me\\AppData\\Roaming', Path: 'C:\\Windows' };
  const find = (file) => findClaude({ env, platform: 'win32', exists: (f) => f === file });
  const native = 'C:\\Users\\me\\.local\\bin\\claude.exe';
  const npm = 'C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe';
  assert.equal(find(native), native);
  assert.equal(find(npm), npm);
  assert.equal(find('none'), null);
});

test('Claude 결과와 오류를 읽는다', () => {
  assert.deepEqual(readResult('{"type":"system"}\n{"type":"result","structured_output":{"a":1}}\n'), { a: 1 });
  assert.throws(() => readResult('{"type":"result","is_error":true,"result":"Not logged in · Please run /login"}'), /로그인이 필요/);
  assert.equal(readResult(''), null);
});

test('CP949 텍스트를 읽는다', () => {
  assert.equal(decode(Buffer.from([0xb0, 0xa1, 0xb3, 0xaa, 0xb4, 0xd9])), '가나다');
  assert.equal(decode(Buffer.from('가나다')), '가나다');
});

test('조사가 달라도 메모를 찾고, 잘못된 날짜는 버린다', () => {
  const m = (id, body) => ({ id, title: '', summary: '', category: '', body, attachments: [], created: id });
  assert.equal(rank('견적은 얼마였지?', [m('2', '점심 약속'), m('1', '견적서 300만원')])[0].memo.id, '1');
  assert.equal(validDue('2026-13-45'), null);
  assert.equal(validDue('2026-12-29T15:00'), '2026-12-29T15:00');
});
