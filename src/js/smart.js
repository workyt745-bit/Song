/* Smart lists, listening stats and the duplicate finder. */
"use strict";

const DAY = 864e5;
const dayKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

/* ---------- Listening time (called often from tick) ---------- */
let listenWall = 0;
function trackListening() {
  const now = Date.now(), s = curSong();
  const dt = listenWall ? (now - listenWall) / 1000 : 0;
  listenWall = now;
  if (!s || audio.paused || dt <= 0 || dt > 2) return;
  const L = (store.listen = store.listen || { total: 0, days: {}, songs: {} });
  L.total = (L.total || 0) + dt;
  const k = dayKey();
  L.days[k] = (L.days[k] || 0) + dt;
  L.songs[s.id] = (L.songs[s.id] || 0) + dt;
  // Year by year, for "Your year in music". The first time, what Pulse already knows goes into this year.
  const y = String(new Date().getFullYear());
  if (!L.yr) L.yr = { [y]: { songs: { ...L.songs } } };
  const Y = L.yr[y] || (L.yr[y] = { songs: {} });
  Y.songs[s.id] = (Y.songs[s.id] || 0) + dt;
}

/* ---------- Smart lists ---------- */
const SMART = {
  recent: {
    name: "Recently added", hint: "The newest songs in your folders.",
    songs: () => lib.songs.slice().sort((a, b) => b.mtime - a.mtime).slice(0, 50),
  },
  most: {
    name: "Most played", hint: "The songs you play again and again.",
    songs: () => lib.songs.filter((s) => store.plays[s.id] > 0).sort((a, b) => store.plays[b.id] - store.plays[a.id]).slice(0, 50),
  },
  forgotten: {
    name: "Forgotten favorites", hint: "Songs you liked but haven’t played for a month.",
    songs: () => {
      const cut = Date.now() - 30 * DAY, lp = store.lastPlayed || {};
      return likedSongs().filter((s) => (lp[s.id] || 0) < cut).sort((a, b) => (lp[a.id] || 0) - (lp[b.id] || 0));
    },
  },
  stale: {
    name: "Not played in 30 days", hint: "Songs you played before, but not for a month.",
    songs: () => {
      const cut = Date.now() - 30 * DAY, lp = store.lastPlayed || {};
      return lib.songs.filter((s) => store.plays[s.id] > 0 && (lp[s.id] || 0) < cut)
        .sort((a, b) => ((lp[a.id] || 0) - (lp[b.id] || 0)) || (store.plays[b.id] - store.plays[a.id])).slice(0, 100);
    },
  },
};

function smartShelf(sc) {
  const box = el("div");
  box.innerHTML = `<div class="shelf-title">Made for you</div>`;
  const row = el("div", "smart-row");
  for (const [id, d] of Object.entries(SMART)) {
    const list = d.songs();
    const b = el("button", "smart-card", `<div class="sm-cover"></div><div class="sm-t"></div><div class="sm-s"></div>`);
    const first = list.find((s) => s.cover);
    const cv = coverEl("");
    setCover(cv, first && first.cover, d.name);
    b.querySelector(".sm-cover").appendChild(cv);
    b.querySelector(".sm-t").textContent = d.name;
    b.querySelector(".sm-s").textContent = list.length ? plural(list.length, "song") : id === "most" ? "Play some songs first" : id === "forgotten" ? "Like songs to fill this" : id === "stale" ? "Fills up as time passes" : "Nothing yet";
    b.onclick = () => go({ t: "smart", id });
    row.appendChild(b);
  }
  box.appendChild(row);
  sc.appendChild(box);
}

function viewSmart(sc, id) {
  const d = SMART[id];
  if (!d) return go({ t: "home" }, false);
  const songs = d.songs();
  const total = songs.reduce((t, s) => t + s.duration, 0);
  sc.appendChild(pageHead(d.name, songs.length ? `${plural(songs.length, "song")} · ${fmtTotal(total)}` : d.hint, songs.length ? actionBar(songs) : null));
  if (!songs.length) {
    const msg = id === "most" ? "Songs you play for more than 30 seconds are counted here." : id === "forgotten" ? "Heart some songs and, when you haven’t played one for a month, it comes back here." : id === "stale" ? "Songs you have played before, but not for 30 days, show up here." : "Add a folder to see your newest songs.";
    return sc.appendChild(emptyState("note", "Nothing here yet", msg, null, null, true));
  }
  sc.appendChild(songHeader({}));
  songList(sc, songs, {});
}

