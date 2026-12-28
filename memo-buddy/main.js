const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, powerMonitor, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./lib/store');
const claude = require('./lib/claude');
const remind = require('./lib/remind');
const chat = require('./lib/chat');
const { parseTags } = require('./lib/tags');
const { Bubbles } = require('./lib/bubbles');

const SHORTCUT = 'Control+Alt+M';
const SIZES = { 2: '아주 작게', 3: '작게', 4: '보통', 5: '크게' }; // 그림 한 칸을 화면 몇 픽셀로 그릴지
const PANEL = { width: 404, height: 604 }; // 처음 크기. 그림자 여백 12px 포함
const PANEL_MIN = { width: 324, height: 364 };
const BUBBLE_WIDTH = 324;
const CHECK_EVERY = 20_000;
const WANDER = { wait: Number(process.env.MEMO_BUDDY_WANDER_MS) || 15_000, glide: 6_000 };
const CHAT = { gap: Number(process.env.MEMO_BUDDY_CHAT_MS), away: 180, afterBubble: 3 * 60_000 }; // away는 초
const MAX_FILE = 100 * 1024 * 1024;

let store, pet, panel, bubble, bubbles, tray, settingsFile;
let dragTimer = null;
let shortcutOk = true;
let settings = { wander: true, bubbles: true, font: 'neujot', size: 3, chat: 'some', chatDay: null, said: [], digestDay: null };
let glideTimer = null;
let menu;
let sizeTimer = null;
let panelFull = false;
let chatAt = 0;
const queue = [];
let working = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showPanel());
  app.whenReady().then(start);
}

function start() {
  app.setAppUserModelId('com.choe0903.noteray');
  // 이름을 바꾸기 전부터 쓰던 메모 폴더가 있으면 그대로 쓴다.
  const old = path.join(app.getPath('home'), 'MemoBuddy');
  store = new Store(process.env.MEMO_BUDDY_DIR || (fs.existsSync(old) ? old : path.join(app.getPath('home'), 'Noteray')));
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch { /* 첫 실행 */ }
  createPet();
  createPanel();
  createBubble();
  createTray();
  shortcutOk = globalShortcut.register(SHORTCUT, showPanel);
  powerMonitor.on('resume', checkReminders);
  screen.on('display-removed', keepPetVisible);
  screen.on('display-metrics-changed', keepPetVisible);
  // 지난번에 정리하다 꺼진 메모를 이어서 정리한다.
  for (const m of store.list().reverse()) if (m.status === 'pending') enqueue(m.id);
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());

// ---------- 창 ----------

function createWindow(file, options) {
  const win = new BrowserWindow({
    frame: false, resizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false,
    ...options,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => win.webContents.send('font', settings.font));
  win.loadFile(path.join(__dirname, 'ui', file));
  return win;
}

function clamp(bounds) {
  const area = screen.getDisplayMatching(bounds).workArea;
  return {
    ...bounds,
    x: Math.round(Math.max(area.x, Math.min(bounds.x, area.x + area.width - bounds.width))),
    y: Math.round(Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height))),
  };
}

// 그림은 26x21칸이고 둘레에 여백 4px이 있다.
const petSize = () => ({ width: 26 * settings.size + 8, height: 21 * settings.size + 8 });

function setPetSize(size) {
  if (!SIZES[size] || size === settings.size) return;
  const b = pet.getBounds();
  saveSettings({ size });
  const s = petSize();
  pet.setBounds(clamp({ x: b.x + (b.width - s.width) / 2, y: b.y + (b.height - s.height) / 2, ...s }));
  if (panel.isVisible()) placePanel();
  if (bubble.isVisible()) placeBubble();
  updateMenu();
}

function createPet() {
  const PET = petSize();
  const area = screen.getPrimaryDisplay().workArea;
  let pos = { x: area.x + area.width - PET.width - 24, y: area.y + area.height - PET.height - 24 };
  if (Number.isFinite(settings.x) && Number.isFinite(settings.y)) pos = { x: settings.x, y: settings.y };
  pet = createWindow('pet.html', { ...clamp({ ...pos, ...PET }), transparent: true, hasShadow: false });
  pet.once('ready-to-show', () => pet.showInactive());
  pet.webContents.on('did-finish-load', broadcast); // 화면이 뜨기 전에 바뀐 상태를 전한다
  scheduleWander();
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
}

