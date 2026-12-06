/* Tap a word in the lyrics: its meaning, examples and translation, plus a saved word list with flashcards. */
"use strict";

const WORD_LANGS = [
  ["tr", "Türkçe", "Turkish"], ["ar", "العربية", "Arabic"], ["es", "Español", "Spanish"], ["fr", "Français", "French"],
  ["de", "Deutsch", "German"], ["ru", "Русский", "Russian"], ["pt", "Português", "Portuguese"], ["fa", "فارسی", "Persian"],
  ["hi", "हिन्दी", "Hindi"], ["id", "Bahasa Indonesia", "Indonesian"], ["it", "Italiano", "Italian"], ["ur", "اردو", "Urdu"],
  ["uk", "Українська", "Ukrainian"], ["pl", "Polski", "Polish"], ["nl", "Nederlands", "Dutch"], ["vi", "Tiếng Việt", "Vietnamese"],
  ["zh-CN", "中文", "Chinese"], ["ja", "日本語", "Japanese"], ["ko", "한국어", "Korean"], ["az", "Azərbaycanca", "Azerbaijani"],
  ["en", "English", "English only"],
];
// Meanings are shown in simple English only (no translation).
const wordLang = () => "en";
const WORD_RE = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;

/** Puts every word of `text` in its own tappable span. */
function fillWords(host, text) {
  host.textContent = "";
  let last = 0;
  for (const m of text.matchAll(WORD_RE)) {
    if (m.index > last) host.appendChild(document.createTextNode(text.slice(last, m.index)));
    const w = document.createElement("span");
    w.className = "w";
    w.textContent = m[0];
    host.appendChild(w);
    last = m.index + m[0].length;
  }
  if (last < text.length) host.appendChild(document.createTextNode(text.slice(last)));
}

/* ---------- Speaking a word (the voice that comes with Windows; no internet) ---------- */
function speakWord(word) {
  try {
    const ss = window.speechSynthesis;
    if (!ss) return;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = 0.85;
    const v = ss.getVoices().find((x) => /^en[-_]US/i.test(x.lang)) || ss.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    ss.speak(u);
  } catch (_) {}
}
const canSpeak = () => { try { return !!window.speechSynthesis; } catch (_) { return false; } };

/* ---------- Asking for a word ---------- */
const wordMem = new Map();
function lookupWord(word) {
  const lang = wordLang(), key = lang + "|" + word.toLowerCase();
  if (wordMem.has(key)) return Promise.resolve(wordMem.get(key));
  return invoke("word_lookup", { word, lang })
    .then((r) => { r = r || { word, meanings: [], translation: "", alternatives: [], offline: false }; if (!r.offline) wordMem.set(key, r); return r; })
    .catch(() => ({ word, meanings: [], translation: "", alternatives: [], offline: true }));
}
const transMem = new Map();
function translateText(text) {
  const lang = wordLang(), key = lang + "|" + text;
  if (transMem.has(key)) return Promise.resolve(transMem.get(key));
  return invoke("translate_text", { text, lang }).then((t) => { t = t || ""; if (t) transMem.set(key, t); return t; }).catch(() => "");
}

/* ---------- The meaning card ---------- */
let wordPop = null, wordSpan = null, wordToken = 0;
function closeWordPop() {
  wordToken++;
  if (wordPop) { wordPop.remove(); wordPop = null; }
  if (wordSpan) { wordSpan.classList.remove("on"); wordSpan = null; }
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && wordPop) { closeWordPop(); e.stopPropagation(); } }, true);
addEventListener("pointerdown", (e) => { if (wordPop && !wordPop.contains(e.target) && !(e.target.closest && e.target.closest(".w"))) closeWordPop(); }, true);

