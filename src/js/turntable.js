/* Turntable look: warm dark wood, a record player on Now playing, and a crate of the next covers.
   Everything here is plain HTML and CSS. The record turns with a CSS animation only while music plays. */
"use strict";

function applyLook() {
  document.documentElement.classList.toggle("tt", store.look !== "classic");
}

function viewTurntable(sc, s) {
  const root = el("div", "tt-np");
  root.innerHTML = `
    <div class="tt-left">
      <div class="tt-plinth">
        <div class="tt-platter"><div class="tt-rec"><div class="tt-grooves"></div><div class="tt-label"></div></div><div class="tt-sheen"></div></div>
        <svg class="tt-armsvg" viewBox="0 0 700 700" aria-hidden="true"><defs><linearGradient id="ttag" x1="0" x2="1"><stop offset="0" stop-color="#9a958a"/><stop offset=".5" stop-color="#e8e3d6"/><stop offset="1" stop-color="#6a665d"/></linearGradient></defs>
          <circle cx="632" cy="86" r="38" fill="#1a1814" stroke="#3a362f" stroke-width="3"/>
          <g class="tt-arm"><path d="M632 86 L600 150 L418 440" stroke="#000" stroke-opacity=".45" stroke-width="12" fill="none" stroke-linecap="round" transform="translate(6 12)"/>
            <path d="M632 86 L600 150 L418 440" stroke="url(#ttag)" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
            <rect x="396" y="428" width="44" height="26" rx="4" fill="#1a1814" stroke="#d9a05a" stroke-width="2" transform="rotate(32 418 440)"/><circle cx="402" cy="456" r="3" fill="#d9a05a"/></g>
          <circle cx="632" cy="86" r="16" fill="url(#ttag)"/></svg>
        <div class="tt-strip">
          <div class="tt-knob"></div>
          <button class="tt-btn" aria-label="Play or pause"></button>
          <span class="tt-time t-cur">0:00</span>
          <div class="tt-slot"><i></i></div>
          <span class="tt-time t-dur">0:00</span>
          <div class="tt-knob tt-vknob"></div><span class="tt-time tt-vol">80</span>
        </div>
      </div>
    </div>
    <div class="tt-right">
      <div class="tt-sleeve">
        <h1 class="tt-title"></h1>
        <div class="tt-sub"></div>
        <div class="tt-list"></div>
      </div>
      <div class="tt-cratewrap"><div class="tt-crate"></div><div class="tt-shelf"></div></div>
    </div>`;
  sc.appendChild(root);
  const q = (x) => root.querySelector(x);

  // The label in the middle of the record is the song's picture.
  const cv = coverEl("");
  q(".tt-label").appendChild(cv);
  setCover(cv, s.cover, s.album || s.title);

  q(".tt-title").textContent = s.title;
  q(".tt-sub").textContent = [artistLabel(s.artist), s.album && s.album !== "Unknown Album" ? s.album : ""].filter(Boolean).join("  ·  ");

  // Track list: the songs of this album, or what comes next in the queue.
  const list = q(".tt-list");
  let album = [];
  if (s.album && s.album !== "Unknown Album") album = lib.sorted.filter((x) => x.album === s.album && x.artist === s.artist).sort((a, b) => (a.disc - b.disc) || (a.track - b.track));
  const rows = [];
  if (album.length >= 2) album.slice(0, 9).forEach((x, i) => rows.push({ s: x, n: x.track || i + 1, play: () => playList(album, album.indexOf(x)) }));
  else for (let k = 0; k < 9 && P.i + k < P.list.length; k++) { const x = lib.byId.get(P.list[P.i + k]); if (x) { const idx = P.i + k; rows.push({ s: x, n: k + 1, play: () => jumpTo(idx) }); } }
  rows.forEach((r) => {
    const d = el("button", "tt-tr" + (r.s.id === s.id ? " on" : ""));
    d.innerHTML = `<span class="n"></span><span class="t"></span><span class="d"></span>`;
    d.children[0].textContent = r.n; d.children[1].textContent = r.s.title; d.children[2].textContent = fmtTime(r.s.duration);
    d.onclick = r.play;
    list.appendChild(d);
  });
  if (album.length > 9) { const m = el("div", "tt-more"); m.textContent = "+ " + (album.length - 9) + " more on this album"; list.appendChild(m); }

  // The crate: covers of the songs that come next. The nearest one is lifted out.
  const crate = q(".tt-crate");
  const nextIdx = [];
  for (let k = 1; k <= 7 && P.i + k < P.list.length; k++) nextIdx.push(P.i + k);
  nextIdx.forEach((idx, k) => {
    const x = lib.byId.get(P.list[idx]); if (!x) return;
    const d = el("button", "tt-rc" + (k === 0 ? " first" : ""));
    d.style.setProperty("--k", k);
    d.title = x.title + " — " + artistLabel(x.artist);
    const c = coverEl(""); d.appendChild(c); setCover(c, x.cover, x.album || x.title);
    d.onclick = () => jumpTo(idx);
    crate.appendChild(d);
  });
  if (!nextIdx.length) { const e = el("div", "tt-empty"); e.textContent = "Nothing is queued after this song"; crate.appendChild(e); }

  // Controls and progress on the player.
  const btn = q(".tt-btn");
  const paint = () => { btn.innerHTML = '<svg class="ico"><use href="#i-' + (audio.paused ? "play" : "pause") + '"/></svg>'; root.classList.toggle("spin", !audio.paused); };
  btn.onclick = () => togglePlay();
  const fill = q(".tt-slot i");
  const tick = () => {
    const d = audio.duration || s.duration || 0, p = d ? Math.min(1, audio.currentTime / d) : 0;
    fill.style.width = p * 100 + "%";
    root.style.setProperty("--prog", p.toFixed(3));
    q(".t-cur").textContent = fmtTime(audio.currentTime || 0);
    q(".t-dur").textContent = fmtTime(d);
  };
  const vol = () => { const v = Math.round((audio.volume != null ? audio.volume : 0.8) * 100); q(".tt-vol").textContent = v; q(".tt-vknob").style.transform = "rotate(" + (v * 2.7 - 135) + "deg)"; };
  const bar = q(".tt-slot");
  bar.onclick = (e) => { const r = bar.getBoundingClientRect(); const d = audio.duration || s.duration; if (d) audio.currentTime = d * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  audio.addEventListener("play", paint); audio.addEventListener("pause", paint);
  audio.addEventListener("timeupdate", tick); audio.addEventListener("volumechange", vol);
  paint(); tick(); vol();

  // The record glows a little on the beat. No canvas, no drawing every frame.
  playingView = { feed: (data, bin, beat) => { root.style.setProperty("--beat", beat.toFixed(3)); } };
  cur.cleanups.push(() => {
    audio.removeEventListener("play", paint); audio.removeEventListener("pause", paint);
    audio.removeEventListener("timeupdate", tick); audio.removeEventListener("volumechange", vol);
    playingView = null;
  });
}
