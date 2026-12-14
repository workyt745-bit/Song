/* Tap a word in the lyrics: its meaning, examples and translation, plus a saved word list with flashcards. */
"use strict";

const WORD_LANGS = [
  ["tr", "Türkçe", "Turkish"], ["ar", "العربية", "Arabic"], ["es", "Español", "Spanish"], ["fr", "Français", "French"],
  ["de", "Deutsch", "German"], ["ru", "Русский", "Russian"], ["pt", "Português", "Portuguese"], ["fa", "فارسی", "Persian"],
  ["hi", "हिन्दी", "Hindi"], ["id", "Bahasa Indonesia", "Indonesian"], ["it", "Italiano", "Italian"], ["ur", "اردو", "Urdu"], ["am", "አማርኛ", "Amharic"],
  ["uk", "Українська", "Ukrainian"], ["pl", "Polski", "Polish"], ["nl", "Nederlands", "Dutch"], ["vi", "Tiếng Việt", "Vietnamese"],
  ["zh-CN", "中文", "Chinese"], ["ja", "日本語", "Japanese"], ["ko", "한국어", "Korean"], ["az", "Azərbaycanca", "Azerbaijani"],
  ["en", "English", "English only"],
];
// Meanings are in English, and everything is also shown in Amharic.
const wordLang = () => "am";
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
function lookupWord(word, line) {
  const key = word.toLowerCase() + "|" + (line || "");
  if (wordMem.has(key)) return Promise.resolve(wordMem.get(key));
  return invoke("word_lookup", { word, line: line || "" })
    .then((r) => { r = r || { word, meanings: [], phrases: [], offline: false }; r.phrases = r.phrases || []; if (!r.offline) wordMem.set(key, r); return r; })
    .catch(() => ({ word, meanings: [], phrases: [], offline: true }));
}
/** Many short English texts into your language, in one go. */
function translateMany(texts) {
  if (wordLang() === "en" || !texts.length) return Promise.resolve(texts.map(() => ""));
  return invoke("translate_many", { texts, lang: wordLang() }).then((r) => (Array.isArray(r) ? r : texts.map(() => ""))).catch(() => texts.map(() => ""));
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
  return ({ noun: "noun · a thing or person", verb: "verb · an action", adjective: "adjective · describes a thing", adverb: "adverb · describes an action", pronoun: "pronoun", preposition: "preposition", conjunction: "conjunction", interjection: "interjection · a short cry", phrase: "saying · a fixed expression", proverb: "proverb" })[p] || p;
}

function openWord(span, line) {
  closeWordPop();
  wordSpan = span;
  span.classList.add("on");
  const pop = el("div", "wp");
  pop.setAttribute("role", "dialog");
  document.body.appendChild(pop);
  wordPop = pop;
  // Tapping a word inside the card shows that word in the same card, with a Back button.
  pop.addEventListener("click", (e) => {
    const w = e.target.closest && e.target.closest(".w");
    if (!w || !pop.contains(w)) return;
    const host = w.parentElement;
    const cur = pop._cur;
    showWord(w.textContent.replace(/’/g, "'"), (host && host.dataset.s) || "", cur ? [...cur.stack, { word: cur.word, line: cur.line }] : []);
  });
  showWord(span.textContent.replace(/’/g, "'"), line, []);
}

