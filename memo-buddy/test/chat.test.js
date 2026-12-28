const test = require('node:test');
const assert = require('node:assert');
const chat = require('../lib/chat');
const { Bubbles } = require('../lib/bubbles');

test('어느 시각이든 최근에 한 말을 되풀이하지 않고 때에 맞는 말을 고른다', () => {
  for (let day = 0; day < 7; day++) {
    for (let hour = 6; hour < 24; hour++) {
      const now = new Date(2026, 11, 20 + day, hour);
      let recent = [];
      for (let i = 0; i < 60; i++) {
        const text = chat.line(now, recent);
        assert.ok(!recent.includes(text));
        const l = chat.LINES.find((x) => x.text === text);
        assert.ok(l.day === undefined || l.day === now.getDay());
        assert.ok(hour >= (l.from ?? 0) && hour < (l.to ?? 24));
        recent = chat.remember(recent, text);
      }
    }
  }
});

test('첫 인사는 시간대에 맞고 새벽에는 말을 걸지 않는다', () => {
  assert.match(chat.hello(new Date(2026, 11, 28, 9), () => 0), /아침/);
  assert.match(chat.hello(new Date(2026, 11, 28, 20), () => 0), /늦은/);
  assert.equal(chat.awake(new Date(2026, 11, 28, 3)), false);
});

test('다른 말풍선이 오면 잡담은 바로 비켜준다', () => {
  const shown = [];
  const q = new Bubbles({ show: (b) => shown.push(b.key), hide() {} });
  q.add({ kind: 'chat', key: 'chat' });
  q.add({ kind: 'reminder', key: 'r' });
  assert.deepEqual(shown, ['chat', 'r']);
  assert.equal(q.queue.length, 0);
});