// 가끔 가까운 곳으로 천천히 떠간다. 쓰려고 다가오거나 메모 창이 열려 있으면 멈춘다.
function canWander() {
  if (!settings.wander || dragTimer || panel.isVisible() || bubble.isVisible()) return false;
  const c = screen.getCursorScreenPoint();
  const b = pet.getBounds();
  return Math.hypot(c.x - b.x - b.width / 2, c.y - b.y - b.height / 2) > 180;
}

function scheduleWander() {
  setTimeout(() => { if (canWander()) glide(); scheduleWander(); }, WANDER.wait + Math.random() * WANDER.wait);
}

function glide() {
  if (glideTimer) return;
  const from = pet.getBounds();
  const angle = Math.random() * 2 * Math.PI;
  const distance = 80 + Math.random() * 160;
  const to = clamp({ ...from, x: from.x + Math.cos(angle) * distance, y: from.y + Math.sin(angle) * distance });
  const began = Date.now();
  pet.webContents.send('walk', { on: true, dir: to.x > from.x ? 'right' : 'left' });
  glideTimer = setInterval(() => {
    const t = Math.min((Date.now() - began) / WANDER.glide, 1);
    if (!canWander() || t === 1) { clearInterval(glideTimer); glideTimer = null; pet.webContents.send('walk', { on: false }); return; }
    const ease = t * t * (3 - 2 * t);
    pet.setBounds({ x: Math.round(from.x + (to.x - from.x) * ease), y: Math.round(from.y + (to.y - from.y) * ease), ...petSize() });
  }, 33);
}

function createPanel() {
  panel = createWindow('panel.html', { ...PANEL, transparent: true, hasShadow: false });
  panel.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); panel.hide(); } });
}
app.on('before-quit', () => { app.isQuitting = true; });

function placePanel() {
  const p = pet.getBounds();
  const area = screen.getDisplayMatching(p).workArea;
  if (panelFull) { panel.setBounds(area); return; }
  const want = settings.panel ?? PANEL;
  const size = { width: Math.min(want.width, area.width), height: Math.min(want.height, area.height) };
  const left = p.x - size.width - 8;
  panel.setBounds(clamp({
    x: left >= area.x ? left : p.x + p.width + 8,
    y: p.y + p.height - size.height,
    ...size,
  }));
}

function setPanelFull(on) {
  panelFull = on;
  placePanel();
  panel.webContents.send('panel-full', on);
}

function showPanel() {
  placePanel();
  panel.show();
  panel.focus();
  panel.webContents.send('focus-input');
}

function openMemo(id) {
  showPanel();
  panel.webContents.send('focus-memo', id);
}

function keepPetVisible() {
  pet.setBounds(clamp(pet.getBounds()));
  if (bubble.isVisible()) placeBubble();
}

// ---------- 말풍선과 알림 ----------

function createBubble() {
  // 입력 중인 창의 포커스를 뺏지 않는다.
  bubble = createWindow('bubble.html', { width: BUBBLE_WIDTH, height: 160, transparent: true, hasShadow: false, focusable: false });
  bubbles = new Bubbles({
    show: (b) => { bubble.webContents.send('bubble', b); broadcast(); },
    hide: () => { bubble.hide(); broadcast(); },
  });
  bubble.webContents.once('did-finish-load', () => {
    checkReminders();
    setInterval(() => { checkReminders(); maybeChat(); }, CHECK_EVERY);
  });
}

function placeBubble({ width, height } = bubble.getBounds()) {
  const p = pet.getBounds();
  const area = screen.getDisplayMatching(p).workArea;
  const side = p.y - height + 10 >= area.y ? 'above' : 'below';
  const b = clamp({
    x: p.x + p.width / 2 - width / 2,
    y: side === 'above' ? p.y - height + 10 : p.y + p.height - 6,
    width, height,
  });
  bubble.setBounds(b);
  // 꼬리 위치는 말풍선 본체(좌우 여백 12px 안쪽) 기준
  const tail = Math.max(22, Math.min(p.x + p.width / 2 - b.x - 12, width - 24 - 22));
  bubble.webContents.send('bubble-place', { side, tail });
}