function showWord(word, line, stack) {
  const pop = wordPop;
  if (!pop) return;
  const token = ++wordToken;
  pop._cur = { word, line, stack };
  pop.setAttribute("aria-label", "Meaning of " + word);
  pop.scrollTop = 0;
  const song = curSong();
  if (store.aiKey && pop._noAI !== word.toLowerCase() + "|" + (line || "")) return renderAI(pop, word, line, stack, token);
  // A piece of English text whose words can be tapped.
  const tap = (cls, text, quoted) => {
    const n = el("div", cls);
    n.dataset.s = text;
    fillWords(n, quoted ? "“" + text + "”" : text);
    return n;
  };
  const am = wordLang() !== "en";

  // Every English text that needs a translation is put in `jobs`. They are all translated together after the card is drawn.
  const draw = (info) => {
    if (token !== wordToken) return;
    const jobs = [];
    // A translation line that fills itself in when the translation arrives.
    const amLine = (text, cls) => {
      const n = el("div", "am " + (cls || ""), "…");
      n.hidden = !am;
      if (am && text) jobs.push({ text, set: (t) => { if (t) n.textContent = t; else n.remove(); } });
      return n;
    };
    const key = (info && (info.base || info.word)) || word.toLowerCase();
    const saved = !!(store.vocab && store.vocab[key]);
    pop.innerHTML = `
      <div class="wp-top">
        ${stack.length ? `<button class="icon-btn small wp-back" title="Back" aria-label="Back">${icon("chev")}</button>` : ""}
        <div class="wp-word"></div>
        ${canSpeak() ? `<button class="icon-btn small wp-say" title="Hear it" aria-label="Hear the word">${icon("vol")}</button>` : ""}
        <span class="wp-sp"></span>
        <button class="icon-btn small wp-x" aria-label="Close">${icon("close")}</button>
      </div>
      <div class="wp-body"></div>`;
    pop.querySelector(".wp-word").textContent = word;
    const body = pop.querySelector(".wp-body");
    pop.querySelector(".wp-x").onclick = closeWordPop;
    const back = pop.querySelector(".wp-back");
    if (back) back.onclick = () => { const p = stack[stack.length - 1]; showWord(p.word, p.line, stack.slice(0, -1)); };
    const say = pop.querySelector(".wp-say");
    if (say) say.onclick = () => speakWord(word);

    if (!info) {
      body.innerHTML = `<div class="wp-load"><i></i><i></i><i></i></div>`;
      placePop();
      return;
    }
    const total = info.meanings.reduce((t, m) => t + m.defs.length, 0);
    const sub = [];
    if (info.phonetic) sub.push(info.phonetic);
    if (info.base && info.base !== info.word) sub.push(`from “${info.base}”`);
    if (total > 1) sub.push(`${total} meanings`);
    if (sub.length) body.appendChild(el("div", "wp-ph", esc(sub.join("   ·   "))));
    if (!store.aiKey) {
      const kb = el("button", "wp-tbtn", "Turn on the full answer (free)");
      kb.onclick = () => { body.insertBefore(keyBox(() => showWord(word, line, stack)), kb); kb.remove(); placePop(); };
      body.appendChild(kb);
    }

    if (info.offline) {
      body.appendChild(el("div", "wp-note", "Can’t reach the internet right now."));
      const b = el("button", "btn", "Try again");
      b.onclick = () => { draw(null); lookupWord(word, line).then(draw); };
      body.appendChild(b);
      placePop();
      return;
    }

    // 1. The lyric line, with the word marked.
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
      l.appendChild(el("div", "wp-h", stack.length ? "In this sentence" : "In this song"));
      l.appendChild(q);
      body.appendChild(l);

      // 2. What the whole line means: sayings inside it, in English, then in your language.
      const lm = el("div", "wp-lm");
      lm.appendChild(el("div", "wp-h", "What the whole line means"));
      if (info.phrases.length) {
        info.phrases.forEach((p) => {
          const it = el("div", "wp-phr");
          it.appendChild(el("div", "wp-phw", esc("“" + p.phrase + "”")));
          it.appendChild(tap("wp-def", p.def));
          it.appendChild(amLine(p.def));
          lm.appendChild(it);
        });
        // The whole line in plain English: every saying is swapped for its meaning.
        let plain = line;
        info.phrases.forEach((p) => {
          const pr = p.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          plain = plain.replace(new RegExp(pr.replace(/\b(a|an|the)\b/gi, "(?:a|an|the)"), "i"), p.def.replace(/\.$/, "").replace(/^(A|An) /, (x) => x.toLowerCase()));
        });
        if (plain !== line) {
          lm.appendChild(el("div", "wp-h wp-h2", "The whole line in plain English"));
          lm.appendChild(tap("wp-def wp-plain", plain));
          lm.appendChild(amLine(plain, "big"));
        }
      } else {
        lm.appendChild(el("div", "wp-def wp-soft", "No hidden saying in this line. It means what the words say."));
      }
      if (am) {
        lm.appendChild(el("div", "wp-h wp-h2", `The whole line, word for word, in ${esc(langName())}`));
        lm.appendChild(amLine(line, "big"));
      }
      body.appendChild(lm);
    }

    // 3. The word, in bold, with every meaning, its translation, a harder example and its translation.
    body.appendChild(el("div", "wp-bw", esc(word)));
    if (!info.meanings.length) {
      body.appendChild(el("div", "wp-note", "The dictionary has no meaning for this word. It may be slang, a name or a different spelling."));
    }
    let n = 0;
    for (const m of info.meanings) {
      const g = el("div", "wp-g");
      g.appendChild(el("div", "wp-pos", esc(posName(m.pos))));
      m.defs.forEach((d) => {
        n++;
        const row = el("div", "wp-mean");
        row.appendChild(el("div", "wp-n", String(n)));
        const c = el("div", "wp-mc");
        c.appendChild(tap("wp-def", d.def));
        c.appendChild(amLine(d.def));
        if (d.example) {
          c.appendChild(tap("wp-ex", d.example, true));
          c.appendChild(amLine(d.example, "ex"));
        }
        row.appendChild(c);
        g.appendChild(row);
      });
      if (m.more && m.more.length) {
        const mo = el("div", "wp-more");
        mo.appendChild(el("div", "wp-h", `More ${esc(m.pos)} examples`));
        m.more.forEach((e) => { mo.appendChild(tap("wp-ex", e, true)); mo.appendChild(amLine(e, "ex")); });
        g.appendChild(mo);
      }
      if (m.synonyms && m.synonyms.length) g.appendChild(el("div", "wp-syn", esc("Similar: " + m.synonyms.join(", "))));
      body.appendChild(g);
    }

    // 4. Slang
    const sl = el("div", "wp-slang");
    const addSlang = (list) => {
      sl.innerHTML = "";
      if (!list.length) { sl.appendChild(el("div", "wp-note", "No slang meaning found for this word.")); placePop(); return; }
      const sjobs = [];
      sl.appendChild(el("div", "wp-h", "Slang · written by people online, can be rude"));
      list.forEach((x, i) => {
        const row = el("div", "wp-mean");
        row.appendChild(el("div", "wp-n", String(i + 1)));
        const c = el("div", "wp-mc");
        c.appendChild(tap("wp-def", x.def));
        let a1 = null, a2 = null;
        if (am) { a1 = el("div", "am", "…"); c.appendChild(a1); sjobs.push(x.def); }
        if (x.example) {
          c.appendChild(tap("wp-ex", x.example, true));
          if (am) { a2 = el("div", "am ex", "…"); c.appendChild(a2); sjobs.push(x.example); }
        }
        row.appendChild(c);
        sl.appendChild(row);
        x._n = [a1, a2];
      });
      placePop();
      if (am) translateMany(sjobs).then((out) => {
        if (token !== wordToken) return;
        let k = 0;
        list.forEach((x) => x._n.forEach((nd) => { if (!nd) return; const t = out[k++]; if (t) nd.textContent = t; else nd.remove(); }));
        placePop();
      });
    };
    const loadSlang = () => {
      sl.innerHTML = `<div class="wp-load"><i></i><i></i><i></i></div>`; placePop();
      invoke("slang_lookup", { word }).then((r) => token === wordToken && addSlang(Array.isArray(r) ? r : [])).catch(() => token === wordToken && addSlang([]));
    };
    if (!info.meanings.length) loadSlang();
    else {
      const sb = el("button", "wp-tbtn", "Is it slang? Show slang meanings");
      sb.onclick = loadSlang;
      sl.appendChild(sb);
    }
    body.appendChild(sl);

    // 5. Save
    const foot = el("div", "wp-foot");
    const sv = el("button", "btn" + (saved ? "" : " primary"), saved ? "Saved in My words" : "Save this word");
    sv.onclick = () => {
      store.vocab = store.vocab || {};
      if (store.vocab[key]) delete store.vocab[key];
      else {
        const m0 = info.meanings[0], d0 = m0 && m0.defs[0];
        const firstAm = d0 && info._am && info._am[d0.def];
        store.vocab[key] = { w: word, base: info.base || "", ph: info.phonetic || "", tr: firstAm || "", pos: m0 ? m0.pos : "", def: d0 ? d0.def : "", ex: d0 ? d0.example : "", line: line || "", song: song ? song.title : "", artist: song ? song._pa : "", t: Date.now(), ok: 0 };
      }
      saveStore();
      draw(info);
      renderWordCount();
    };
    foot.appendChild(sv);
    body.appendChild(foot);
    placePop();

    // Translate everything on the card in one go (and remember it, so tapping the word again is instant).
    if (am && jobs.length) {
      info._am = info._am || {};
      const todo = jobs.filter((j) => !(j.text in info._am));
      const apply = () => jobs.forEach((j) => j.set(info._am[j.text] || ""));
      if (!todo.length) apply();
      else {
        const uniq = [...new Set(todo.map((j) => j.text))];
        translateMany(uniq).then((out) => {
          if (token !== wordToken) return;
          uniq.forEach((t, i) => { if (out[i]) info._am[t] = out[i]; });
          apply();
          placePop();
        });
      }
    }
  };
  draw(null);
  lookupWord(word, line).then(draw);
}

