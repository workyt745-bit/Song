/* Home dashboard: the song that is playing, big, with its lyrics and what comes next.
   Uses only the cover and lyrics that Pulse already has. Nothing extra is downloaded. */
"use strict";

let dashRef = null;
function dashUpdate() {
  if (dashRef && dashRef.root.isConnected) dashRef.fill();
  else dashRef = null;
}

function homeDash(sc) {
  if (!curSong()) return false;
  const root = el("section", "dash");
  root.innerHTML = `
    <div class="dash-bg" aria-hidden="true"></div>
    <div class="dash-top">
      <div class="dash-cover cover"></div>
      <div class="dash-info">
        <span class="dash-chip">${icon("wave")}Now Playing</span>
        <h1 class="dash-title"></h1>
        <button class="dash-line dash-artist">${icon("artist")}<span></span></button>
        <button class="dash-line dash-album">${icon("album")}<span></span></button>
        <div class="dash-acts">
          <button class="icon-btn like js-like" aria-label="Like"></button>
          <button class="icon-btn dash-more" aria-label="More">${icon("more")}</button>
        </div>
        <div class="dash-bars" aria-hidden="true"><div class="b0"></div><div class="b1"></div></div>
        <div class="scrub-row">
          <span class="time t-cur">0:00</span>
          <div class="wave" data-wave role="slider" aria-label="Seek" tabindex="0"></div>
          <span class="time t-dur">0:00</span>
        </div>
        <div class="controls big dash-ctl">
          <button class="icon-btn toggle js-shuffle" aria-label="Shuffle">${icon("shuffle")}</button>
          <button class="icon-btn js-prev" aria-label="Previous">${icon("prev")}</button>
          <button class="play-btn js-play" aria-label="Play"></button>
          <button class="icon-btn js-next" aria-label="Next">${icon("next")}</button>
          <button class="icon-btn toggle js-repeat" aria-label="Repeat">${icon("repeat")}</button>
        </div>
      </div>
      <aside class="dash-ly">
        <div class="dly-head"><span>${icon("note")}Lyrics</span><button class="icon-btn small" aria-label="Open lyrics" title="Open lyrics">${icon("expand")}</button></div>
        <div class="dly-body"></div>
      </aside>
    </div>
    <div class="dash-next">
      <div class="dn-head"><b>Up Next</b><button class="dn-all">See All<svg class="ico" style="transform:rotate(180deg)"><use href="#i-chev"/></svg></button></div>
      <div class="dn-row"></div>
    </div>`;
  sc.appendChild(root);
  const q = (x) => root.querySelector(x);

  // Buttons in this block are made after start-up, so they are connected here.
  root.querySelectorAll(".js-play").forEach((b) => (b.onclick = togglePlay));
  root.querySelectorAll(".js-next").forEach((b) => (b.onclick = () => next(false)));
  root.querySelectorAll(".js-prev").forEach((b) => (b.onclick = prev));
  root.querySelectorAll(".js-shuffle").forEach((b) => (b.onclick = () => setShuffle(!store.shuffle)));
  root.querySelectorAll(".js-repeat").forEach((b) => (b.onclick = cycleRepeat));
  root.querySelectorAll(".js-like").forEach((b) => (b.onclick = () => { const s = curSong(); if (s) toggleLike(s.id); }));

  const w = createWave(q(".wave"));
  const barsFake = { wrap: q(".dash-bars") };
  waves.push(barsFake);
  let lyTimer = 0;
  cur.cleanups.push(() => {
    clearInterval(lyTimer);
    const a = waves.indexOf(w); if (a >= 0) waves.splice(a, 1);
    const b = waves.indexOf(barsFake); if (b >= 0) waves.splice(b, 1);
    dashRef = null;
  });

  q(".dly-head button").onclick = () => go({ t: "lyrics" });
  q(".dn-all").onclick = () => toggleQueue(true);
  q(".dash-more").onclick = (e) => {
    const s = curSong(); if (!s) return;
    const r = e.currentTarget.getBoundingClientRect();
    songMenu(r.left, r.bottom + 4, s, P.list.map((id) => lib.byId.get(id)).filter(Boolean));
  };
  q(".dash-artist").onclick = () => { const s = curSong(); if (s) openArtist((lib.artists.find((a) => a.name === s._pa) || {}).id); };
  q(".dash-album").onclick = () => { const s = curSong(); if (s && s._album) openAlbum(s._album.id); };
  q(".dash-cover").onclick = () => openNowPlaying();

  let shownId = null;
  function fill() {
    const s = curSong();
    if (!s) return;
    const changed = shownId !== s.id;
    shownId = s.id;
    if (changed) {
      paintCover(q(".dash-cover"), s);
      const url = coverUrl(s.cover);
      q(".dash-bg").style.backgroundImage = url ? `url("${url}")` : "";
      q(".dash-title").textContent = s.title;
      q(".dash-artist span").textContent = artistLabel(s.artist);
      q(".dash-album span").textContent = [s.album, s.year || ""].filter(Boolean).join(" · ");
      q(".dash-album").hidden = !s.album;
      // The bars are a picture made from the song, so every song looks a little different.
      const seed = hash(s.id), N = 84;
      let html = "";
      for (let i = 0; i < N; i++) {
        const v = 0.5 + 0.5 * Math.sin(i * 0.37 + (seed % 97)) * Math.sin(i * 0.11 + (seed % 31));
        const env = 0.45 + 0.55 * Math.sin((Math.PI * (i + 0.5)) / N);
        html += `<i style="height:${Math.round(10 + 90 * Math.abs(v) * env)}%"></i>`;
      }
      q(".b0").innerHTML = html; q(".b1").innerHTML = html;
      dashLyrics(s);
    }
    q(".t-dur").textContent = fmtTime(audio.duration || s.duration || 0);
    q(".t-cur").textContent = fmtTime(audio.currentTime || 0);
    const d = audio.duration || s.duration || 0;
    const ratio = d ? Math.min(1, (audio.currentTime || 0) / d) : 0;
    root.querySelectorAll(".wave, .dash-bars").forEach((n) => n.style.setProperty("--p", ratio.toFixed(4)));
    renderLikeButton(); renderPlayState(); renderToggles();
    // Up next
    const row = q(".dn-row");
    row.innerHTML = "";
    const up = P.list.slice(P.i + 1, P.i + 4).map((id) => lib.byId.get(id)).filter(Boolean);
    q(".dash-next").hidden = !up.length;
    up.forEach((x, k) => {
      const b = el("button", "dn-item", `<div class="dn-cv"></div><div class="dn-tx"><div class="dn-t"></div><div class="dn-a"></div></div><span class="dn-d"></span>`);
      const c = coverEl(""); b.firstChild.replaceWith(c);
      setCover(c, x.cover, x.album);
      b.querySelector(".dn-t").textContent = x.title;
      b.querySelector(".dn-a").textContent = artistLabel(x.artist);
      b.querySelector(".dn-d").textContent = fmtTime(x.duration || 0);
      b.onclick = () => jumpTo(P.i + 1 + k);
      row.appendChild(b);
    });
  }

  function dashLyrics(s) {
    clearInterval(lyTimer);
    const body = q(".dly-body");
    const note = (t) => { body.innerHTML = ""; body.appendChild(el("p", "dly-note", esc(t))); };
    if (s._pa === "Unknown Artist") return note("No artist name in this song, so lyrics can’t be found.");
    note("Finding lyrics…");
    getLyrics(s).then((r) => {
      if (curSong() !== s || !root.isConnected) return;
      if (r.error === "browser") return note("Lyrics work in the Pulse desktop app.");
      if (r.error) return note("Couldn’t get lyrics for this song.");
      const hasSync = r.synced && r.synced.some((l) => l.text);
      if (!hasSync && !(r.plain || "").trim()) return note("No lyrics found for this song.");
      body.innerHTML = `<div class="dly-name"></div><div class="dly-lines"></div>`;
      body.firstChild.textContent = s.title;
      const box = body.lastChild;
      if (!hasSync) {
        const lines = r.plain.trim().split(/\n+/).slice(0, 8);
        box.innerHTML = lines.map((l, i) => `<p class="${i < 2 ? "on" : ""}">${esc(l)}</p>`).join("");
        return;
      }
      const lines = r.synced.filter((l) => l.text);
      let at = -2;
      const find = (t) => { let lo = 0, hi = lines.length - 1, a = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= t) { a = m; lo = m + 1; } else hi = m - 1; } return a; };
      const paint = () => {
        const i = find(audio.currentTime + 0.15);
        if (i === at) return;
        at = i;
        box.innerHTML = "";
        for (let k = Math.max(i, 0); k < Math.max(i, 0) + 5 && k < lines.length; k++) {
          const p = el("p", k === i ? "on" : "");
          p.textContent = lines[k].text;
          p.onclick = () => seekTo(lines[k].t);
          box.appendChild(p);
        }
      };
      paint();
      lyTimer = setInterval(() => { if (!document.hidden) paint(); }, 250);
    });
  }

  dashRef = { root, fill };
  fill();
  return true;
}