function checkReminders() {
  if (!settings.bubbles) return;
  const now = new Date();
  const memos = store.list();
  for (const r of remind.dueReminders(memos, now)) bubbles.add({ kind: 'reminder', key: `${r.id} ${r.due}`, ...r });
  if (remind.digestReady(now, settings.digestDay)) {
    saveSettings({ digestDay: remind.dayKey(now) });
    const d = remind.digest(memos, now);
    if (d.today.length || d.overdue.length) bubbles.add({ kind: 'digest', key: 'digest', ...d });
  }
}

// 자리에 있고 다른 말풍선이나 메모 창이 없을 때만 말을 건다. 하루의 첫마디는 인사다.
const chatGap = () => CHAT.gap || chat.gap(settings.chat);

function maybeChat() {
  const now = new Date();
  if (!settings.bubbles || settings.chat === 'off' || !chat.awake(now)) return;
  if (bubbles.current) { chatAt = Math.max(chatAt, Date.now() + (CHAT.gap || CHAT.afterBubble)); return; }
  if (panel.isVisible() || dragTimer || powerMonitor.getSystemIdleTime() > CHAT.away) return;
  const today = remind.dayKey(now);
  const first = settings.chatDay !== today;
  if (!chatAt && !first) chatAt = Date.now() + chatGap();
  if (Date.now() < chatAt) return;
  const text = first ? chat.hello(now) : chat.line(now, settings.said);
  saveSettings({ chatDay: today, said: first ? settings.said : chat.remember(settings.said, text) });
  chatAt = Date.now() + chatGap();
  bubbles.add({ kind: 'chat', key: 'chat', text });
}

function announce(id) {
  const memo = store.get(id);
  if (!memo || !settings.bubbles) return;
  if (memo.status === 'failed') bubbles.add({ kind: 'failed', key: 'failed', id, title: memo.title, error: memo.error });
  else if (!panel.isVisible()) bubbles.add({ kind: 'saved', key: `saved ${id}`, id, title: memo.title, ...remind.promise(memo, new Date()) });
}

// 메모 창에서 지우거나 끝낸 일의 말풍선은 거둔다.
function pruneBubbles() {
  bubbles.prune((b) => {
    if (!settings.bubbles) return false;
    if (b.kind === 'digest') return true;
    if (b.kind === 'chat') return settings.chat !== 'off';
    const memo = store.get(b.id);
    if (b.kind === 'reminder') return Boolean(memo) && remind.targets(memo).some((t) => t.due === b.due);
    return b.kind === 'failed' ? memo?.status === 'failed' : Boolean(memo);
  });
}

const FONTS = { neujot: '느좋체', gamdasal: '감다살체' };

function setFont(font) {
  saveSettings({ font });
  for (const win of [panel, bubble]) win.webContents.send('font', font);
}

function createTray() {
  tray = new Tray(path.join(__dirname, 'ui', 'tray.png'));
  tray.setToolTip('Noteray');
  tray.on('click', showPanel);
  updateMenu();
}

function updateMenu() {
  const items = [
    { label: '메모 열기', click: showPanel },
    { label: '메모 폴더 열기', click: () => shell.openPath(store.root) },
    {
      label: '말풍선과 알림', type: 'checkbox', checked: settings.bubbles,
      click: (item) => { saveSettings({ bubbles: item.checked }); pruneBubbles(); checkReminders(); },
    },
    {
      label: 'Raymo 크기',
      submenu: Object.entries(SIZES).map(([n, label]) => ({ label, type: 'radio', checked: settings.size === Number(n), click: () => setPetSize(Number(n)) })),
    },
    {
      label: '글꼴',
      submenu: Object.entries(FONTS).map(([id, label]) => ({ label, type: 'radio', checked: settings.font === id, click: () => setFont(id) })),
    },
    {
      label: 'Raymo가 말 걸기',
      submenu: Object.entries({ off: '끄기', some: '가끔', often: '자주' }).map(([id, label]) => ({
        label, type: 'radio', checked: settings.chat === id,
        click: () => { saveSettings({ chat: id }); chatAt = 0; pruneBubbles(); },
      })),
    },
    { label: '혼자 떠다니기', type: 'checkbox', checked: settings.wander, click: (item) => saveSettings({ wander: item.checked }) },
  ];
  if (app.isPackaged) {
    items.push({
      label: 'Windows 시작할 때 켜기', type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    });
  }
  items.push({ type: 'separator' }, { label: '끝내기', click: () => app.quit() });
  menu = Menu.buildFromTemplate(items);
  tray.setContextMenu(menu);
}