/* ---------- The full AI answer ---------- */
// Answers are kept on this PC, so a word you tapped before opens at once (and works offline).
function aiGet(k) { return store.aiCache && store.aiCache[k] ? store.aiCache[k].s : null; }
function aiPut(k, s) {
  store.aiCache = store.aiCache || {};
  store.aiCache[k] = { s, t: Date.now() };
  const ks = Object.keys(store.aiCache);
  if (ks.length > 250) ks.sort((a, b) => store.aiCache[a].t - store.aiCache[b].t).slice(0, ks.length - 250).forEach((x) => delete store.aiCache[x]);
  saveStore();
}
// Asks the AI. In the installed app the answer arrives piece by piece through a channel.
function aiStream(word, line, mode, onText) {
  if (!IS_APP) return invoke("word_ai", { word, line: line || "", key: store.aiKey, mode });
  const ch = new TAURI.core.Channel();
  ch.onmessage = onText;
  return invoke("word_ai", { word, line: line || "", key: store.aiKey, mode, onChunk: ch });
}
const LATIN_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;
const ETHIOPIC = /[ሀ-᎟]/;
function latinFill(host, text) {
  host.textContent = "";
  let last = 0;
  for (const m of text.matchAll(LATIN_RE)) {
    if (m.index > last) host.appendChild(document.createTextNode(text.slice(last, m.index)));
    const w = document.createElement("span");
    w.className = "w";
    w.textContent = m[0];
    host.appendChild(w);
    last = m.index + m[0].length;
  }
  if (last < text.length) host.appendChild(document.createTextNode(text.slice(last)));
}

