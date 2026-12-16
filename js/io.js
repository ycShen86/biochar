// Where the project files come from and where edits go.
//  - FolderSource: Chrome/Edge "open folder" (File System Access API), reads and writes the real folder.
//  - FileListSource: any browser, folder picked with <input webkitdirectory>; read-only, saves are downloads.
//  - UrlSource: files served next to the page (?data=<url>), read-only; used for testing.
const IDB = 'biochar-web', STORE = 'handles';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
export async function rememberHandle(h) { try { const db = await idb(); db.transaction(STORE, 'readwrite').objectStore(STORE).put(h, 'root'); } catch (e) {} }
export async function recallHandle() { try { const db = await idb(); return await new Promise(res => { const r = db.transaction(STORE).objectStore(STORE).get('root'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch (e) { return null; } }
export const canWriteFolders = () => 'showDirectoryPicker' in window;

export class FolderSource {
  constructor(root) { this.root = root; this.name = root.name; this.writable = true; }
  async dir(parts, create = false) { let d = this.root; for (const p of parts) d = await d.getDirectoryHandle(p, { create }); return d; }
  async file(path) { const parts = path.split('/'), name = parts.pop(); try { return await (await (await this.dir(parts)).getFileHandle(name)).getFile(); } catch (e) { return null; } }
  async text(path) { const f = await this.file(path); return f ? f.text() : null; }
  async write(path, data) { const parts = path.split('/'), name = parts.pop(), d = await this.dir(parts, true), h = await d.getFileHandle(name, { create: true }), w = await h.createWritable(); await w.write(data); await w.close(); }
  async list(path) { try { const d = await this.dir(path ? path.split('/') : []), out = []; for await (const [n, h] of d.entries()) out.push({ name: n, dir: h.kind === 'directory' }); return out; } catch (e) { return []; } }
}
export class FileListSource {
  constructor(files) { this.writable = false; this.map = new Map(); for (const f of files) { const p = (f.webkitRelativePath || f.name).split('/'); this.name = p[0]; this.map.set(p.slice(1).join('/'), f); } }
  async file(path) { return this.map.get(path) || null; }
  async text(path) { const f = this.map.get(path); return f ? f.text() : null; }
  async write(path, data) { download(path.split('/').pop(), data); }
  async list(path) { const pre = path ? path + '/' : '', out = new Map(); for (const k of this.map.keys()) if (k.startsWith(pre)) { const rest = k.slice(pre.length).split('/'); out.set(rest[0], rest.length > 1); } return [...out].map(([name, dir]) => ({ name, dir })); }
}
export class UrlSource {
  constructor(base) { this.base = base.replace(/\/?$/, '/'); this.name = base; this.writable = false; this.cache = new Map(); }
  url(path) { return this.base + path.split('/').map(encodeURIComponent).join('/'); }
  async file(path) { const r = await fetch(this.url(path)); return r.ok ? r.blob() : null; }
  async text(path) { const r = await fetch(this.url(path)); return r.ok ? r.text() : null; }
  async write() {}
  async list(path) { const r = await fetch(this.url(path) + '/'); if (!r.ok) return []; const html = await r.text(); return [...html.matchAll(/href="([^"?]+)"/g)].map(m => decodeURIComponent(m[1])).filter(n => !n.startsWith('/') && !n.startsWith('..')).map(n => ({ name: n.replace(/\/$/, ''), dir: n.endsWith('/') })); }
}
export function download(name, data) { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