// ---------- 메모 정리 ----------

function broadcast() {
  const list = store.list();
  const failed = list.filter((m) => m.status === 'failed').length;
  for (const win of [pet, panel]) {
    if (!win.isDestroyed()) win.webContents.send('changed', { pending: queue.length + (working ? 1 : 0), failed, ringing: bubbles.current?.kind === 'reminder', talking: bubbles.current?.kind === 'chat' });
  }
}

function enqueue(id) {
  if (!queue.includes(id)) queue.push(id);
  broadcast();
  work();
}

async function work() {
  if (working) return;
  working = true;
  while (queue.length) {
    const memo = store.get(queue.shift());
    if (!memo) continue;
    broadcast();
    try {
      const categories = [...new Set(store.list().map((m) => m.category).filter(Boolean))].slice(0, 40);
      const patch = await claude.organize(memo, { filesDir: store.filesDir(memo.id), categories, cwd: store.root });
      store.update(memo.id, { ...patch, status: 'done', error: null });
    } catch (e) {
      store.update(memo.id, { status: 'failed', error: e.message });
    }
    announce(memo.id);
  }
  working = false;
  broadcast();
}

// ---------- 화면에서 오는 요청 ----------

function handle(name, fn) {
  // 화면에는 오류 문구만 넘긴다.
  ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, value: await fn(...args) }; } catch (e) { return { ok: false, error: e.message }; }
  });
}

handle('state', () => ({ memos: store.list().map((m) => ({ ...m, tags: parseTags(m.body) })), shortcut: shortcutOk ? 'Ctrl+Alt+M' : null }));

handle('add', async (body, files) => {
  for (const f of files) {
    if (f.path) {
      const stat = await fs.promises.stat(f.path);
      if (!stat.isFile()) throw new Error(`폴더는 넣을 수 없어요: ${f.name}`);
      if (stat.size > MAX_FILE) throw new Error(`100MB가 넘는 파일은 넣을 수 없어요: ${f.name}`);
    }
  }
  if (!body.trim() && !files.length) throw new Error('메모할 내용이 없어요.');
  const memo = await store.create(body, files.map((f) => ({ ...f, data: f.data && Buffer.from(f.data) })));
  enqueue(memo.id);
});

handle('ask', async (question) => {
  const memos = store.list();
  if (!memos.length) return { answer: '아직 저장한 메모가 없어요.', ids: [] };
  try {
    return await claude.ask(question, memos, { cwd: store.root });
  } catch (e) {
    const ids = claude.rank(question, memos).filter((r) => r.score > 0).slice(0, 10).map((r) => r.memo.id);
    return { answer: `${e.message}\n대신 낱말이 겹치는 메모를 보여드릴게요.`, ids };
  }
});

handle('retry', (id) => {
  if (store.update(id, { status: 'pending', error: null })) enqueue(id);
  pruneBubbles();
});

handle('toggle-todo', (id, index, done) => {
  const memo = store.get(id);
  if (!memo?.todos[index]) return;
  store.update(id, { todos: memo.todos.map((t, i) => (i === index ? { ...t, done: Boolean(done) } : t)) });
  pruneBubbles();
  broadcast();
});

async function removeMemo(id) {
  await store.remove(id, (p) => shell.trashItem(p));
  pruneBubbles();
  broadcast();
}
handle('remove', removeMemo);

handle('bubble-ready', (serial, height, width) => {
  if (bubbles.current?.serial !== serial) return;
  placeBubble({ width: Math.min(Math.round(width), BUBBLE_WIDTH), height: Math.min(Math.round(height), 480) });
  bubble.showInactive();
});

