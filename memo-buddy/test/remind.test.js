const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../lib/remind');
const { Bubbles } = require('../lib/bubbles');

const at = (s) => new Date(s);
const memo = (over) => ({ id: 'a', status: 'done', title: '제목', created: at('2026-12-28T09:00').toISOString(), due: null, todos: [], remind: {}, ...over });
const DUE = '2026-12-29T15:00';
const fires = (m, now) => r.dueReminders([m], at(now)).length;

test('30분 전부터 알리고, 하루가 지나면 그만둔다', () => {
  const m = memo({ due: DUE });
  assert.equal(fires(m, '2026-12-29T14:29'), 0);
  assert.equal(fires(m, '2026-12-29T14:30'), 1);
  assert.equal(fires(m, '2026-12-30T14:29'), 1);
  assert.equal(fires(m, '2026-12-30T14:31'), 0);
});

test('기한 직전에 적으면 제시간에, 지난 일은 알리지 않는다', () => {
  const late = memo({ due: DUE, created: at('2026-12-29T14:50').toISOString() });
  assert.equal(fires(late, '2026-12-29T14:55'), 0);
  assert.equal(fires(late, '2026-12-29T15:00'), 1);
  assert.equal(r.promise(late, at('2026-12-29T14:50')).when, 'at');
  const past = memo({ due: '2026-12-01T10:00' });
  assert.equal(fires(past, '2026-12-28T09:01'), 0);
  assert.equal(r.promise(past, at('2026-12-28T09:00')).when, null);
});

test('같은 기한은 한 번만, 끝낸 일은 알리지 않는다', () => {
  const todo = { text: '보내기', due: DUE, done: false };
  assert.equal(fires(memo({ due: DUE, todos: [todo, { ...todo }] }), '2026-12-29T14:40'), 1);
  assert.equal(fires(memo({ due: DUE, todos: [{ ...todo, done: true }] }), '2026-12-29T14:40'), 0);
  assert.equal(fires(memo({ due: DUE, todos: [{ text: 'x', due: null, done: true }] }), '2026-12-29T14:40'), 0);
});

test('다시 알림, 완료, 닫기', () => {
  const m = memo({ due: DUE, todos: [{ text: 'a', due: DUE, done: false }, { text: 'b', due: null, done: false }] });
  const now = at('2026-12-29T14:30');
  const later = { ...m, ...r.snooze(m, DUE, now) };
  assert.equal(fires(later, '2026-12-29T15:29'), 0);
  assert.equal(fires(later, '2026-12-29T15:30'), 1);
  const done = { ...m, ...r.complete(m, DUE) };
  assert.deepEqual(done.todos.map((t) => t.done), [true, false]);
  assert.equal(fires(done, '2026-12-29T15:30'), 0);
  assert.equal(fires({ ...m, ...r.dismiss(m, DUE) }, '2026-12-29T15:30'), 0);
});

test('아침 요약은 하루 한 번, 오늘과 최근 밀린 일', () => {
  const list = [memo({ due: '2026-12-29' }), memo({ due: DUE }), memo({ due: '2026-12-27', todos: [{ text: 'x', due: null, done: false }] }), memo({ due: '2026-12-26' }), memo({ due: '2026-12-01', todos: [{ text: 'x', due: null, done: false }] }), memo({ due: '2026-12-30' })];
  const d = r.digest(list, at('2026-12-29T08:00'));
  assert.deepEqual([d.today.length, d.overdue.length], [2, 1]);
  assert.equal(r.digest([memo({ due: DUE, remind: { [DUE]: 'off' } })], at('2026-12-29T16:00')).today.length, 0);
  assert.equal(r.digestReady(at('2026-12-29T05:59'), null), false);
  assert.equal(r.digestReady(at('2026-12-29T08:00'), '2026-12-28'), true);
  assert.equal(r.digestReady(at('2026-12-29T18:00'), '2026-12-29'), false);
  assert.equal(r.promise(memo({ due: '2026-12-30' }), at('2026-12-29T08:00')).when, 'morning');
});

test('말풍선은 하나씩, 알림 먼저, 늦은 클릭은 무시', () => {
  const shown = [];
  let hidden = 0;
  const q = new Bubbles({ show: (b) => shown.push(b.key), hide: () => { hidden++; } });
  for (const [kind, key] of [['saved', '1'], ['saved', '2'], ['reminder', '3'], ['reminder', '3']]) q.add({ kind, key });
  const first = q.current.serial;
  q.finish(first);
  assert.equal(q.finish(first), null);
  assert.deepEqual(shown, ['1', '3']);
  q.prune((b) => b.key !== '3');
  assert.deepEqual(shown, ['1', '3', '2']);
  q.finish(q.current.serial);
  assert.equal(hidden, 1);
});