/* ---------- Stats ---------- */
let statsYear = String(new Date().getFullYear());
function hoursText(sec) {
  if (sec < 60) return Math.round(sec) + " sec";
  if (sec < 3600) return Math.round(sec / 60) + " min";
  return (sec / 3600).toFixed(sec < 36000 ? 1 : 0) + " hours";
}
function viewStats(sc) {
  const L = store.listen || { total: 0, days: {}, songs: {} };
  sc.appendChild(pageHead("Your listening", L.total ? `${hoursText(L.total)} of music so far` : "Pulse counts the time you spend listening, only on this PC."));
  if (!L.total) return sc.appendChild(emptyState("note", "No listening yet", "Play some songs and your top songs, top artists and listening time will show up here.", null, null, true));

  const days = [];
  for (let i = 6; i >= 0; i--) { const t = Date.now() - i * DAY, k = dayKey(t); days.push({ k, sec: L.days[k] || 0, name: new Date(t).toLocaleDateString(undefined, { weekday: "short" }) }); }
  const week = days.reduce((t, d) => t + d.sec, 0), max = Math.max(...days.map((d) => d.sec), 60);

  const topSongs = Object.entries(L.songs).map(([id, sec]) => ({ s: lib.byId.get(id), sec })).filter((x) => x.s).sort((a, b) => b.sec - a.sec);
  const byArtist = new Map();
  for (const { s, sec } of topSongs) for (const n of allArtists(s.artist)) byArtist.set(n, (byArtist.get(n) || 0) + sec);
  const topArtists = [...byArtist.entries()].sort((a, b) => b[1] - a[1]);

  const wrap = el("div", "stats");
  wrap.innerHTML = `
    <div class="st-tiles">
      <div class="st-tile"><b>${esc(hoursText(L.total))}</b><span>all time</span></div>
      <div class="st-tile"><b>${esc(hoursText(week))}</b><span>last 7 days</span></div>
      <div class="st-tile"><b>${plural(Object.keys(store.plays).filter((k) => store.plays[k] > 0 && lib.byId.has(k)).length, "song")}</b><span>played</span></div>
    </div>
    <div class="st-week">${days.map((d) => `<div class="wk"><i style="height:${Math.max(3, (d.sec / max) * 100)}%" title="${esc(hoursText(d.sec))}"></i><span>${esc(d.name)}</span></div>`).join("")}</div>
    <div class="st-cols"><div><h3>Top songs</h3><ol class="top" data-songs></ol></div><div><h3>Top artists</h3><ol class="top" data-artists></ol></div></div>
    <div class="st-year"></div>`;
  const fill = (sel, items, label, onclick, max = 10) => {
    const ol = wrap.querySelector(sel);
    const m = items.length ? items[0].sec : 1;
    items.slice(0, max).forEach((it, i) => {
      const li = el("li", "", `<button><span class="n">${i + 1}</span><span class="nm"></span><span class="bar"><i style="width:${Math.max(4, (it.sec / m) * 100)}%"></i></span><span class="tm">${esc(hoursText(it.sec))}</span></button>`);
      li.querySelector(".nm").textContent = label(it);
      li.querySelector("button").onclick = () => onclick(it);
      ol.appendChild(li);
    });
  };
  fill("[data-songs]", topSongs, (x) => x.s.title + " · " + x.s._pa, (x) => playList([x.s], 0, { shuffle: false }));
  fill("[data-artists]", topArtists.map(([n, sec]) => ({ n, sec })), (x) => x.n, (x) => { const a = lib.artistById.get("ar" + hash(x.n).toString(36)); if (a) openArtist(a.id); });
  // Your year in music
  const years = Object.keys(L.yr || {}).sort().reverse();
  if (years.length) {
    if (!years.includes(statsYear)) statsYear = years[0];
    const ybox = wrap.querySelector(".st-year");
    const ySongs = Object.entries(L.yr[statsYear].songs).map(([id, sec]) => ({ s: lib.byId.get(id), sec })).filter((x) => x.s).sort((a, b) => b.sec - a.sec);
    const yArt = new Map();
    for (const { s, sec } of ySongs) for (const n of allArtists(s.artist)) yArt.set(n, (yArt.get(n) || 0) + sec);
    const yArtists = [...yArt.entries()].sort((a, b) => b[1] - a[1]).map(([n, sec]) => ({ n, sec }));
    const yTotal = ySongs.reduce((t, x) => t + x.sec, 0);
    ybox.innerHTML = `<h2 class="st-yh">Your ${esc(statsYear)} in music</h2>
      ${years.length > 1 ? `<div class="st-years">${years.map((y) => `<button class="chip${y === statsYear ? " on" : ""}" data-y="${esc(y)}">${esc(y)}</button>`).join("")}</div>` : ""}
      <div class="st-tiles">
        <div class="st-tile"><b>${esc(hoursText(yTotal))}</b><span>listened</span></div>
        <div class="st-tile"><b>${ySongs.length ? esc(ySongs[0].s.title) : "—"}</b><span>top song</span></div>
        <div class="st-tile"><b>${yArtists.length ? esc(yArtists[0].n) : "—"}</b><span>top artist</span></div>
      </div>
      <div class="st-cols"><div><h3>Top songs of ${esc(statsYear)}</h3><ol class="top" data-ysongs></ol></div><div><h3>Top artists of ${esc(statsYear)}</h3><ol class="top" data-yartists></ol></div></div>`;
    ybox.querySelectorAll("[data-y]").forEach((b) => (b.onclick = () => { statsYear = b.dataset.y; go({ t: "stats" }, false); }));
    fill("[data-ysongs]", ySongs, (x) => x.s.title + " · " + x.s._pa, (x) => playList([x.s], 0, { shuffle: false }), 5);
    fill("[data-yartists]", yArtists, (x) => x.n, (x) => { const a = lib.artistById.get("ar" + hash(x.n).toString(36)); if (a) openArtist(a.id); }, 5);
  }
  sc.appendChild(wrap);
  sc.appendChild(el("div")).style.height = "28px";
}