function placePop() {
  if (!wordPop || !wordSpan || !wordSpan.isConnected) return;
  const r = wordSpan.getBoundingClientRect(), pw = wordPop.offsetWidth, ph = wordPop.offsetHeight, vw = innerWidth, vh = innerHeight;
  let x = Math.min(Math.max(12, r.left + r.width / 2 - pw / 2), vw - pw - 12);
  let y = r.bottom + 12;
  if (y + ph > vh - 12) y = r.top - ph - 12;
  if (y < 12) y = Math.max(12, Math.min(vh - ph - 12, (vh - ph) / 2));
  wordPop.style.left = x + "px";
  wordPop.style.top = y + "px";
}

function posName(p) {
  return ({ noun: "noun · a thing or person", verb: "verb · an action", adjective: "adjective · describes a thing", adverb: "adverb · describes an action", pronoun: "pronoun", preposition: "preposition", conjunction: "conjunction", interjection: "interjection · a short cry" })[p] || p;
}

function openWord(span, line) {
  const word = span.textContent.replace(/’/g, "'");
  closeWordPop();
  const token = wordToken;
  wordSpan = span;
  span.classList.add("on");
  const pop = el("div", "wp");
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Meaning of " + word);
  document.body.appendChild(pop);
  wordPop = pop;

  const song = curSong();
  const draw = (info) => {
    if (token !== wordToken) return;
    const lang = wordLang(), lname = (WORD_LANGS.find((l) => l[0] === lang) || [])[2] || "";
    const key = (info && (info.base || info.word)) || word.toLowerCase();
    const saved = !!(store.vocab && store.vocab[key]);
    const loading = !info;
    pop.innerHTML = `
      <div class="wp-top">
        <div class="wp-word"></div>
        ${canSpeak() ? `<button class="icon-btn small wp-say" title="Hear it" aria-label="Hear the word">${icon("vol")}</button>` : ""}
        <span class="wp-sp"></span>
        <button class="icon-btn small wp-x" aria-label="Close">${icon("close")}</button>
      </div>
      <div class="wp-body"></div>`;
    pop.querySelector(".wp-word").textContent = word;
    const body = pop.querySelector(".wp-body");
    pop.querySelector(".wp-x").onclick = closeWordPop;
    const say = pop.querySelector(".wp-say");
    if (say) say.onclick = () => speakWord(word);

    if (loading) {
      body.innerHTML = `<div class="wp-load"><i></i><i></i><i></i></div>`;
      placePop();
      return;
    }
    // sound + base form
    const sub = [];
    if (info.phonetic) sub.push(info.phonetic);
    if (info.base && info.base !== info.word) sub.push(`from “${info.base}”`);
    const total = info.meanings.reduce((t, m) => t + m.defs.length, 0);
    if (total > 1) sub.push(`${total} meanings`);
    if (sub.length) body.appendChild(el("div", "wp-ph", esc(sub.join("   ·   "))));

    if (info.offline) {
      body.appendChild(el("div", "wp-note", "Can’t reach the internet right now."));
      const b = el("button", "btn", "Try again");
      b.onclick = () => { draw(null); lookupWord(word).then(draw); };
      body.appendChild(b);
      placePop();
      return;
    }
    if (info.translation) {
      const t = el("div", "wp-tr");
      t.appendChild(el("div", "wp-trw", esc(info.translation)));
      if (info.alternatives && info.alternatives.length) t.appendChild(el("div", "wp-alt", esc("also: " + info.alternatives.join(", "))));
      body.appendChild(t);
    }
    // the lyric line it was in
    if (line) {
      const l = el("div", "wp-line");
      const q = el("div", "wp-lq");
      const re = new RegExp("(^|[^\\p{L}])(" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?=$|[^\\p{L}])", "iu");
      const m = line.match(re);
      if (m) {
        const at = m.index + m[1].length;
        q.appendChild(document.createTextNode("“" + line.slice(0, at)));
        q.appendChild(el("mark", "", esc(line.slice(at, at + m[2].length))));
        q.appendChild(document.createTextNode(line.slice(at + m[2].length) + "”"));
      } else q.textContent = "“" + line + "”";
      l.appendChild(el("div", "wp-h", "In this song"));
      l.appendChild(q);
      if (lang !== "en") {
        const tl = el("button", "wp-tbtn", "Translate this line");
        const out = el("div", "wp-lt");
        out.hidden = true;
        tl.onclick = () => { tl.disabled = true; tl.textContent = "…"; translateText(line).then((t) => { tl.remove(); if (t && token === wordToken) { out.textContent = t; out.hidden = false; placePop(); } else if (token === wordToken) { tl.textContent = "Couldn’t translate"; } }); };
        l.appendChild(tl); l.appendChild(out);
      }
      body.appendChild(l);
    }
    if (!info.meanings.length) {
      body.appendChild(el("div", "wp-note", info.translation
        ? "No dictionary entry for this word. It may be slang, a name or a different spelling. The translation above is the best guess."
        : "No meaning found for this word. It may be slang, a name or a different spelling."));
    }
    for (const m of info.meanings) {
      const g = el("div", "wp-g");
      g.appendChild(el("div", "wp-pos", esc(posName(m.pos))));
      const ol = el("ol", "wp-defs");
      m.defs.forEach((d) => {
        const li = el("li");
        li.appendChild(el("div", "wp-def", esc(d.def)));
        if (d.example) li.appendChild(el("div", "wp-ex", esc("“" + d.example + "”")));
        if (lang !== "en") {
          const tb = el("button", "wp-tbtn", `Say it in ${esc(lname)}`);
          const out = el("div", "wp-lt");
          out.hidden = true;
          tb.onclick = () => {
            tb.disabled = true; tb.textContent = "…";
            translateText(d.def + (d.example ? "\n\n" + d.example : "")).then((t) => {
              if (token !== wordToken) return;
              tb.remove();
              if (t) { out.textContent = t; out.hidden = false; } else { li.appendChild(el("div", "wp-ex", "Couldn’t translate this one.")); }
              placePop();
            });
          };
          li.appendChild(tb); li.appendChild(out);
        }
        ol.appendChild(li);
      });
      g.appendChild(ol);
      if (m.more && m.more.length) {
        const mo = el("div", "wp-more");
        mo.appendChild(el("div", "wp-h", "More examples"));
        m.more.forEach((e) => mo.appendChild(el("div", "wp-ex", esc("“" + e + "”"))));
        g.appendChild(mo);
      }
      if (m.synonyms && m.synonyms.length) g.appendChild(el("div", "wp-syn", esc("Similar: " + m.synonyms.join(", "))));
      body.appendChild(g);
    }
    // save
    const foot = el("div", "wp-foot");
    const sv = el("button", "btn" + (saved ? "" : " primary"), saved ? "Saved in My words" : "Save this word");
    sv.onclick = () => {
      store.vocab = store.vocab || {};
      if (store.vocab[key]) { delete store.vocab[key]; }
      else {
        const m0 = info.meanings[0], d0 = m0 && m0.defs[0];
        store.vocab[key] = { w: word, base: info.base || "", ph: info.phonetic || "", tr: info.translation || "", lang, pos: m0 ? m0.pos : "", def: d0 ? d0.def : "", ex: d0 ? d0.example : "", line: line || "", song: song ? song.title : "", artist: song ? song._pa : "", t: Date.now(), ok: 0 };
      }
      saveStore();
      draw(info);
      renderWordCount();
    };
    foot.appendChild(sv);
    body.appendChild(foot);
    placePop();
  };
  draw(null);
  lookupWord(word).then(draw);
}

