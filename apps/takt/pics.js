const DB = "takt", STORE = "pics";
export const SLOT = 512;
export const PIC_MAX_BYTES = 16 * 1024 * 1024;

let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = globalThis.indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
  });
}
export const putPic = (id, blob) => run("readwrite", (s) => s.put(blob, id));
export const getPic = (id) => run("readonly", (s) => s.get(id));
export const delPic = (id) => run("readwrite", (s) => s.delete(id));

export function createAtlas(slots = 3) {
  const canvases = typeof document === "undefined" ? [] : Array.from({ length: slots }, () => {
    const c = document.createElement("canvas");
    c.width = c.height = SLOT;
    return c;
  });
  const queue = new Set();
  const sheet = {
    w: SLOT, h: SLOT * slots,
    next() {
      const it = queue.values().next();
      if (it.done) return null;
      queue.delete(it.value);
      return { x: 0, y: it.value * SLOT, src: canvases[it.value] };
    },
    pending: () => queue.size > 0,
  };
  const draw = (slot, src) => {
    const g = canvases[slot]?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, SLOT, SLOT);
    try { g.drawImage(src, 0, 0, SLOT, SLOT); } catch { }
    queue.add(slot);
  };
  return { sheet, draw };
}

async function still(blob) {
  const bmp = await createImageBitmap(blob);
  return { aspect: bmp.width / Math.max(1, bmp.height), animated: false, first: bmp, tick: () => {}, close: () => bmp.close?.() };
}

export async function openPic(blob) {
  const ID = globalThis.ImageDecoder;
  let ok = false;
  try { ok = !!ID && !!blob.type && (await ID.isTypeSupported(blob.type)); } catch { ok = false; }
  if (!ok) return still(blob);
  const dec = new ID({ data: await blob.arrayBuffer(), type: blob.type });
  await dec.tracks.ready;
  const track = dec.tracks.selectedTrack;
  if (!track?.animated) { dec.close(); return still(blob); }
  await dec.completed;
  const count = Math.max(1, track.frameCount);
  const r0 = await dec.decode({ frameIndex: 0 });
  const aspect = r0.image.displayWidth / Math.max(1, r0.image.displayHeight);
  let idx = 1 % count, due = performance.now() + Math.max(20, (r0.image.duration || 100000) / 1000), busy = false, closed = false;
  return {
    aspect, animated: true, first: r0.image,
    tick(now, draw) {
      if (busy || closed || now < due) return;
      busy = true;
      dec.decode({ frameIndex: idx }).then((r) => {
        if (!closed) draw(r.image);
        due = performance.now() + Math.max(20, (r.image.duration || 100000) / 1000);
        r.image.close();
        idx = (idx + 1) % count;
      }).catch(() => {}).finally(() => { busy = false; });
    },
    close() { closed = true; try { dec.close(); } catch { } },
  };
}