handle('bubble-action', async (serial, name, itemId) => {
  const b = bubbles.current;
  if (b?.serial !== serial) return;
  const memo = store.get(b.id);
  // 메모를 열어 보는 것만으로는 알림을 끝낸 것으로 치지 않는다.
  if (name === 'open') openMemo(b.kind === 'digest' ? itemId : b.id);
  if (b.kind === 'reminder' && memo) {
    if (name === 'open') return;
    const now = new Date();
    if (name === 'complete') store.update(b.id, remind.complete(memo, b.due));
    if (name === 'snooze') store.update(b.id, remind.snooze(memo, b.due, now));
    if (name === 'close') store.update(b.id, remind.dismiss(memo, b.due));
  }
  bubbles.finish(serial);
  if (name === 'undo') await removeMemo(b.id);
  if (name === 'retry' && store.update(b.id, { status: 'pending', error: null })) enqueue(b.id);
  broadcast();
});

handle('show-file', (id, name) => {
  if (store.get(id)?.attachments.includes(name)) shell.showItemInFolder(path.join(store.filesDir(id), name));
});

handle('open-link', (url) => {
  if (['http:', 'https:'].includes(new URL(url).protocol)) return shell.openExternal(url);
});

handle('resize-pet', (step) => setPetSize(settings.size + Math.sign(step)));
handle('pet-menu', () => menu.popup());
handle('toggle-full', () => setPanelFull(!panelFull));
handle('hide-panel', () => panel.hide());
handle('toggle-panel', () => (panel.isVisible() ? panel.hide() : showPanel()));

// CSS 끌기 영역은 클릭과 파일 놓기를 막으므로 직접 옮긴다.
// 배율이 다른 모니터 사이에서 창 크기가 변하지 않도록 크기도 매번 지정한다.
ipcMain.on('drag-start', () => {
  clearInterval(dragTimer);
  const from = screen.getCursorScreenPoint();
  const { x, y } = pet.getBounds();
  dragTimer = setInterval(() => {
    const now = screen.getCursorScreenPoint();
    pet.setBounds({ x: x + now.x - from.x, y: y + now.y - from.y, ...petSize() });
    if (panel.isVisible()) placePanel();
    if (bubble.isVisible()) placeBubble();
  }, 16);
});

// 투명한 창은 Windows에서 가장자리로 크기를 바꿀 수 없어 직접 늘이고 줄인다.
ipcMain.on('size-start', (_e, edge) => {
  clearInterval(sizeTimer);
  if (panelFull) return;
  const from = screen.getCursorScreenPoint();
  const b = panel.getBounds();
  const area = screen.getDisplayMatching(b).workArea;
  const right = b.x + b.width;
  const bottom = b.y + b.height;
  const fit = (n, min, max) => Math.round(Math.max(min, Math.min(n, max)));
  sizeTimer = setInterval(() => {
    const now = screen.getCursorScreenPoint();
    const dx = now.x - from.x;
    const dy = now.y - from.y;
    const next = { ...b };
    if (edge.includes('e')) next.width = fit(b.width + dx, PANEL_MIN.width, area.x + area.width - b.x);
    if (edge.includes('s')) next.height = fit(b.height + dy, PANEL_MIN.height, area.y + area.height - b.y);
    if (edge.includes('w')) { next.width = fit(b.width - dx, PANEL_MIN.width, right - area.x); next.x = right - next.width; }
    if (edge.includes('n')) { next.height = fit(b.height - dy, PANEL_MIN.height, bottom - area.y); next.y = bottom - next.height; }
    panel.setBounds(next);
  }, 16);
});

ipcMain.on('size-end', () => {
  if (!sizeTimer) return;
  clearInterval(sizeTimer);
  sizeTimer = null;
  const { width, height } = panel.getBounds();
  saveSettings({ panel: { width, height } });
});

ipcMain.on('drag-end', () => {
  if (!dragTimer) return;
  clearInterval(dragTimer);
  dragTimer = null;
  keepPetVisible();
  const { x, y } = pet.getBounds();
  saveSettings({ x, y });
});