/* ---------- My words ---------- */
const vocabList = () => Object.entries(store.vocab || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.t - a.t);
function renderWordCount() {
  const n = Object.keys(store.vocab || {}).length;
  document.querySelectorAll(".ly-words .n").forEach((x) => (x.textContent = n ? String(n) : ""));
}

function openMyWords() {
  closeWordPop();
  const d = el("div", "dialog words");
  const list = () => {
    const items = vocabList();
    d.innerHTML = `<h3>My words</h3>`;
    if (!items.length) {
      d.appendChild(el("p", "note", "Tap a word in the lyrics and choose “Save this word”. Your saved words are kept here, so you can practice them."));
      const c = el("div", "dlg-actions"); const b = el("button", "btn", "Close"); b.onclick = closeModal; c.appendChild(b); d.appendChild(c);
      return;
    }
    d.appendChild(el("p", "note", `${plural(items.length, "word")} saved. Practice them like flashcards.`));
    const ul = el("div", "wl-list");
    items.forEach((it) => {
      const row = el("div", "wl-row");
      row.innerHTML = `<div class="wl-main"><div class="wl-w"></div><div class="wl-tr"></div><div class="wl-ln"></div></div><button class="icon-btn small wl-say" aria-label="Hear it">${icon("vol")}</button><button class="icon-btn small wl-del" aria-label="Remove">${icon("close")}</button>`;
      row.querySelector(".wl-w").textContent = it.w;
      row.querySelector(".wl-tr").textContent = it.tr || it.def || "";
      row.querySelector(".wl-ln").textContent = it.line ? `“${it.line}”` + (it.song ? ` · ${it.song}` : "") : "";
      row.querySelector(".wl-say").onclick = () => speakWord(it.w);
      row.querySelector(".wl-del").onclick = () => { delete store.vocab[it.k]; saveStore(); renderWordCount(); list(); };
      ul.appendChild(row);
    });
    d.appendChild(ul);
    const acts = el("div", "dlg-actions");
    const close = el("button", "btn", "Close"); close.onclick = closeModal;
    const pr = el("button", "btn primary", "Practice"); pr.onclick = () => practice(items);
    acts.appendChild(close); acts.appendChild(pr);
    d.appendChild(acts);
  };
  const practice = (all) => {
    const queue = shuffleCopy(all);
    const total = queue.length;
    let known = 0;
    const show = (reveal) => {
      d.innerHTML = `<h3>Practice</h3>`;
      if (!queue.length) {
        d.appendChild(el("div", "fc-done", `<b>All done</b><span>You went through ${esc(plural(total, "word"))}.</span>`));
        const acts = el("div", "dlg-actions"); const b = el("button", "btn primary", "Back to my words"); b.onclick = list; acts.appendChild(b); d.appendChild(acts);
        return;
      }
      const it = queue[0];
      d.appendChild(el("p", "note", `${known} of ${total} known · ${queue.length} left`));
      const card = el("div", "fc");
      const w = el("div", "fc-w"); w.textContent = it.w; card.appendChild(w);
      if (it.ph) card.appendChild(el("div", "fc-ph", esc(it.ph)));
      if (reveal) {
        if (it.tr) card.appendChild(el("div", "fc-tr", esc(it.tr)));
        if (it.def) card.appendChild(el("div", "fc-def", esc(it.def)));
        if (it.ex) card.appendChild(el("div", "fc-ex", esc("“" + it.ex + "”")));
        if (it.line) card.appendChild(el("div", "fc-ln", esc("“" + it.line + "”" + (it.song ? " · " + it.song : ""))));
      }
      d.appendChild(card);
      const acts = el("div", "dlg-actions");
      const stop = el("button", "btn", "Stop"); stop.onclick = list;
      acts.appendChild(stop);
      if (canSpeak()) { const sp = el("button", "btn", "Hear it"); sp.onclick = () => speakWord(it.w); acts.appendChild(sp); }
      if (!reveal) {
        const rv = el("button", "btn primary", "Show meaning"); rv.onclick = () => show(true); acts.appendChild(rv);
      } else {
        const again = el("button", "btn", "Again"); again.onclick = () => { queue.push(queue.shift()); show(false); };
        const got = el("button", "btn primary", "I know it"); got.onclick = () => { const x = queue.shift(); known++; if (store.vocab && store.vocab[x.k]) { store.vocab[x.k].ok = (store.vocab[x.k].ok || 0) + 1; saveStore(); } show(false); };
        acts.appendChild(again); acts.appendChild(got);
      }
      d.appendChild(acts);
    };
    show(false);
  };
  list();
  openModal(d);
}
function shuffleCopy(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
