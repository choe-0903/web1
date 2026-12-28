const $ = (id) => document.getElementById(id);
const input = $('input');
let memos = [];
let found = null; // 찾기 결과의 메모 id 목록

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let noticeTimer;
function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 5000);
}
const attempt = (promise) => promise.catch((e) => notice(e.message));

const DAY = 24 * 60 * 60 * 1000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function dayName(date) {
  const diff = Math.round((midnight(date) - midnight(new Date())) / DAY);
  const near = { '-1': '어제', 0: '오늘', 1: '내일' }[diff];
  if (near) return near;
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return date.toLocaleDateString('ko-KR', { ...year, month: 'long', day: 'numeric', weekday: 'short' });
}
const clock = (date) => date.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });

function formatDue(due) {
  const hasTime = due.includes('T');
  const date = new Date(hasTime ? due : `${due}T00:00`);
  return hasTime ? `${dayName(date)} ${clock(date)}` : dayName(date);
}

const ICONS = {
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5',
  link: 'M6.5 9.5l3-3M7.5 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M8.5 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1',
  file: 'M9 2H4.5v12h7V4.5zM9 2v2.5h2.5',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
const chip = (name, text, title, onclick) => el('button', { title, onclick }, icon(name), el('span', { textContent: text }));

const opened = new Set(); // 원문을 펼쳐 둔 메모. 다시 그려도 유지한다.

function card(memo) {
  const trash = el('button', { className: 'icon', title: '휴지통으로 보내기', onclick: () => attempt(buddy.remove(memo.id)) }, icon('trash'));
  trash.setAttribute('aria-label', `${memo.title} 휴지통으로 보내기`);
  const node = el('article', {}, el('div', { className: 'row' }, el('h3', { textContent: memo.title }), trash));
  if (memo.due) node.append(el('p', { className: 'due', textContent: formatDue(memo.due) }));
  if (memo.status === 'pending') node.append(el('p', { className: 'working', textContent: 'Claude가 정리하고 있어요' }));
  if (memo.status === 'failed') {
    node.append(el('p', { className: 'summary', textContent: `원문은 저장했지만 정리하지 못했어요. ${memo.error}` }),
      el('button', { className: 'text', textContent: '다시 정리', onclick: () => attempt(buddy.retry(memo.id)) }));
  }
  if (memo.summary) node.append(el('p', { className: 'summary', textContent: memo.summary }));
  memo.todos.forEach((todo, i) => node.append(el('label', { className: todo.done ? 'todo checked' : 'todo' },
    el('input', { type: 'checkbox', checked: todo.done, onchange: (e) => attempt(buddy.toggleTodo(memo.id, i, e.target.checked)) }),
    el('span', { textContent: todo.due && todo.due !== memo.due ? `${todo.text} (${formatDue(todo.due)})` : todo.text }))));

  const links = [...new Set(memo.body.match(/https?:\/\/[^\s<>"']+/g) ?? [])].filter((u) => URL.canParse(u));
  const chips = [
    ...links.map((u) => chip('link', new URL(u).host, u, () => attempt(buddy.openLink(u)))),
    ...memo.attachments.map((name) => chip('file', name, `${name} 폴더에서 보기`, () => attempt(buddy.showFile(memo.id, name)))),
  ];
  if (chips.length) node.append(el('div', { className: 'chips' }, ...chips));
  if (memo.body.trim() && memo.status === 'done') {
    const details = el('details', { open: opened.has(memo.id) }, el('summary', { textContent: '원문 보기' }), el('p', { textContent: memo.body }));
    details.addEventListener('toggle', () => (details.open ? opened.add(memo.id) : opened.delete(memo.id)));
    node.append(details);
  }
  node.append(el('p', { className: 'meta', textContent: [memo.category, clock(new Date(memo.created))].filter(Boolean).join(', ') }));
  return node;
}

function draw() {
  const list = $('list');
  if (!memos.length) {
    list.replaceChildren(el('div', { className: 'empty' }, pouch(), el('strong', { textContent: '아직 넣어둔 메모가 없어요' }),
      el('p', { textContent: '글, 링크, 파일을 주머니에 끌어다 놓거나 위에 적어 보세요.' })));
    return;
  }
  const nodes = [];
  let day = null;
  // 찾기 결과는 관련도 순이라 날짜로 묶지 않는다.
  const shown = found ? found.map((id) => memos.find((m) => m.id === id)).filter(Boolean) : memos;
  for (const memo of shown) {
    const name = dayName(new Date(memo.created));
    if (!found && name !== day) nodes.push(el('h2', { textContent: name }));
    day = name;
    nodes.push(card(memo));
  }
  const top = list.scrollTop;
  list.replaceChildren(...nodes);
  list.scrollTop = top;
}

async function refresh() {
  const state = await buddy.state();
  memos = state.memos;
  $('hint').textContent = state.shortcut ? state.shortcut : '단축키 사용 불가';
  draw();
}

function showAll() { found = null; $('answer').hidden = true; draw(); }

async function save(files = []) {
  const body = input.value;
  try {
    await buddy.add(body, files);
    if (input.value === body) input.value = '';
    showAll();
  } catch (e) { notice(e.message); }
}

async function ask() {
  const question = input.value.trim();
  if (!question) return notice('찾고 싶은 내용을 적어 주세요.');
  $('ask').disabled = true;
  $('answer').hidden = false;
  $('answer-text').textContent = '메모를 찾고 있어요';
  try {
    const r = await buddy.ask(question);
    $('answer-text').textContent = r.answer;
    found = r.ids;
    if (input.value.trim() === question) input.value = '';
    draw();
  } catch (e) { showAll(); notice(e.message); } finally { $('ask').disabled = false; }
}

$('form').addEventListener('submit', (e) => { e.preventDefault(); save(); });
$('ask').addEventListener('click', ask);
$('clear').addEventListener('click', showAll);
$('close').addEventListener('click', () => buddy.hidePanel());
input.addEventListener('keydown', (e) => {
  // 한글을 조합하는 중의 Enter는 글자를 확정하는 키다.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); }
});
input.addEventListener('paste', (e) => {
  // Excel이나 Word에서 복사하면 글과 그림이 함께 오므로, 글이 있으면 글로 붙여넣는다.
  const files = [...e.clipboardData.files];
  if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); save(files); }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) buddy.hidePanel(); });

$('drop').prepend(pouch());
acceptDrops({
  onHover: (on) => { document.body.dataset.drop = on; },
  onSaved: () => { showAll(); notice('저장했어요.'); },
  onError: notice,
});
buddy.onChanged(refresh);
buddy.onFocusInput(() => input.focus());
refresh();