// Where to paste the key. The key stays on this computer.
function keyBox(done) {
  const box = el("div", "wp-key");
  box.innerHTML = `<div class="wp-h">Turn on the full answer</div>
    <div class="wp-kt">The full answer is written by an AI, one word at a time, only when you tap a word.<br>
    1. Open <b>aistudio.google.com/apikey</b> and sign in with a Google account. It is free.<br>
    2. Click <b>Create API key</b> and copy it.<br>
    3. Paste it below. (A Claude key that starts with sk-ant also works.)</div>
    <input class="wp-ki" type="password" placeholder="Paste your key here" spellcheck="false" autocomplete="off">
    <div class="wp-kr"><button class="btn primary wp-ks">Save key</button></div>`;
  const inp = box.querySelector(".wp-ki");
  const save = () => {
    const v = inp.value.trim();
    if (v.length < 20) { inp.classList.add("bad"); return; }
    store.aiKey = v;
    saveStore();
    done();
  };
  box.querySelector(".wp-ks").onclick = save;
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); e.stopPropagation(); });
  setTimeout(() => inp.focus(), 30);
  return box;
}

const AI_HEADS = /^(meaning\(s\)|meanings?|word type|how to say it|similar\/common alternatives|common mistake|real usage note|how can i use it\?|where do i use it\?|when do most people use this word\?|easy way to remember|.+ vs\.? .+)$/i;

