// 파일, 링크, 글을 끌어다 놓으면 메모로 저장한다. 두 창이 함께 쓴다.
function acceptDrops({ onHover, onSaved, onError }) {
  let depth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); if (++depth === 1) onHover(true); });
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; onHover(false); } });
  addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  addEventListener('drop', async (e) => {
    e.preventDefault();
    depth = 0;
    onHover(false);
    // dataTransfer는 await 뒤에 비워지므로 먼저 읽는다.
    const files = [...e.dataTransfer.files];
    const text = e.dataTransfer.getData('text/plain');
    const url = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).find((l) => l && !l.startsWith('#')) ?? '';
    const body = files.length || text.includes(url) ? text : [text, url].filter(Boolean).join('\n');
    try {
      await buddy.add(body, files);
      onSaved();
    } catch (err) { onError(err.message); }
  });
}