/* ---------- Duplicate finder ---------- */
const normTitle = (t) => t.toLowerCase().replace(/\s*[\(\[][^\)\]]*(remaster|version|mono|stereo|bonus)[^\)\]]*[\)\]]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function findDuplicates() {
  const groups = new Map();
  for (const s of lib.songs) {
    const k = normTitle(s.title) + "|" + normTitle(s._pa);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.duration - b.duration);
    // Same song = lengths within 4 seconds. A live version that is much longer is not a duplicate.
    let run = [g[0]];
    const flush = () => { if (run.length > 1) out.push(run.slice().sort((a, b) => (b.size - a.size) || (a.mtime - b.mtime))); };
    for (let i = 1; i < g.length; i++) {
      if (g[i].duration - run[run.length - 1].duration <= 4) run.push(g[i]); else { flush(); run = [g[i]]; }
    }
    flush();
  }
  return out.sort((a, b) => collator.compare(a[0].title, b[0].title));
}
function hideSongs(ids) {
  const set = new Set([...(store.hidden || []), ...ids]);
  store.hidden = [...set];
  saveStore();
  rebuildIndex();
}
/** Removes the extra copies of each song and keeps one. Playlists, likes and play counts move to the copy that stays. Your files are not touched. */
function removeExtras(groups) {
  const keepOf = new Map();
  for (const g of groups) for (let i = 1; i < g.length; i++) keepOf.set(g[i].id, g[0].id);
  const swap = (id) => keepOf.get(id) || id;
  const keepers = new Set(keepOf.values());
  store.playlists.forEach((p) => {
    const seen = new Set(), out = [];
    for (const id of p.ids) {
      const to = swap(id);
      if ((keepOf.has(id) || keepers.has(id)) && seen.has(to)) continue; // the kept copy is already in this playlist
      out.push(to); seen.add(to);
    }
    p.ids = out;
  });
  store.likes = [...new Set(store.likes.map(swap))];
  store.recent = [...new Set((store.recent || []).map(swap))];
  const L = store.listen || (store.listen = { total: 0, days: {}, songs: {} });
  for (const [from, to] of keepOf) {
    if (store.plays[from]) { store.plays[to] = (store.plays[to] || 0) + store.plays[from]; delete store.plays[from]; }
    if (store.lastPlayed && store.lastPlayed[from]) { store.lastPlayed[to] = Math.max(store.lastPlayed[to] || 0, store.lastPlayed[from]); delete store.lastPlayed[from]; }
    if (L.songs && L.songs[from]) { L.songs[to] = (L.songs[to] || 0) + L.songs[from]; delete L.songs[from]; }
  }
  hideSongs([...keepOf.keys()]);
}
function confirmRemoveExtras(groups) {
  const n = groups.reduce((t, g) => t + g.length - 1, 0);
  confirmModal(`Remove ${plural(n, "extra copy", "extra copies")}?`, `Pulse keeps one copy of every song (the biggest file) and removes the rest from Pulse and from your playlists. Your playlists keep the song. Your files on the PC are not touched or deleted. You can bring them back later with “Show all again” in the folder button.`, "Remove", () => { removeExtras(groups); toast(`Removed ${plural(n, "extra copy", "extra copies")}. One of each song stays.`); });
}
function unhideAll() { store.hidden = []; saveStore(); rebuildIndex(); toast("All songs are back"); }
function rebuildIndex() {
  const playing = P.list && P.list[P.i];
  buildIndex(lib.all);
  updateCounts();
  if (typeof renderQueue === "function") renderQueue();
  void playing;
  render(true);
}
const mb = (n) => (n / 1048576).toFixed(1) + " MB";

