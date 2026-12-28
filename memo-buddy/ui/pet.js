const pet = document.getElementById('pet');
pet.append(sheep());
let status = { pending: 0, failed: 0 };
let hover = false;
let flash = null;
let flashTimer;

function draw() {
  const state = hover ? 'hover' : flash ?? (status.ringing ? 'ring' : status.pending ? 'busy' : status.failed ? 'failed' : 'idle');
  pet.dataset.state = state;
}

function show(state, title) {
  flash = state;
  pet.title = title;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flash = null; draw(); }, state === 'error' ? 5000 : 1200);
  draw();
}

// 조금이라도 끌면 이동, 아니면 클릭
let down = null;
let moved = false;
pet.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY };
  moved = false;
  pet.setPointerCapture(e.pointerId);
});
pet.addEventListener('pointermove', (e) => {
  if (down && !moved && Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) {
    moved = true;
    buddy.dragStart();
  }
});
function release() {
  if (moved) buddy.dragEnd();
  down = null;
}
pet.addEventListener('pointerup', release);
pet.addEventListener('pointercancel', release);
pet.addEventListener('click', () => { if (!moved) buddy.togglePanel(); moved = false; });

acceptDrops({
  onHover: (on) => { hover = on; draw(); },
  onSaved: () => show('saved', '저장했어요'),
  onError: (message) => show('error', message),
});
buddy.onWalk(({ on, dir }) => { pet.dataset.walk = on; if (dir) pet.dataset.dir = dir; });
buddy.onChanged((s) => { status = s; draw(); });
draw();
