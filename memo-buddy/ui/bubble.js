const $ = (id) => document.getElementById(id);
let current = null;
let hideTimer;
let hovering = false;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const act = (name, id) => buddy.bubbleAction(current.serial, name, id);
const button = (text, name, className = '') => el('button', { textContent: text, className, onclick: () => act(name) });
const lead = (text, className = '') => el('p', { id: 'lead', className, textContent: text });
const title = (text) => el('p', { id: 'title', textContent: text });
const note = (text, className = '') => el('p', { className: `note ${className}`, textContent: text });

const PROMISE = { before: '30분 전에 알려드릴게요', at: '그때 알려드릴게요', morning: '그날 아침에 알려드릴게요' };

const VIEWS = {
  chat: (b) => [el('p', { id: 'chat', textContent: b.text })],
  saved: (b) => [
    lead('넣어뒀어요'), title(b.title),
    ...(b.due ? [note(formatDue(b.due), 'due')] : []),
    ...(b.when ? [note(PROMISE[b.when])] : []),
    el('div', { className: 'actions' }, button('메모 보기', 'open'), button('저장 취소', 'undo')),
  ],
  failed: (b) => [
    lead('원문은 넣어뒀지만 정리하지 못했어요'), title(b.title), note(b.error),
    el('div', { className: 'actions' }, button('다시 정리', 'retry', 'primary'), button('메모 보기', 'open')),
  ],
  reminder: (b) => [
    lead(`${formatDue(b.due)}, ${untilDue(b.due)}`, 'urgent'), title(b.text),
    el('div', { className: 'actions' }, button(b.hasTodos ? '완료' : '확인', 'complete', 'primary'), button('1시간 뒤 다시', 'snooze'), button('메모 보기', 'open')),
  ],
  digest: (b) => {
    const items = [...b.today, ...b.overdue];
    const shown = items.slice(0, 5);
    const parts = [b.today.length && `오늘 할 일 ${b.today.length}개`, b.overdue.length && `밀린 일 ${b.overdue.length}개`].filter(Boolean);
    return [
      lead('오늘 챙길 것들이에요'), title(parts.join(', ')),
      el('div', { className: 'items' }, ...shown.map((t) => el('button', { onclick: () => act('open', t.id) },
        el('span', { textContent: t.text }),
        el('span', { textContent: b.overdue.includes(t) ? formatDue(t.due) : t.due.includes('T') ? clock(dueDate(t.due)) : '오늘 중' })))),
      ...(items.length > shown.length ? [note(`그 밖에 ${items.length - shown.length}개가 더 있어요`)] : []),
    ];
  },
};
const STAY = { chat: 8000, saved: 8000, failed: 12000 }; // 나머지는 답할 때까지 남는다

function startTimer() {
  clearTimeout(hideTimer);
  if (STAY[current?.kind] && !hovering) hideTimer = setTimeout(() => act('close'), STAY[current.kind]);
}

buddy.onBubble((b) => {
  current = b;
  document.body.dataset.kind = b.kind;
  $('content').replaceChildren(...VIEWS[b.kind](b));
  $('bubble').classList.remove('pop');
  void $('bubble').offsetWidth; // 등장 동작을 다시 시작시킨다
  $('bubble').classList.add('pop');
  // 글꼴이 준비되기 전에 재면 높이가 모자라 말풍선이 잘린다.
  const family = getComputedStyle(document.body).fontFamily;
  Promise.all([400, 700].map((w) => document.fonts.load(`${w} 15px ${family}`, '가'))).catch(() => {}).then(() => {
    if (current === b) buddy.bubbleReady(b.serial, Math.ceil(document.body.getBoundingClientRect().height), $('bubble').offsetWidth + 25);
  });
  startTimer();
});
buddy.onBubblePlace(({ side, tail }) => {
  document.body.dataset.side = side;
  document.body.style.setProperty('--tail', `${tail}px`);
});
$('bubble').addEventListener('click', () => { if (current?.kind === 'chat') act('close'); });
$('close').addEventListener('click', () => act('close'));
$('bubble').addEventListener('mouseenter', () => { hovering = true; clearTimeout(hideTimer); });
$('bubble').addEventListener('mouseleave', () => { hovering = false; startTimer(); });
setInterval(() => {
  if (current?.kind === 'reminder' && $('lead')) $('lead').textContent = `${formatDue(current.due)}, ${untilDue(current.due)}`;
}, 15_000);
