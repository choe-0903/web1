const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./lib/store');
const claude = require('./lib/claude');

const SHORTCUT = 'Control+Alt+M';
const PET = { width: 88, height: 88 };
const PANEL = { width: 380, height: 560 };
const WANDER = { wait: Number(process.env.MEMO_BUDDY_WANDER_MS) || 15_000, glide: 6_000 };
const MAX_FILE = 100 * 1024 * 1024;

let store, pet, panel, tray, settingsFile;
let dragTimer = null;
let shortcutOk = true;
let settings = { wander: true };
let glideTimer = null;
const queue = [];
let working = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showPanel());
  app.whenReady().then(start);
}

function start() {
  app.setAppUserModelId('com.choe0903.memobuddy');
  store = new Store(process.env.MEMO_BUDDY_DIR || path.join(app.getPath('home'), 'MemoBuddy'));
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch { /* 첫 실행 */ }
  createPet();
  createPanel();
  createTray();
  shortcutOk = globalShortcut.register(SHORTCUT, showPanel);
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

function createPet() {
  const area = screen.getPrimaryDisplay().workArea;
  let pos = { x: area.x + area.width - PET.width - 24, y: area.y + area.height - PET.height - 24 };
  if (Number.isFinite(settings.x) && Number.isFinite(settings.y)) pos = { x: settings.x, y: settings.y };
  pet = createWindow('pet.html', { ...clamp({ ...pos, ...PET }), transparent: true, hasShadow: false });
  pet.once('ready-to-show', () => pet.showInactive());
  scheduleWander();
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
}

// 가끔 가까운 곳으로 천천히 떠간다. 쓰려고 다가오거나 메모 창이 열려 있으면 멈춘다.
function canWander() {
  if (!settings.wander || dragTimer || panel.isVisible()) return false;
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
  glideTimer = setInterval(() => {
    const t = Math.min((Date.now() - began) / WANDER.glide, 1);
    if (!canWander() || t === 1) { clearInterval(glideTimer); glideTimer = null; return; }
    const ease = t * t * (3 - 2 * t);
    pet.setBounds({ x: Math.round(from.x + (to.x - from.x) * ease), y: Math.round(from.y + (to.y - from.y) * ease), ...PET });
  }, 33);
}

function createPanel() {
  panel = createWindow('panel.html', PANEL);
  panel.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); panel.hide(); } });
}
app.on('before-quit', () => { app.isQuitting = true; });

function placePanel() {
  const p = pet.getBounds();
  const area = screen.getDisplayMatching(p).workArea;
  const left = p.x - PANEL.width - 8;
  panel.setBounds(clamp({
    x: left >= area.x ? left : p.x + p.width + 8,
    y: p.y + p.height - PANEL.height,
    ...PANEL,
  }));
}

function showPanel() {
  placePanel();
  panel.show();
  panel.focus();
  panel.webContents.send('focus-input');
}

function keepPetVisible() { pet.setBounds(clamp(pet.getBounds())); }

function createTray() {
  // 16x16 단색 사각형 임시 아이콘 (디자인 적용 때 교체)
  tray = new Tray(nativeImage.createFromBitmap(Buffer.alloc(16 * 16 * 4, 0xff), { width: 16, height: 16 }));
  tray.setToolTip('메모 비서');
  tray.on('click', showPanel);
  const items = [
    { label: '메모 열기', click: showPanel },
    { label: '메모 폴더 열기', click: () => shell.openPath(store.root) },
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
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

// ---------- 메모 정리 ----------

function broadcast() {
  const list = store.list();
  const failed = list.filter((m) => m.status === 'failed').length;
  for (const win of [pet, panel]) {
    if (!win.isDestroyed()) win.webContents.send('changed', { pending: queue.length + (working ? 1 : 0), failed });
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

handle('state', () => ({ memos: store.list(), shortcut: shortcutOk ? 'Ctrl+Alt+M' : null }));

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
});

handle('toggle-todo', (id, index, done) => {
  const memo = store.get(id);
  if (!memo?.todos[index]) return;
  store.update(id, { todos: memo.todos.map((t, i) => (i === index ? { ...t, done: Boolean(done) } : t)) });
  broadcast();
});

handle('remove', async (id) => {
  await store.remove(id, (p) => shell.trashItem(p));
  broadcast();
});

handle('show-file', (id, name) => {
  if (store.get(id)?.attachments.includes(name)) shell.showItemInFolder(path.join(store.filesDir(id), name));
});

handle('open-link', (url) => {
  if (['http:', 'https:'].includes(new URL(url).protocol)) return shell.openExternal(url);
});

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
    pet.setBounds({ x: x + now.x - from.x, y: y + now.y - from.y, ...PET });
    if (panel.isVisible()) placePanel();
  }, 16);
});

ipcMain.on('drag-end', () => {
  if (!dragTimer) return;
  clearInterval(dragTimer);
  dragTimer = null;
  keepPetVisible();
  const { x, y } = pet.getBounds();
  saveSettings({ x, y });
});
