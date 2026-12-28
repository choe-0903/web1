// 말풍선을 한 번에 하나씩 보여주는 줄. 알림이 저장 안내보다 먼저다.
const ORDER = { reminder: 0, digest: 1, failed: 2, saved: 3, chat: 4 };

class Bubbles {
  constructor({ show, hide }) {
    Object.assign(this, { show, hide, queue: [], current: null, serial: 0 });
  }

  add(bubble) {
    const all = [this.current, ...this.queue];
    if (all.some((b) => b?.key === bubble.key)) return;
    this.queue.push({ ...bubble, serial: ++this.serial });
    this.queue.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.serial - b.serial);
    if (this.current?.kind === 'chat') this.finish(this.current.serial); // 잡담은 바로 비켜준다
    else this.next();
  }

  next() {
    if (this.current || !this.queue.length) return;
    this.current = this.queue.shift();
    this.show(this.current);
  }

  // 늦게 온 클릭이 다음 말풍선에 적용되지 않도록 번호를 확인한다.
  finish(serial) {
    const done = this.current;
    if (!done || done.serial !== serial) return null;
    this.current = null;
    this.next();
    if (!this.current) this.hide();
    return done;
  }

  prune(keep) {
    this.queue = this.queue.filter(keep);
    if (this.current && !keep(this.current)) this.finish(this.current.serial);
  }
}

module.exports = { Bubbles };
