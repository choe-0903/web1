const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function call(name, ...args) {
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

// 탐색기에서 온 파일은 경로로, 붙여넣은 캡처나 브라우저 이미지는 내용으로 넘긴다.
async function describe(file) {
  const path = webUtils.getPathForFile(file);
  const name = file.name || 'image.png';
  if (path) return { name, path };
  if (file.size > 100 * 1024 * 1024) throw new Error(`100MB가 넘는 파일은 넣을 수 없어요: ${name}`);
  return { name, data: new Uint8Array(await file.arrayBuffer()) };
}

ipcRenderer.on('font', (_e, font) => { document.documentElement.dataset.font = font; });

contextBridge.exposeInMainWorld('buddy', {
  state: () => call('state'),
  add: async (body, files = []) => call('add', body, await Promise.all(files.map(describe))),
  ask: (q) => call('ask', q),
  retry: (id) => call('retry', id),
  toggleTodo: (id, i, done) => call('toggle-todo', id, i, done),
  remove: (id) => call('remove', id),
  showFile: (id, name) => call('show-file', id, name),
  openLink: (url) => call('open-link', url),
  hidePanel: () => call('hide-panel'),
  togglePanel: () => call('toggle-panel'),
  bubbleReady: (serial, height, width) => call('bubble-ready', serial, height, width),
  bubbleAction: (serial, name, id) => call('bubble-action', serial, name, id),
  onWalk: (fn) => ipcRenderer.on('walk', (_e, w) => fn(w)),
  onBubble: (fn) => ipcRenderer.on('bubble', (_e, b) => fn(b)),
  onBubblePlace: (fn) => ipcRenderer.on('bubble-place', (_e, p) => fn(p)),
  onFocusMemo: (fn) => ipcRenderer.on('focus-memo', (_e, id) => fn(id)),
  resizePet: (step) => call('resize-pet', step),
  petMenu: () => call('pet-menu'),
  toggleFull: () => call('toggle-full'),
  onFull: (fn) => ipcRenderer.on('panel-full', (_e, on) => fn(on)),
  sizeStart: (edge) => ipcRenderer.send('size-start', edge),
  sizeEnd: () => ipcRenderer.send('size-end'),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  onChanged: (fn) => ipcRenderer.on('changed', (_e, s) => fn(s)),
  onFocusInput: (fn) => ipcRenderer.on('focus-input', () => fn()),
});