// Turns the AI's plain text into the card, keeping the same order and look as the written answer.
function renderAnswer(text, host, word) {
  const out = { def: "", ex: "" };
  const tapLine = (cls, t) => { const n = el("div", cls); n.dataset.s = t; latinFill(n, t); return n; };
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/\*\*/g, "").replace(/^#+\s*/, "").trim()).filter(Boolean);
  let inEx = false, table = null;
  const flush = () => { if (table) { host.appendChild(table); table = null; } };
  lines.forEach((line, i) => {
    if (i === 0 && line.toLowerCase().replace(/[^a-z']/g, "") === word.toLowerCase().replace(/[^a-z']/g, "")) return;
    const bare = line.replace(/:$/, "");
    if (line.includes(" | ")) {
      const cells = line.split("|").map((c) => c.trim());
      if (!table) { table = el("div", "wp-tb"); table.dataset.cols = String(cells.length); }
      const r = el("div", "wp-tr" + (table.children.length === 0 ? " head" : ""));
      cells.forEach((c) => { const cell = el("div", "wp-tc"); if (ETHIOPIC.test(c)) cell.textContent = c; else { cell.dataset.s = c; latinFill(cell, c); } r.appendChild(cell); });
      table.appendChild(r);
      return;
    }
    flush();
    if (AI_HEADS.test(bare) && bare.length < 70) { inEx = false; host.appendChild(el("div", "wp-ah", esc(bare))); return; }
    if (/^examples?:?$/i.test(line)) { inEx = true; host.appendChild(el("div", "wp-al", esc(bare))); return; }
    if (/^(amharic|አማርኛ)/i.test(line)) { host.appendChild(el("div", "am", esc(line))); return; }
    const num = line.match(/^(\d+)\.\s+(.*)$/);
    if (num) {
      inEx = false;
      const row = el("div", "wp-mean");
      row.appendChild(el("div", "wp-n", num[1]));
      const c = el("div", "wp-mc");
      c.appendChild(tapLine("wp-def", num[2]));
      row.appendChild(c);
      host.appendChild(row);
      if (!out.def) out.def = num[2];
      return;
    }
    const bul = line.match(/^[-•]\s+(.*)$/);
    if (bul) { const b = tapLine("wp-ab", bul[1]); host.appendChild(b); return; }
    if (ETHIOPIC.test(line) && !/[A-Za-z]{3}/.test(line)) { host.appendChild(el("div", "am", esc(line))); return; }
    if (inEx) { host.appendChild(tapLine("wp-ex", line)); if (!out.ex) out.ex = line; return; }
    host.appendChild(tapLine("wp-ap", line));
  });
  flush();
  return out;
}

