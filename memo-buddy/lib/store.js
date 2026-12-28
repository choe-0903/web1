// 메모 1개 = 마크다운 파일 1개. 머리말의 값은 한 줄짜리 JSON이라 메모장으로도 읽을 수 있다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FIELDS = ['id', 'created', 'status', 'error', 'title', 'summary', 'category', 'due', 'todos', 'attachments', 'remind'];
const ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;

function serialize(memo) {
  const head = FIELDS.map((k) => `${k}: ${JSON.stringify(memo[k] ?? null)}`).join('\n');
  return `---\n${head}\n---\n${memo.body}`;
}

function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error('머리말이 없습니다');
  const memo = { body: m[2] };
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(': ');
    const key = line.slice(0, i);
    if (FIELDS.includes(key)) memo[key] = JSON.parse(line.slice(i + 2));
  }
  if (!ID.test(memo.id)) throw new Error('id가 올바르지 않습니다');
  memo.todos ??= [];
  memo.attachments ??= [];
  memo.remind ??= {};
  return memo;
}

function newId(now) {
  const p = (n) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  const time = `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${day}-${time}-${crypto.randomBytes(3).toString('hex')}`;
}

// Windows에서 쓸 수 없는 글자와 예약된 이름을 피한다.
function safeName(name) {
  const clean = path.win32.basename(String(name)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '');
  const ext = path.extname(clean).slice(0, 20);
  const stem = path.basename(clean, path.extname(clean)).slice(0, 100) || 'file';
  return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem) ? `_${stem}` : stem) + ext;
}

class Store {
  constructor(root) {
    this.root = root;
    this.memos = new Map();
    fs.mkdirSync(path.join(root, 'memos'), { recursive: true });
    fs.mkdirSync(path.join(root, 'files'), { recursive: true });
    for (const name of fs.readdirSync(path.join(root, 'memos'))) {
      if (!name.endsWith('.md')) continue;
      try {
        const memo = parse(fs.readFileSync(path.join(root, 'memos', name), 'utf8'));
        if (`${memo.id}.md` === name) this.memos.set(memo.id, memo);
      } catch (e) {
        console.warn(`읽지 못한 메모 (파일은 그대로 둠): ${name}: ${e.message}`);
      }
    }
  }

  memoPath(id) { return path.join(this.root, 'memos', `${id}.md`); }
  filesDir(id) { return path.join(this.root, 'files', id); }
  get(id) { return this.memos.get(id); }
  list() { return [...this.memos.values()].sort((a, b) => b.created.localeCompare(a.created)); }

  save(memo) {
    const file = this.memoPath(memo.id);
    fs.writeFileSync(`${file}.tmp`, serialize(memo), 'utf8');
    fs.renameSync(`${file}.tmp`, file);
    this.memos.set(memo.id, memo);
  }

  // files: [{ name, path }] 또는 [{ name, data }]
  async create(body, files = []) {
    const now = new Date();
    const id = newId(now);
    const attachments = [];
    try {
      for (const f of files) {
        const dir = this.filesDir(id);
        fs.mkdirSync(dir, { recursive: true });
        let name = safeName(f.name);
        for (let n = 2; attachments.some((a) => a.toLowerCase() === name.toLowerCase()); n++) name = `${n}_${safeName(f.name)}`;
        if (f.path) await fs.promises.copyFile(f.path, path.join(dir, name));
        else await fs.promises.writeFile(path.join(dir, name), f.data);
        attachments.push(name);
      }
      const title = (body.trim().split('\n')[0] || attachments[0] || '메모').slice(0, 60);
      const memo = {
        id, created: now.toISOString(), status: 'pending', error: null,
        title, summary: '', category: '', due: null, todos: [], attachments, remind: {}, body,
      };
      this.save(memo);
      return memo;
    } catch (e) {
      fs.rmSync(this.filesDir(id), { recursive: true, force: true });
      throw e;
    }
  }

  // 정리하는 사이에 메모가 지워졌으면 되살리지 않는다.
  update(id, patch) {
    const memo = this.memos.get(id);
    if (memo) this.save({ ...memo, ...patch });
    return this.memos.get(id);
  }

  async remove(id, trash) {
    if (!this.memos.has(id)) return;
    await trash(this.memoPath(id));
    this.memos.delete(id);
    if (fs.existsSync(this.filesDir(id))) await trash(this.filesDir(id));
  }
}

module.exports = { Store, serialize, parse, safeName };
