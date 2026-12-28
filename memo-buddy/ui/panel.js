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

function formatDue(due) {
  const hasTime = due.includes('T');
  return new Date(hasTime ? due : `${due}T00:00`).toLocaleString('ko-KR', {
    month: 'long', day: 'numeric', weekday: 'short', ...(hasTime && { hour: 'numeric', minute: '2-digit' }),
  });
}

function card(memo) {
  const links = [...new Set(memo.body.match(/https?:\/\/[^\s<>"']+/g) ?? [])];
  const node = el('article', {},
    el('strong', { textContent: memo.title }),
    el('div', {}, el('small', {
      textContent: [memo.category, new Date(memo.created).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }), memo.due && `기한 ${formatDue(memo.due)}`].filter(Boolean).join(' · '),
    })));
  if (memo.status === 'pending') node.append(el('p', { textContent: 'Claude가 정리하는 중…' }));
  if (memo.status === 'failed') {
    node.append(el('p', { textContent: `원문은 저장했지만 정리하지 못했어요. ${memo.error}` }),
      el('button', { textContent: '다시 정리', onclick: () => attempt(buddy.retry(memo.id)) }));
  }
  if (memo.summary) node.append(el('p', { textContent: memo.summary }));
  memo.todos.forEach((todo, i) => node.append(el('label', { className: todo.done ? 'done' : '' },
    el('input', { type: 'checkbox', checked: todo.done, onchange: (e) => attempt(buddy.toggleTodo(memo.id, i, e.target.checked)) }),
    ` ${todo.text}${todo.due ? ` (${formatDue(todo.due)})` : ''}`)));
  if (memo.body.trim()) node.append(el('details', {}, el('summary', { textContent: '원문' }), el('p', { textContent: memo.body })));
  for (const url of links) node.append(el('button', { textContent: `링크 열기: ${url.slice(0, 60)}`, onclick: () => attempt(buddy.openLink(url)) }));
  for (const name of memo.attachments) node.append(el('button', { textContent: `파일 보기: ${name}`, onclick: () => attempt(buddy.showFile(memo.id, name)) }));
  node.append(el('button', { textContent: '휴지통으로', onclick: () => attempt(buddy.remove(memo.id)) }));
  return node;
}

function draw() {
  const shown = found ? found.map((id) => memos.find((m) => m.id === id)).filter(Boolean) : memos;
  $('list').replaceChildren(...shown.map(card));
  if (!memos.length) $('list').textContent = '아직 메모가 없어요. 캐릭터 위에 글이나 파일을 끌어다 놓아 보세요.';
}

async function refresh() {
  const state = await buddy.state();
  memos = state.memos;
  $('hint').textContent = state.shortcut ? `어디서든 ${state.shortcut}로 열기` : '단축키를 다른 프로그램이 쓰고 있어요. 캐릭터를 눌러 여세요.';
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
  $('answer-text').textContent = '찾는 중…';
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

acceptDrops({
  onHover: (on) => { document.body.dataset.drop = on; },
  onSaved: () => { showAll(); notice('저장했어요.'); },
  onError: notice,
});
buddy.onChanged(refresh);
buddy.onFocusInput(() => input.focus());
refresh();