function renderAI(pop, word, line, stack, token) {
  const ck = word.toLowerCase() + "|" + (line || "");
  const song = curSong();
  pop.innerHTML = `
    <div class="wp-top">
      ${stack.length ? `<button class="icon-btn small wp-back" title="Back" aria-label="Back">${icon("chev")}</button>` : ""}
      <div class="wp-word"></div>
      ${canSpeak() ? `<button class="icon-btn small wp-say" title="Hear it" aria-label="Hear the word">${icon("vol")}</button>` : ""}
      <span class="wp-sp"></span>
      <button class="icon-btn small wp-x" aria-label="Close">${icon("close")}</button>
    </div>
    <div class="wp-body"></div>`;
  pop.querySelector(".wp-word").textContent = word;
  const body = pop.querySelector(".wp-body");
  pop.querySelector(".wp-x").onclick = closeWordPop;
  const back = pop.querySelector(".wp-back");
  if (back) back.onclick = () => { const p = stack[stack.length - 1]; showWord(p.word, p.line, stack.slice(0, -1)); };
  const say = pop.querySelector(".wp-say");
  if (say) say.onclick = () => speakWord(word);

  // The sentence with the tapped word marked. This is the only thing added above the answer.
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
    l.appendChild(el("div", "wp-h", stack.length ? "In this sentence" : "In this song"));
    l.appendChild(q);
    body.appendChild(l);
  }
  const ans = el("div", "wp-ans");
  body.appendChild(ans);
  const main = el("div", "wp-main");
  const moreBox = el("div", "wp-more");
  const foot = el("div", "wp-foot");
  ans.appendChild(main);
  ans.appendChild(moreBox);
  const kShort = "s|" + ck, kMore = "m|" + word.toLowerCase();
  let got = { def: "", ex: "" };

  // Paints the text so far; used while the answer is still being written.
  const stream = (box, mode, cacheKey) => new Promise((resolve, reject) => {
    let text = "", timer = 0;
    const paint = () => { timer = 0; if (token !== wordToken) return; box.innerHTML = ""; const r = renderAnswer(text, box, word); if (box === main) got = r; placePop(); };
    aiStream(word, line, mode, (t) => { text += t; if (!timer) timer = setTimeout(paint, 80); })
      .then((all) => { clearTimeout(timer); aiPut(cacheKey, all); if (token === wordToken) { box.innerHTML = ""; const r = renderAnswer(all, box, word); if (box === main) got = r; placePop(); } resolve(all); }, (e) => { clearTimeout(timer); reject(e); });
  });
  const note = (box, msg, retry) => {
    const n = el("div", "wp-note", esc(String(msg || "Something went wrong.")));
    const r = el("div", "wp-kr");
    const again = el("button", "btn primary", "Try again");
    again.onclick = retry;
    r.appendChild(again);
    return [n, r];
  };

  const addFoot = () => {
    foot.innerHTML = "";
    const key = word.toLowerCase();
    const saved = !!(store.vocab && store.vocab[key]);
    const sv = el("button", "btn" + (saved ? "" : " primary"), saved ? "Saved in My words" : "Save this word");
    sv.onclick = () => {
      store.vocab = store.vocab || {};
      if (store.vocab[key]) delete store.vocab[key];
      else store.vocab[key] = { w: word, base: "", ph: "", tr: "", pos: "", def: got.def, ex: got.ex, line: line || "", song: song ? song.title : "", artist: song ? song._pa : "", t: Date.now(), ok: 0 };
      saveStore();
      sv.className = "btn" + (store.vocab[key] ? "" : " primary");
      sv.textContent = store.vocab[key] ? "Saved in My words" : "Save this word";
      renderWordCount();
    };
    foot.appendChild(sv);
    if (!moreBox.childNodes.length) {
      const fl = el("button", "btn", "Full lesson");
      fl.onclick = () => loadMore(fl);
      foot.appendChild(fl);
    }
    const rk = el("button", "wp-tbtn", "Change or remove my key");
    rk.onclick = () => { store.aiKey = ""; saveStore(); showWord(word, line, stack); };
    foot.appendChild(rk);
    if (!foot.parentNode) ans.appendChild(foot);
    placePop();
  };
  const loadMore = (btn) => {
    btn.disabled = true;
    btn.textContent = "Writing the lesson…";
    moreBox.innerHTML = "";
    stream(moreBox, "more", kMore).then(() => addFoot(), (e) => {
      btn.disabled = false;
      btn.textContent = "Full lesson";
      note(moreBox, e, () => loadMore(btn)).forEach((x) => moreBox.appendChild(x));
      placePop();
    });
  };
  const fail = (msg) => {
    main.innerHTML = "";
    const [n, r] = note(main, msg, () => load());
    const simple = el("button", "btn", "Show the simple dictionary");
    simple.onclick = () => { pop._noAI = ck; showWord(word, line, stack); };
    const chg = el("button", "btn", "Change key");
    chg.onclick = () => { store.aiKey = ""; saveStore(); showWord(word, line, stack); };
    r.appendChild(simple);
    r.appendChild(chg);
    main.appendChild(n);
    main.appendChild(r);
    placePop();
  };
  const load = () => {
    const c = aiGet(kShort);
    if (c) {
      main.innerHTML = "";
      got = renderAnswer(c, main, word);
      const m = aiGet(kMore);
      if (m) renderAnswer(m, moreBox, word);
      addFoot();
      return;
    }
    main.innerHTML = `<div class="wp-load"><i></i><i></i><i></i></div>`;
    placePop();
    stream(main, "short", kShort).then(() => addFoot(), (e) => { if (token === wordToken) fail(e); });
  };
  load();
}

const langName = () => (WORD_LANGS.find((l) => l[0] === wordLang()) || ["", "", "your language"])[2];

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