function viewDupes(sc) {
  const groups = findDuplicates();
  const extra = groups.reduce((t, g) => t + g.length - 1, 0);
  const head = pageHead("Duplicate songs", groups.length ? `${plural(extra, "extra copy", "extra copies")} in ${plural(groups.length, "song")}. Pulse keeps the biggest file of each and removes the others from Pulse. Your files stay on your PC.` : "");
  if (groups.length) {
    const all = el("button", "btn primary", `Remove ${extra} extra ${extra === 1 ? "copy" : "copies"}`);
    all.onclick = () => confirmRemoveExtras(groups);
    const wrapA = el("div", "head-actions"); wrapA.appendChild(all); head.appendChild(wrapA);
  }
  sc.appendChild(head);
  if (!groups.length) return sc.appendChild(emptyState("note", "No duplicates", "Every song in your library appears only once.", null, null, true));
  const box = el("div", "dupes");
  for (const g of groups) {
    const card = el("div", "dupe");
    card.innerHTML = `<div class="d-title"></div>`;
    card.querySelector(".d-title").textContent = g[0].title + " · " + g[0]._pa;
    g.forEach((s, i) => {
      const r = el("div", "d-row" + (i === 0 ? " keep" : ""), `<span class="d-tag">${i === 0 ? "Keeping" : "Extra"}</span><span class="d-info"></span><span class="d-size">${esc(mb(s.size))} · ${esc(fmtTime(s.duration))}</span>`);
      r.querySelector(".d-info").textContent = `${s.album} — ${s.path}`;
      r.querySelector(".d-info").title = s.path;
      if (i > 0) {
        const b = el("button", "btn", "Remove");
        b.onclick = () => removeExtras([[g[0], s]]);
        r.appendChild(b);
      }
      card.appendChild(r);
    });
    box.appendChild(card);
  }
  sc.appendChild(box);
  sc.appendChild(el("div")).style.height = "28px";
}

function dupeNotice(sc) {
  if (!lib.songs.length || lib.isDemo) return;
  const groups = findDuplicates();
  const n = groups.reduce((t, g) => t + g.length - 1, 0);
  if (!n) return;
  const box = el("div", "dupe-note", `${icon("file")}<span>${plural(n, "song")} ${n === 1 ? "is" : "are"} extra copies of songs you already have.</span><button class="btn" data-r>Review</button><button class="btn primary" data-d>Remove extras</button>`);
  box.querySelector("[data-r]").onclick = () => go({ t: "dupes" });
  box.querySelector("[data-d]").onclick = () => confirmRemoveExtras(groups);
  sc.appendChild(box);
}
