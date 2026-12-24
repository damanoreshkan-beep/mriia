import { filter, flatMap, pipe, range, uniqueBy } from "@microspec/core/runtime/remeda.js";

export function videoId(s) {
  let u;
  try { u = new URL(String(s || "").trim()); } catch { return null; }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname)) return null;
  const v = u.searchParams.get("v");
  if (v && /^[\w-]{11}$/.test(v)) return v;
  const m = u.pathname.match(/^\/(?:shorts\/|embed\/|live\/)?([\w-]{11})\/?$/);
  return m ? m[1] : null;
}

export const clock = (sec) => `${Math.floor((sec || 0) / 60)}:${String(Math.round(sec || 0) % 60).padStart(2, "0")}`;

export const byline = (m) => [m.artist, m.album, m.year].filter(Boolean).join(" · ");

export const errorKey = (status) => (status === 401 ? "" : status === 413 ? "errLong" : status === 429 ? "errBusy" : status === 400 ? "errLink" : "errMeta");

export function libraryMatch(song, rows) {
  if (!song?.title?.trim() || !song.artist?.trim() || !(song.dur > 0)) return null;
  const same = (a, b) => String(a || "").normalize().trim() === b.normalize().trim();
  const copies = rows.filter((r) => r.id && r.dur > 0 && Math.abs(r.dur - song.dur) <= 1 &&
    same(r.title, song.title) && same(r.artist, song.artist));
  return copies.length === 1 ? copies[0].id : null;
}

export const FIXTURE_LINK = "https://music.youtube.com/watch?v=dQw4w9WgXcQ";
export const FIXTURE_LIKES = {
  connected: true, channel: "Оксана", next: "more",
  songs: [
    { id: "dQw4w9WgXcQ", title: "Never Gonna Give You Up", artist: "Rick Astley", dur: 213, cover: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg", url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ" },
    { id: "fJ9rUzIMcZQ", title: "Bohemian Rhapsody", artist: "Queen", dur: 355, cover: "https://i.ytimg.com/vi/fJ9rUzIMcZQ/mqdefault.jpg", url: "https://music.youtube.com/watch?v=fJ9rUzIMcZQ" },
    { id: "kXYiU_JCYtU", title: "Numb", artist: "Linkin Park", dur: 187, cover: "https://i.ytimg.com/vi/kXYiU_JCYtU/mqdefault.jpg", url: "https://music.youtube.com/watch?v=kXYiU_JCYtU" },
    { id: "pAgnJDJN4VA", title: "Back In Black", artist: "AC/DC", dur: 255, cover: "https://i.ytimg.com/vi/pAgnJDJN4VA/mqdefault.jpg", url: "https://music.youtube.com/watch?v=pAgnJDJN4VA" },
  ],
};

export const FIXTURE_META ={ id: "dQw4w9WgXcQ", title: "Never Gonna Give You Up", artist: "Rick Astley", album: "Whenever You Need Somebody", year: 1987, duration: 213, cover: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg" };

export const songOfFound = (f) => ({ id: f.id, title: f.title || "", artist: f.artist || "", album: f.album || "", dur: f.duration || 0, cover: f.cover || null, url: `https://music.youtube.com/watch?v=${f.id}` });

export const FIXTURE_QUERY = "океан ельзи";
export const FIXTURE_SEARCH = { songs: [
  { id: "sx5oqwa-Dps", title: "Без бою", artist: "Океан Ельзи", album: "Gloria", duration: 260, cover: "https://i.ytimg.com/vi/sx5oqwa-Dps/mqdefault.jpg" },
  { id: "8wWrzr3_46Y", title: "Обійми", artist: "Океан Ельзи", album: "Земля", duration: 225, cover: "https://i.ytimg.com/vi/8wWrzr3_46Y/mqdefault.jpg" },
  { id: "kKbuv7NAMTc", title: "Я так хочу...", artist: "Океан Ельзи", album: "Dolce vita", duration: 282, cover: "https://i.ytimg.com/vi/kKbuv7NAMTc/mqdefault.jpg" },
  { id: "hTU6Kz6muXQ", title: "Дві весни", artist: "Jerry Heil і Sviatoslav Vakarchuk", album: "Дві весни", duration: 231, cover: "https://i.ytimg.com/vi/hTU6Kz6muXQ/mqdefault.jpg" },
] };

export function mixRadios(lists, skip = []) {
  const skipped = new Set(skip);
  return pipe(
    range(0, Math.max(0, ...lists.map((l) => l.length))),
    flatMap((i) => lists.filter((l) => i < l.length).map((l) => l[i])),
    filter((song) => !skipped.has(song.id)),
    uniqueBy((song) => song.id),
  );
}

export const FIXTURE_RADIO = { songs: [
  { id: "EdSz0PeLVgY", title: "З якого ти поверху неба?", artist: "Jerry Heil і YARMAK", album: "АРХЕТИПИ", duration: 197, cover: "https://i.ytimg.com/vi/EdSz0PeLVgY/mqdefault.jpg" },
  { id: "iJF2vlu0308", title: "Твій на 100%", artist: "БумБокс", album: "Таємний код Рубікон Частина 1", duration: 286, cover: "https://i.ytimg.com/vi/iJF2vlu0308/mqdefault.jpg" },
  { id: "xrI5jBPT4Cw", title: "Оберіг", artist: "Святослав Вакарчук", album: "Оранжерея", duration: 214, cover: "https://i.ytimg.com/vi/xrI5jBPT4Cw/mqdefault.jpg" },
  { id: "lf7NA8FwMxo", title: "Пробач", artist: "SHUMEI", album: "Пробач", duration: 160, cover: "https://i.ytimg.com/vi/lf7NA8FwMxo/mqdefault.jpg" },
] };
