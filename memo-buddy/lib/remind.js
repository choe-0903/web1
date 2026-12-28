// 언제 무엇을 알릴지 계산한다. 시각이 있는 기한은 30분 전에, 날짜만 있는 기한은 그날 아침 요약에서 알린다.
const MINUTE = 60_000;
const LEAD = 30 * MINUTE;
const SNOOZE = 60 * MINUTE;
const STALE = 24 * 60 * MINUTE; // 이보다 오래 지난 알림은 새삼 띄우지 않는다
const OVERDUE_DAYS = 7;
const MORNING = 6;

const timed = (due) => due.includes('T');
const dueDate = (due) => new Date(timed(due) ? due : `${due}T00:00`);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 아직 끝나지 않은 기한들. 메모와 할 일의 기한이 같으면 하나로 본다.
function targets(memo) {
  if (memo.status !== 'done') return [];
  const open = memo.todos.filter((t) => !t.done);
  const dues = new Set(open.map((t) => t.due).filter(Boolean));
  const covered = memo.todos.some((t) => t.due === memo.due);
  if (memo.due && !covered && (!memo.todos.length || open.length)) dues.add(memo.due);
  // 할 일이 없는 일정은 '확인'을 누르면 끝난 것으로 본다.
  return [...dues].filter((due) => memo.todos.length || memo.remind[due] !== 'off').map((due) => {
    const own = open.filter((t) => t.due === due);
    const text = own.length === 1 && memo.todos.length > 1 ? own[0].text : memo.title;
    return { id: memo.id, due, text, hasTodos: memo.todos.length > 0 };
  });
}

function fireAt(memo, due) {
  const mark = memo.remind[due];
  if (mark === 'off' || !timed(due)) return null;
  if (mark) return new Date(mark);
  const at = dueDate(due).getTime();
  const created = Date.parse(memo.created);
  if (at <= created) return null; // 이미 지난 일을 적어 둔 메모
  return new Date(at - LEAD > created ? at - LEAD : at);
}

function dueReminders(memos, now) {
  return memos.flatMap((memo) => targets(memo).filter(({ due }) => {
    const at = fireAt(memo, due);
    return at && at <= now && now - at < STALE;
  }));
}

function digest(memos, now) {
  const today = dayKey(now);
  const from = new Date(now);
  from.setDate(from.getDate() - OVERDUE_DAYS);
  const all = memos.flatMap(targets).sort((a, b) => dueDate(a.due) - dueDate(b.due));
  return {
    today: all.filter((t) => dayKey(dueDate(t.due)) === today),
    // 지나간 일정은 밀린 일이 아니므로 할 일만 센다.
    overdue: all.filter((t) => { if (!t.hasTodos) return false; const k = dayKey(dueDate(t.due)); return k < today && k >= dayKey(from); }),
  };
}

const digestReady = (now, lastDay) => now.getHours() >= MORNING && dayKey(now) !== lastDay;

// 저장 말풍선에 적을 약속: 실제로 울릴 알림과 같아야 한다.
function promise(memo, now) {
  const next = targets(memo).sort((a, b) => dueDate(a.due) - dueDate(b.due)).find(({ due }) => {
    if (!timed(due)) return dayKey(dueDate(due)) > dayKey(now);
    const at = fireAt(memo, due);
    return at && at > now;
  });
  if (!next) return { due: memo.due, when: null };
  if (!timed(next.due)) return { due: next.due, when: 'morning' };
  return { due: next.due, when: fireAt(memo, next.due) < dueDate(next.due) ? 'before' : 'at' };
}

// 알림에서 '완료'를 눌렀을 때 바뀌는 내용
function complete(memo, due) {
  const own = memo.todos.some((t) => t.due === due);
  return {
    todos: memo.todos.map((t) => (!own || t.due === due ? { ...t, done: true } : t)),
    remind: { ...memo.remind, [due]: 'off' },
  };
}
const snooze = (memo, due, now) => ({ remind: { ...memo.remind, [due]: new Date(now.getTime() + SNOOZE).toISOString() } });
const dismiss = (memo, due) => ({ remind: { ...memo.remind, [due]: 'off' } });

module.exports = { targets, dueReminders, digest, digestReady, promise, complete, snooze, dismiss, dayKey };
