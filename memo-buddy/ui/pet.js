const pet = document.getElementById('pet');
let status = { pending: 0, failed: 0 };
pet.append(ray());
let hover = false;
let flash = null;
let flashTimer;

function draw() {
  const state = hover ? 'hover' : flash ?? (status.ringing ? 'ring' : status.talking ? 'hover' : status.pending ? 'busy' : status.failed ? 'failed' : 'idle');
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

let wheelAt = 0;
pet.addEventListener('wheel', (e) => {
  if (e.timeStamp - wheelAt < 180 || !e.deltaY) return; // 터치패드는 휠을 잘게 나눠 보낸다
  wheelAt = e.timeStamp;
  buddy.resizePet(e.deltaY < 0 ? 1 : -1);
}, { passive: true });
pet.addEventListener('contextmenu', () => buddy.petMenu());

acceptDrops({
  onHover: (on) => { hover = on; draw(); },
  onSaved: () => show('saved', '저장했어요'),
  onError: (message) => show('error', message),
});
buddy.onWalk(({ on, dir }) => { pet.dataset.walk = on; if (dir) pet.dataset.dir = dir; });
buddy.onChanged((s) => { status = s; draw(); });
draw();
