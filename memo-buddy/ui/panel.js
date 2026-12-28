const $ = (id) => document.getElementById(id);
const input = $('input');
let memos = [];
let found = null; // 찾기 결과의 메모 id 목록
let picked = []; // 고른 태그 (소문자). 여러 개면 모두 달린 메모만 보인다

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

let spotlight = null; // 말풍선에서 열어 잠깐 강조할 메모
const opened = new Set(); // 원문을 펼쳐 둔 메모. 다시 그려도 유지한다.

const hasTag = (memo, key) => memo.tags.some((t) => t.toLowerCase() === key);

function tagButton(tag, count) {
  const key = tag.toLowerCase();
  const on = picked.includes(key);
  const node = el('button', {
    className: 'tag',
    onclick: () => { pickTags(on ? picked.filter((t) => t !== key) : [...picked, key]); },
  }, `#${tag}`, ...(count ? [el('small', { textContent: count })] : []));
  node.setAttribute('aria-pressed', on);
  return node;
}

function pickTags(keys) {
  picked = keys;
  found = null;
  $('answer').hidden = true;
  $('list').scrollTop = 0;
  draw();
}

// 많이 쓴 태그부터. 표기는 가장 최근 메모를 따른다.
function drawTags() {
  const all = new Map();
  for (const memo of memos) {
    for (const tag of memo.tags) {
      const entry = all.get(tag.toLowerCase()) ?? { tag, count: 0 };
      entry.count++;
      all.set(tag.toLowerCase(), entry);
    }
  }
  picked = picked.filter((key) => all.has(key));
  $('tags').replaceChildren(...[...all.values()].sort((a, b) => b.count - a.count).map(({ tag, count }) => tagButton(tag, count)));
  $('tags').hidden = !all.size;
}

function card(memo) {
  const trash = el('button', { className: 'icon', title: '휴지통으로 보내기', onclick: () => attempt(buddy.remove(memo.id)) }, icon('trash'));
  trash.setAttribute('aria-label', `${memo.title} 휴지통으로 보내기`);
  const node = el('article', { id: `memo-${memo.id}`, className: memo.id === spotlight ? 'focus' : '' }, el('div', { className: 'row' }, el('h3', { textContent: memo.title }), trash));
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
  if (memo.tags.length) node.append(el('div', { className: 'chips' }, ...memo.tags.map((t) => tagButton(t))));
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
  drawTags();
  if (!memos.length) {
    list.replaceChildren(el('div', { className: 'empty' }, ray(), el('strong', { textContent: '아직 넣어둔 메모가 없어요' }),
      el('p', { textContent: '글, 링크, 파일을 Raymo에게 끌어다 놓거나 위에 적어 보세요.' })));
    return;
  }
  const nodes = [];
  let day = null;
  // 찾기 결과는 관련도 순이라 날짜로 묶지 않는다.
  const shown = found ? found.map((id) => memos.find((m) => m.id === id)).filter(Boolean) : memos.filter((m) => picked.every((key) => hasTag(m, key)));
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

function showAll() { found = null; picked = []; $('answer').hidden = true; draw(); }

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
  // 태그만 적었으면 Claude에게 묻지 않고 바로 모아 본다.
  const words = question.split(/\s+/);
  if (words.every((w) => /^[#/]./.test(w))) {
    const keys = words.map((w) => w.slice(1).normalize('NFC').toLowerCase());
    const missing = keys.filter((key) => !memos.some((m) => hasTag(m, key)));
    if (missing.length) return notice(`#${missing[0]} 태그가 달린 메모가 없어요.`);
    input.value = '';
    return pickTags(keys);
  }
  picked = [];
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
let full = false;
$('full').addEventListener('click', () => { buddy.toggleFull(); input.focus(); });
document.querySelector('header').addEventListener('dblclick', (e) => { if (!e.target.closest('button')) buddy.toggleFull(); });
buddy.onFull((on) => {
  full = on;
  document.body.classList.toggle('full', on);
  $('full').ariaLabel = on ? '원래 크기로' : '전체 화면';
});
for (const edge of document.querySelectorAll('#edges i')) {
  edge.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    edge.setPointerCapture(e.pointerId);
    buddy.sizeStart(edge.dataset.edge);
  });
  edge.addEventListener('lostpointercapture', () => buddy.sizeEnd());
}
input.addEventListener('keydown', (e) => {
  // 한글을 조합하는 중의 Enter는 글자를 확정하는 키다.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); }
});
input.addEventListener('paste', (e) => {
  // Excel이나 Word에서 복사하면 글과 그림이 함께 오므로, 글이 있으면 글로 붙여넣는다.
  const files = [...e.clipboardData.files];
  if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); save(files); }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) { if (full) buddy.toggleFull(); else buddy.hidePanel(); } });

$('drop').prepend(ray());
acceptDrops({
  onHover: (on) => { document.body.dataset.drop = on; },
  onSaved: () => { showAll(); notice('저장했어요.'); },
  onError: notice,
});
buddy.onChanged(refresh);
buddy.onFocusMemo(async (id) => {
  spotlight = id;
  setTimeout(() => { spotlight = null; }, 1800);
  showAll();
  await refresh();
  $(`memo-${id}`)?.scrollIntoView({ block: 'center' });
});
buddy.onFocusInput(() => input.focus());
refresh();
