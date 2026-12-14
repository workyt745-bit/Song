//! Word meanings for the Lyrics tab.
//! The dictionary (dictionaryapi.dev) gives meanings and example sentences, and MyMemory gives the translation.
//! Both are free and need no account. A word costs a few KB, and only when you tap it.

use crate::artists::{agent, get_json};
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, Default, Clone)]
pub struct Def {
    pub def: String,
    pub example: String,
}

#[derive(Serialize, Default, Clone)]
pub struct Meaning {
    pub pos: String,
    pub defs: Vec<Def>,
    pub synonyms: Vec<String>,
    /// More example sentences for this kind of word (from Wiktionary).
    pub more: Vec<String>,
}

#[derive(Serialize, Default, Clone)]
pub struct Phrase {
    pub phrase: String,
    pub def: String,
}

#[derive(Serialize, Default, Clone)]
pub struct Slang {
    pub def: String,
    pub example: String,
    pub up: i64,
}

#[derive(Serialize, Default, Clone)]
pub struct WordInfo {
    /// The word as it was tapped, in lower case.
    pub word: String,
    /// The dictionary form that was found (for "running" this is "run").
    pub base: String,
    pub phonetic: String,
    pub meanings: Vec<Meaning>,
    pub translation: String,
    pub alternatives: Vec<String>,
    /// Sayings in the lyric line that the word is part of ("crocodile tears"), with what they mean.
    pub phrases: Vec<Phrase>,
    /// True when the internet could not be reached.
    pub offline: bool,
}

/// Letters only (apostrophes inside a word stay), in lower case.
pub fn clean(w: &str) -> String {
    let t = w.trim_matches(|c: char| !c.is_alphanumeric());
    t.replace('’', "'").to_lowercase()
}

/// Forms to try in the dictionary, best first. Lyrics are full of "running", "loved", "dreams", "don't".
pub fn candidates(w: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![w.to_string()];
    let mut add = |s: String| {
        if s.len() >= 2 && !out.contains(&s) {
            out.push(s);
        }
    };
    let irregular = [
        ("won't", "will"), ("can't", "can"), ("don't", "do"), ("ain't", "be"), ("gonna", "go"), ("wanna", "want"),
        ("gotta", "get"), ("cause", "because"), ("'cause", "because"), ("'til", "until"), ("lemme", "let"), ("gimme", "give"),
    ];
    for (a, b) in irregular {
        if w == a {
            add(b.to_string());
        }
    }
    for suf in ["'s", "'re", "'ll", "'ve", "'d", "'m", "n't", "'"] {
        if let Some(st) = w.strip_suffix(suf) {
            add(st.to_string());
        }
    }
    let b: Vec<char> = w.chars().collect();
    let n = b.len();
    let undouble = |s: &str| -> Option<String> {
        let c: Vec<char> = s.chars().collect();
        if c.len() >= 3 && c[c.len() - 1] == c[c.len() - 2] {
            Some(c[..c.len() - 1].iter().collect())
        } else {
            None
        }
    };
    if n > 4 && w.ends_with("ing") {
        let st = &w[..w.len() - 3];
        add(st.to_string());
        add(format!("{st}e"));
        if let Some(u) = undouble(st) {
            add(u);
        }
    }
    if n > 3 && w.ends_with("ied") {
        add(format!("{}y", &w[..w.len() - 3]));
    }
    if n > 3 && w.ends_with("ed") {
        let st = &w[..w.len() - 2];
        add(st.to_string());
        add(format!("{st}e"));
        if let Some(u) = undouble(st) {
            add(u);
        }
    }
    if n > 3 && w.ends_with("ies") {
        add(format!("{}y", &w[..w.len() - 3]));
    }
    if n > 3 && w.ends_with("es") {
        add(w[..w.len() - 2].to_string());
    }
    if n > 2 && w.ends_with('s') && !w.ends_with("ss") {
        add(w[..w.len() - 1].to_string());
    }
    if n > 4 && w.ends_with("ly") {
        add(w[..w.len() - 2].to_string());
    }
    if n > 4 && w.ends_with("er") {
        let st = &w[..w.len() - 2];
        add(st.to_string());
        add(format!("{st}e"));
    }
    if n > 4 && w.ends_with("est") {
        let st = &w[..w.len() - 3];
        add(st.to_string());
        add(format!("{st}e"));
    }
    out.truncate(7);
    out
}

fn s(v: &Value) -> String {
    v.as_str().unwrap_or("").trim().to_string()
}

/// Reads the answer of the dictionary into meanings. Up to 3 kinds of word and 3 meanings of each.
pub fn parse_dictionary(v: &Value) -> (String, Vec<Meaning>) {
    let mut phonetic = String::new();
    let mut meanings: Vec<Meaning> = Vec::new();
    let Some(entries) = v.as_array() else { return (phonetic, meanings) };
    for e in entries {
        if phonetic.is_empty() {
            phonetic = s(&e["phonetic"]);
            if phonetic.is_empty() {
                if let Some(ps) = e["phonetics"].as_array() {
                    phonetic = ps.iter().map(|p| s(&p["text"])).find(|t| !t.is_empty()).unwrap_or_default();
                }
            }
        }
        let Some(ms) = e["meanings"].as_array() else { continue };
        for m in ms {
            let pos = s(&m["partOfSpeech"]);
            let mut defs = Vec::new();
            if let Some(ds) = m["definitions"].as_array() {
                for d in ds {
                    let def = s(&d["definition"]);
                    if def.is_empty() {
                        continue;
                    }
                    defs.push(Def { def, example: s(&d["example"]) });
                    if defs.len() >= 4 {
                        break;
                    }
                }
            }
            if defs.is_empty() {
                continue;
            }
            let mut syn: Vec<String> = m["synonyms"].as_array().map(|a| a.iter().map(s).filter(|x| !x.is_empty()).take(5).collect()).unwrap_or_default();
            if syn.is_empty() {
                if let Some(ds) = m["definitions"].as_array() {
                    for d in ds {
                        if let Some(a) = d["synonyms"].as_array() {
                            syn.extend(a.iter().map(s).filter(|x| !x.is_empty()).take(5));
                        }
                        if !syn.is_empty() {
                            break;
                        }
                    }
                }
            }
            // The same kind of word can come in two entries ("noun" twice). Merge them.
            if let Some(old) = meanings.iter_mut().find(|x| x.pos == pos) {
                for d in defs {
                    if old.defs.len() < 5 {
                        old.defs.push(d);
                    }
                }
                if old.synonyms.is_empty() {
                    old.synonyms = syn;
                }
            } else {
                meanings.push(Meaning { pos, defs, synonyms: syn, more: Vec::new() });
            }
            if meanings.len() >= 4 {
                return (phonetic, meanings);
            }
        }
    }
    (phonetic, meanings)
}

/// Reads the answer of MyMemory: the best translation and a few other ways to say it.
pub fn parse_translation(v: &Value, input: &str) -> (String, Vec<String>) {
    let fix = |t: &str| -> String {
        let t = t.trim().to_string();
        if t.to_uppercase().contains("MYMEMORY WARNING") || t.to_uppercase().contains("INVALID") {
            return String::new();
        }
        // A single lower-case word comes back as "Longing". Keep it lower case.
        let lower_in = input.chars().all(|c| !c.is_uppercase());
        let mut cs = t.chars();
        match cs.next() {
            Some(f) if lower_in && f.is_uppercase() && cs.clone().all(|c| !c.is_uppercase()) => f.to_lowercase().chain(cs).collect(),
            _ => t,
        }
    };
    let main = fix(v["responseData"]["translatedText"].as_str().unwrap_or(""));
    let mut alts: Vec<String> = Vec::new();
    if let Some(ms) = v["matches"].as_array() {
        for m in ms {
            let t = fix(m["translation"].as_str().unwrap_or(""));
            if t.is_empty() || t.chars().count() > 40 || t.to_lowercase() == main.to_lowercase() || alts.iter().any(|a| a.to_lowercase() == t.to_lowercase()) {
                continue;
            }
            alts.push(t);
            if alts.len() >= 4 {
                break;
            }
        }
    }
    (main, alts)
}

/// Wiktionary writes its answer as small web pages. Keep only the words.
pub fn strip_html(t: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for c in t.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    let out = out.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ");
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

const SKIP_DEFS: [&str; 14] = [
    "alternative ", "misspelling", "obsolete ", "plural of", "simple past", "past participle", "present participle", "third-person",
    "comparative form", "superlative form", "eye dialect", "nonstandard", "informal spelling", "(archaic)",
];

/// Wiktionary: meanings with example sentences, by kind of word.
pub fn parse_wiktionary(v: &Value) -> Vec<Meaning> {
    let mut out: Vec<Meaning> = Vec::new();
    let Some(groups) = v["en"].as_array() else { return out };
    for g in groups {
        let pos = s(&g["partOfSpeech"]).to_lowercase();
        let mut defs = Vec::new();
        let mut more = Vec::new();
        if let Some(ds) = g["definitions"].as_array() {
            for d in ds {
                let def = strip_html(d["definition"].as_str().unwrap_or(""));
                let mut ex = String::new();
                if let Some(pe) = d["parsedExamples"].as_array() {
                    ex = pe.iter().map(|e| strip_html(e["example"].as_str().unwrap_or(""))).find(|e| e.chars().count() >= 12 && e.chars().count() <= 220).unwrap_or_default();
                }
                if ex.is_empty() {
                    if let Some(pe) = d["examples"].as_array() {
                        ex = pe.iter().map(|e| strip_html(e.as_str().unwrap_or(""))).find(|e| e.chars().count() >= 12 && e.chars().count() <= 220).unwrap_or_default();
                    }
                }
                if !ex.is_empty() && more.len() < 6 {
                    more.push(ex.clone());
                }
                let low = def.to_lowercase();
                if def.is_empty() || SKIP_DEFS.iter().any(|p| low.starts_with(p)) {
                    continue;
                }
                if defs.len() < 4 {
                    defs.push(Def { def, example: ex });
                }
            }
        }
        if defs.is_empty() && more.is_empty() {
            continue;
        }
        if let Some(old) = out.iter_mut().find(|x| x.pos == pos) {
            for d in defs {
                if old.defs.len() < 5 {
                    old.defs.push(d);
                }
            }
            old.more.extend(more);
        } else {
            out.push(Meaning { pos, defs, synonyms: Vec::new(), more });
        }
    }
    out
}

/// Longer sentences with longer words read as harder, more grown-up English.
pub fn hardness(e: &str) -> usize {
    let words: Vec<&str> = e.split_whitespace().collect();
    words.len() + 2 * words.iter().filter(|w| w.trim_matches(|c: char| !c.is_alphabetic()).chars().count() >= 8).count()
}

/// Gives each kind of word a few extra example sentences, and keeps the dictionary meanings as the main ones.
pub fn add_examples(main: &mut Vec<Meaning>, wik: &[Meaning]) {
    if main.is_empty() {
        for m in wik.iter().take(4) {
            if m.defs.is_empty() {
                continue;
            }
            let mut m = m.clone();
            m.more.clear();
            main.push(m);
        }
        return;
    }
    for m in main.iter_mut() {
        let used: Vec<String> = m.defs.iter().map(|d| d.example.to_lowercase()).collect();
        if let Some(w) = wik.iter().find(|x| x.pos == m.pos) {
            let mut pool: Vec<String> = w.more.iter().filter(|e| !used.contains(&e.to_lowercase())).cloned().collect();
            pool.sort_by_key(|e| std::cmp::Reverse(hardness(e)));
            pool.dedup();
            m.more = pool.into_iter().take(3).collect();
        }
    }
}

pub fn lang_ok(l: &str) -> bool {
    !l.is_empty() && l.len() <= 8 && l.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
}

fn translate_raw(a: &ureq::Agent, text: &str, lang: &str, input_for_case: &str) -> Result<(String, Vec<String>), String> {
    let pair = format!("en|{lang}");
    let r = get_json(a, "https://api.mymemory.translated.net/get", &[("q", text), ("langpair", pair.as_str())])?;
    Ok(r.map(|v| parse_translation(&v, input_for_case)).unwrap_or_default())
}

/// Google's free web translator (no account). Returns "" when it can not answer.
fn translate_google(a: &ureq::Agent, text: &str, lang: &str) -> Option<String> {
    let v = get_json(a, "https://translate.googleapis.com/translate_a/single", &[("client", "gtx"), ("sl", "en"), ("tl", lang), ("dt", "t"), ("q", text)]).ok()??;
    let segs = v.get(0)?.as_array()?;
    let out: String = segs.iter().filter_map(|x| x.get(0).and_then(|t| t.as_str())).collect();
    let out = out.trim().to_string();
    if out.is_empty() { None } else { Some(out) }
}

fn translate_one(a: &ureq::Agent, text: &str, lang: &str) -> String {
    let t: String = text.trim().chars().take(500).collect();
    if t.is_empty() {
        return String::new();
    }
    if let Some(x) = translate_google(a, &t, lang) {
        return x;
    }
    translate_raw(a, &t, lang, "A").map(|(m, _)| m).unwrap_or_default()
}

/// Many texts at once, a few at a time, so a whole card is ready in a second or two.
pub fn translate_many(texts: &[String], lang: &str) -> Vec<String> {
    let mut out = vec![String::new(); texts.len()];
    if !lang_ok(lang) || lang == "en" {
        return out;
    }
    let a = agent();
    for (ci, chunk) in texts.chunks(6).enumerate() {
        let res: Vec<String> = std::thread::scope(|sc| {
            let hs: Vec<_> = chunk.iter().map(|t| { let a = a.clone(); sc.spawn(move || translate_one(&a, t, lang)) }).collect();
            hs.into_iter().map(|h| h.join().unwrap_or_default()).collect()
        });
        for (i, r) in res.into_iter().enumerate() {
            out[ci * 6 + i] = r;
        }
    }
    out
}

/// Slang and street meanings (Urban Dictionary, written by its users, so it can be rude).
pub fn slang(word: &str) -> Vec<Slang> {
    let w = clean(word);
    if w.is_empty() {
        return Vec::new();
    }
    let a = agent();
    let Ok(Some(v)) = get_json(&a, "https://api.urbandictionary.com/v0/define", &[("term", w.as_str())]) else { return Vec::new() };
    parse_slang(&v, &w)
}

pub fn parse_slang(v: &Value, word: &str) -> Vec<Slang> {
    let tidy = |t: &str| -> String { t.replace(['[', ']'], "").replace("\r\n", " ").split_whitespace().collect::<Vec<_>>().join(" ") };
    let mut out: Vec<Slang> = Vec::new();
    if let Some(list) = v["list"].as_array() {
        for e in list {
            if s(&e["word"]).to_lowercase() != word.to_lowercase() {
                continue;
            }
            let def = tidy(e["definition"].as_str().unwrap_or(""));
            if def.is_empty() || def.chars().count() > 320 {
                continue;
            }
            let ex = tidy(e["example"].as_str().unwrap_or(""));
            let up = e["thumbs_up"].as_i64().unwrap_or(0) - e["thumbs_down"].as_i64().unwrap_or(0) / 2;
            out.push(Slang { def, example: if ex.chars().count() > 260 { String::new() } else { ex }, up });
        }
    }
    out.sort_by_key(|x| std::cmp::Reverse(x.up));
    out.truncate(3);
    out
}

const STOP: [&str; 24] = ["a", "an", "the", "of", "to", "in", "on", "at", "and", "or", "but", "is", "are", "was", "were", "i", "you", "it", "my", "me", "we", "be", "for", "with"];

/// Sayings (idioms) in the lyric line that contain the tapped word, looked up one by one in Wiktionary.
fn phrases_in(a: &ureq::Agent, word: &str, line: &str) -> Vec<Phrase> {
    let toks: Vec<String> = line.split_whitespace().map(clean).filter(|t| !t.is_empty()).collect();
    let Some(at) = toks.iter().position(|t| t == word) else { return Vec::new() };
    let mut wins: Vec<String> = Vec::new();
    for len in (2..=4usize).rev() {
        for st in 0..toks.len() {
            let en = st + len;
            if en > toks.len() || at < st || at >= en {
                continue;
            }
            let w = &toks[st..en];
            if w.iter().all(|t| STOP.contains(&t.as_str())) || STOP.contains(&w[0].as_str()) && STOP.contains(&w[w.len() - 1].as_str()) {
                continue;
            }
            wins.push(w.join(" "));
        }
    }
    wins.truncate(10);
    let found: Vec<Option<Phrase>> = std::thread::scope(|sc| {
        let hs: Vec<_> = wins.iter().map(|p| { let a = a.clone(); sc.spawn(move || {
            let url = format!("https://en.wiktionary.org/api/rest_v1/page/definition/{}", crate::artists::pct(&p.replace(' ', "_")));
            let v = get_json(&a, &url, &[]).ok()??;
            let m = parse_wiktionary(&v);
            let d = m.iter().flat_map(|x| x.defs.iter()).next()?;
            Some(Phrase { phrase: p.clone(), def: d.def.clone() })
        }) }).collect();
        hs.into_iter().map(|h| h.join().ok().flatten()).collect()
    });
    let mut out: Vec<Phrase> = Vec::new();
    for p in found.into_iter().flatten() {
        // "tears of the clown" already covers "tears of": keep the longest sayings only.
        if !out.iter().any(|o| o.phrase.contains(&p.phrase)) {
            out.push(p);
        }
        if out.len() >= 3 {
            break;
        }
    }
    out
}

pub fn lookup(word: &str, line: &str) -> WordInfo {
    let lang = "en";
    let w = clean(word);
    let mut info = WordInfo { word: w.clone(), ..Default::default() };
    if w.is_empty() || w.chars().count() > 40 {
        return info;
    }
    let a = agent();
    for c in candidates(&w) {
        let url = format!("https://api.dictionaryapi.dev/api/v2/entries/en/{}", crate::artists::pct(&c));
        match get_json(&a, &url, &[]) {
            Ok(Some(v)) => {
                let (ph, ms) = parse_dictionary(&v);
                if !ms.is_empty() {
                    info.base = c;
                    info.phonetic = ph;
                    info.meanings = ms;
                    break;
                }
            }
            Ok(None) => {}
            Err(_) => {
                info.offline = true;
                break;
            }
        }
    }
    // Wiktionary adds more example sentences (or the meanings themselves when the dictionary has none).
    if !info.offline {
        let tries: Vec<String> = if info.base.is_empty() { candidates(&w) } else { vec![info.base.clone()] };
        for c in tries {
            let url = format!("https://en.wiktionary.org/api/rest_v1/page/definition/{}", crate::artists::pct(&c));
            match get_json(&a, &url, &[]) {
                Ok(Some(v)) => {
                    let wik = parse_wiktionary(&v);
                    if wik.is_empty() {
                        continue;
                    }
                    let had = !info.meanings.is_empty();
                    add_examples(&mut info.meanings, &wik);
                    if !had && !info.meanings.is_empty() {
                        info.base = c;
                    }
                    break;
                }
                Ok(None) => {}
                Err(_) => break,
            }
        }
    }
    if lang_ok(lang) && lang != "en" && !info.offline {
        match translate_raw(&a, &w, lang, &w) {
            Ok((t, alts)) => {
                info.translation = t;
                info.alternatives = alts;
            }
            Err(_) => info.offline = true,
        }
    }
    if !info.offline && !line.trim().is_empty() {
        info.phrases = phrases_in(&a, &w, line);
    }
    // Keep the card readable: at most 8 meanings.
    let mut left = 8usize;
    for m in info.meanings.iter_mut() {
        m.defs.truncate(left);
        left -= m.defs.len();
    }
    info.meanings.retain(|m| !m.defs.is_empty());
    info
}

/// A longer text (a lyric line, a meaning or an example) into the person's language.
pub fn translate(text: &str, lang: &str) -> Result<String, String> {
    let t: String = text.trim().chars().take(400).collect();
    if t.is_empty() || !lang_ok(lang) {
        return Ok(String::new());
    }
    let a = agent();
    translate_raw(&a, &t, lang, "A").map(|(m, _)| m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn stems() {
        assert!(candidates("running").contains(&"run".to_string()));
        assert!(candidates("loved").contains(&"love".to_string()));
        assert!(candidates("dreams").contains(&"dream".to_string()));
        assert!(candidates("cities").contains(&"city".to_string()));
        assert!(candidates("don't").contains(&"do".to_string()));
        assert!(candidates("heart's").contains(&"heart".to_string()));
        assert_eq!(clean("“Longing,”"), "longing");
    }

    #[test]
    fn reads_dictionary() {
        let v = json!([{"word":"longing","phonetic":"/ˈlɒŋɪŋ/","meanings":[
            {"partOfSpeech":"noun","definitions":[{"definition":"A strong wish.","example":"a longing for home"},{"definition":"Desire."}],"synonyms":["yearning"]},
            {"partOfSpeech":"adjective","definitions":[{"definition":"Wanting very much."}],"synonyms":[]}]}]);
        let (ph, ms) = parse_dictionary(&v);
        assert_eq!(ph, "/ˈlɒŋɪŋ/");
        assert_eq!(ms.len(), 2);
        assert_eq!(ms[0].defs[0].example, "a longing for home");
        assert_eq!(ms[0].synonyms, vec!["yearning"]);
    }

    #[test]
    fn reads_wiktionary() {
        let v = json!({"en":[{"partOfSpeech":"Noun","language":"English","definitions":[
            {"definition":"<a href=\"x\">A strong</a> wish &amp; hope.","parsedExamples":[{"example":"She had a <b>longing</b> for home."}]},
            {"definition":"Plural of longing"},
            {"definition":"Desire.","examples":["His longing never faded."]}]}]});
        let w = parse_wiktionary(&v);
        assert_eq!(w.len(), 1);
        assert_eq!(w[0].pos, "noun");
        assert_eq!(w[0].defs.len(), 2);
        assert_eq!(w[0].defs[0].def, "A strong wish & hope.");
        assert_eq!(w[0].defs[0].example, "She had a longing for home.");
        assert_eq!(w[0].more.len(), 2);
        let mut main = vec![Meaning { pos: "noun".into(), defs: vec![Def { def: "x".into(), example: "She had a longing for home.".into() }], ..Default::default() }];
        add_examples(&mut main, &w);
        assert_eq!(main[0].more, vec!["His longing never faded."]);
        let mut empty: Vec<Meaning> = vec![];
        add_examples(&mut empty, &w);
        assert_eq!(empty.len(), 1);
    }

    #[test]
    fn reads_slang_and_hardness() {
        let v = json!({"list":[{"word":"Fire","definition":"[Really] good.\r\nVery cool","example":"That song is [fire]","thumbs_up":50,"thumbs_down":4},{"word":"fire","definition":"Meh","example":"","thumbs_up":1,"thumbs_down":9},{"word":"other","definition":"no","example":"","thumbs_up":999,"thumbs_down":0}]});
        let sl = parse_slang(&v, "fire");
        assert_eq!(sl.len(), 2);
        assert_eq!(sl[0].def, "Really good. Very cool");
        assert_eq!(sl[0].example, "That song is fire");
        assert!(hardness("The melancholy afternoon deepened considerably") > hardness("I like it"));
    }

    #[test]
    fn reads_translation() {
        let v = json!({"responseData":{"translatedText":"Özlem"},"matches":[{"translation":"Özlem"},{"translation":"Hasret"},{"translation":"hasret"},{"translation":"Arzu"}]});
        let (m, alts) = parse_translation(&v, "longing");
        assert_eq!(m, "özlem");
        assert_eq!(alts, vec!["hasret", "arzu"]);
        let w = json!({"responseData":{"translatedText":"MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY."},"matches":[]});
        assert_eq!(parse_translation(&w, "x").0, "");
    }
}



// ---------------------------------------------------------------------------------------------
// Answer written by an AI (Gemini's free key, or a Claude key). Only runs when you tap a word and
// only if you pasted a key. The short answer is shown while it is being written; "more" adds the
// full lesson when you ask for it.
// ---------------------------------------------------------------------------------------------

const SHORT_SAMPLE: &str = r####"Paranoid
How to say it
Paranoid → PAIR-uh-noyd
Pronunciation: /ˈpærəˌnɔɪd/
Meaning(s)
1. Extremely suspicious of other people, often believing they might be watching you, lying to you, talking about you, or trying to harm you without having enough evidence.

Amharic meaning: ከመጠን በላይ ተጠራጣሪ መሆን፤ ሌሎች ሰዎች ሊጎዱህ፣ ሊያታልሉህ ወይም ሊያሴሩብህ እንደሚችሉ ያለበቂ ማስረጃ መጠርጠር።

Example:
He became so paranoid about being betrayed that he started questioning the motives of even his closest friends.

Amharic: እንዳይከዳ ከመጠን በላይ መጠርጠር ስለጀመረ፣ በጣም የቀረቡት ጓደኞቹን እንኳን ዓላማ መጠራጠር ጀመረ።
2. Extremely worried or anxious that something bad might happen, even when there isn't a strong reason to expect it.

Amharic meaning: ያለ በቂ ምክንያት መጠን ያለፈ ጭንቀት መያዝ፤ አንድ መጥፎ ነገር ይፈጠራል ብሎ ከልክ በላይ መፍራት።

Example:
I get paranoid whenever I send an important email and don't receive a response for several hours.

Amharic: አስፈላጊ ኢሜይል ከላክሁ በኋላ ለብዙ ሰዓታት ምላሽ ካላገኘሁ፣ ከልክ በላይ መጨነቅ እጀምራለሁ።"####;

const MORE_SAMPLE: &str = r####"Word type
Adjective (ቅጽል) — describes a person who is excessively suspicious or fearful.

Related forms:
- Paranoia — noun: ከመጠን በላይ ጥርጣሬ / ያልተመጣጠነ የጥቃት ፍርሃት።
- Paranoid — adjective: ከመጠን በላይ ተጠራጣሪ።
- Paranoiac — noun: በፓራኖያ የሚሠቃይ ሰው (less common and potentially insensitive).
Example:
His constant suspicion was beginning to affect his relationships.

Amharic: የማያቋርጥ ጥርጣሬው በግንኙነቶቹ ላይ ተጽዕኖ ማሳደር ጀምሮ ነበር።
Similar/common alternatives
Word | Amharic meaning | Difference
Suspicious | ተጠራጣሪ | Thinking something may be wrong or dishonest
Distrustful | የማይታመን / ሌሎችን የማያምን | Having difficulty trusting people
Mistrustful | እምነት የሌለው | Not trusting someone or something
Overly cautious | ከመጠን በላይ ጥንቃቄ የሚያደርግ | More careful than necessary
Anxious | የተጨነቀ | Worried or nervous
Fearful | ፈሪ / የሚፈራ | Experiencing fear
Paranoid vs. suspicious vs. anxious
These words are related, but they have different meanings.

Paranoid: You strongly suspect that someone is watching, deceiving, or plotting against you, often without sufficient evidence.

Suspicious: You think something may be wrong, but your suspicion might have a reasonable basis.

Anxious: You feel worried or nervous about something that might happen.

Examples:
I'm suspicious of his explanation because the details keep changing.

Amharic: ዝርዝሮቹ ደጋግመው ስለሚቀያየሩ ስለ ማብራሪያው ጥርጣሬ አለኝ።
I'm anxious about whether I'll be able to meet the deadline.

Amharic: የመጨረሻውን የሥራ ማስረከቢያ ጊዜ ማሟላት እችል እንደሆነ እጨነቃለሁ።
He's paranoid that everyone is secretly working against him.

Amharic: ሁሉም ሰው በድብቅ እሱን ለመጉዳት እየተባበረ እንደሆነ ከልክ በላይ ይጠረጥራል።
Common mistake
Don't assume paranoid simply means careful.

Being careful means taking reasonable steps to avoid danger.

Being paranoid means having excessive suspicion or fear that may not be supported by evidence.

Also, remember this distinction:
- Paranoid about someone = suspicious or excessively worried about that person.
- Paranoid that something will happen = excessively worried that something will happen.
- Paranoid about something = excessively worried or suspicious about that particular issue.
Real usage note
Common in American English
Paranoid is frequently used in everyday conversations, movies, TV shows, and discussions about trust and relationships.

In casual conversation, it is often an exaggeration:
Maybe I'm being paranoid, but I think someone moved my things.

Amharic: ምናልባት ከልክ በላይ እየተጠራጠርኩ ሊሆን ይችላል፣ ግን አንድ ሰው እቃዎቼን እንዳንቀሳቀሰ ይመስለኛል።

Note: In psychology and medicine, paranoia can refer to much more serious experiences than ordinary worry. The casual use of the word is not itself a diagnosis.
How can I use it?
1. Be paranoid about + noun
He's becoming increasingly paranoid about his privacy after discovering that someone accessed his personal accounts.

Amharic: አንድ ሰው የግል መለያዎቹን እንደገባ ካወቀ በኋላ፣ ስለ ግላዊነቱ እየጨመረ ባለ ጥርጣሬ ውስጥ ገባ።

2. Get paranoid
Don't get paranoid when people have private conversations; not everything is about you.

Amharic: ሰዎች የግል ውይይት ሲያደርጉ ከልክ በላይ አትጠራጠር፤ ሁሉም ነገር ስለ አንተ አይደለም።

3. Make someone paranoid
Constantly changing the story made everyone paranoid about what was actually happening.

Amharic: ታሪኩን ደጋግሞ መቀየሩ ሁሉም ሰው በእውነቱ ምን እየተፈጠረ እንደሆነ እንዲጠራጠር አደረገ።
Where do I use it?
Use paranoid when describing excessive suspicion, distrust, or fear that someone may be watching, deceiving, judging, or plotting against you.
When do most people use this word?
People often use it casually when talking about overthinking, privacy, relationships, trust, and situations where they feel someone might be hiding something.
Easy way to remember
Paranoid = excessively suspicious or fearful, especially when you believe something bad is happening without enough evidence.

Amharic: ከመጠን በላይ ተጠራጣሪ መሆን፤ ሌሎች ሊጎዱህ ወይም ሊያታልሉህ እንደሚችሉ ያለ በቂ ማስረጃ መፍራትና መጠርጠር።"####;

const SHORT_SYSTEM: &str = "You are the dictionary inside a music player. The reader's own language is Amharic and their English is limited. \
When you get an English word (and sometimes the song lyric line it appears in), answer in EXACTLY the same format, with the same section names, the same order and the same style as the sample answer you were shown. \
Plain text only: no markdown symbols at all (no **, no #, no backticks). \
Be quick and short: only the sections in the sample, one hard example for each meaning, and nothing else. \
Every English meaning and example must be translated into Amharic the same way, with the same labels ('Amharic meaning:' and 'Amharic:'). Use natural Amharic. \
Examples must be natural and fairly advanced (not children's sentences). \
Give every real meaning of the word as its own numbered meaning; if the word also has a common slang meaning, add it as a numbered meaning and say it is slang. \
If a lyric line is given, put the meaning used in that line first, and do not mention the line anywhere else. \
The first line of the answer is the word itself. Do not add anything before or after the answer.";

const MORE_SYSTEM: &str = "You are the dictionary inside a music player. The reader's own language is Amharic and their English is limited. \
You get an English word. The reader already has its meanings and examples. Write ONLY the extra lessons, in EXACTLY the same format, section names, order and style as the sample answer you were shown: Word type, Similar/common alternatives (table), the comparison section, Common mistake, Real usage note, How can I use it?, Where do I use it?, When do most people use this word?, Easy way to remember. \
Plain text only: no markdown symbols at all (no **, no #, no backticks, and no tables except the one table of alternatives, whose rows use ' | ' between columns and start with a header row). \
Translate into Amharic everything the sample translates, with the same labels. Use natural Amharic. Examples must be natural and fairly advanced. \
Do not repeat the meanings. Do not add anything before or after the answer.";

fn ai_clean(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control() || *c == ' ').take(max).collect::<String>().trim().to_string()
}

/// The text inside one streamed (or whole) answer, exactly as sent (no trimming).
fn ai_chunk(claude: bool, v: &Value) -> String {
    if claude {
        if v["type"] == "content_block_delta" {
            return v["delta"]["text"].as_str().unwrap_or("").to_string();
        }
        v["content"].as_array().map(|a| a.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("")).unwrap_or_default()
    } else {
        v["candidates"][0]["content"]["parts"].as_array().map(|a| a.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("")).unwrap_or_default()
    }
}

static GEM_GOOD: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
static GEM_LIST: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();

/// Asks Google which models this key can use right now, newest stable "flash" models first.
/// Google retires models often, so a fixed name would break one day.
fn gemini_models(a: &ureq::Agent, key: &str) -> Vec<String> {
    if let Some(v) = GEM_LIST.get() {
        return v.clone();
    }
    let mut c: Vec<(bool, f32, String)> = vec![];
    let mut lite: Vec<String> = vec![];
    if let Ok(r) = a.get("https://generativelanguage.googleapis.com/v1beta/models").query("pageSize", "200").set("x-goog-api-key", key).call() {
        if let Some(v) = r.into_string().ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            for m in v["models"].as_array().cloned().unwrap_or_default() {
                let name = m["name"].as_str().unwrap_or("").trim_start_matches("models/").to_string();
                let can = m["supportedGenerationMethods"].as_array().map_or(false, |x| x.iter().any(|y| y == "generateContent"));
                if !can || !name.starts_with("gemini-") || !name.contains("flash") {
                    continue;
                }
                if ["image", "tts", "live", "audio", "thinking", "embedding", "8b", "robotics", "computer", "native"].iter().any(|b| name.contains(b)) {
                    continue;
                }
                if name.contains("lite") {
                    lite.push(name);
                    continue;
                }
                let preview = name.contains("preview") || name.contains("exp");
                let ver: f32 = name["gemini-".len()..].split('-').next().and_then(|x| x.parse().ok()).unwrap_or(0.0);
                c.push((preview, ver, name));
            }
        }
    }
    c.sort_by(|x, y| x.0.cmp(&y.0).then(y.1.partial_cmp(&x.1).unwrap_or(std::cmp::Ordering::Equal)).then(x.2.len().cmp(&y.2.len())));
    let mut out: Vec<String> = c.into_iter().map(|x| x.2).collect();
    out.extend(lite);
    if out.is_empty() {
        out = vec!["gemini-2.5-flash".into(), "gemini-flash-latest".into(), "gemini-2.0-flash".into()];
    }
    let _ = GEM_LIST.set(out.clone());
    out
}


fn gemini_one(a: &ureq::Agent, key: &str, model: &str, sys: &str, sample: &str, ask: &str, quick: bool) -> Result<ureq::Response, ureq::Error> {
    let mut body = serde_json::json!({
        "systemInstruction": {"parts": [{"text": sys}]},
        "contents": [
            {"role": "user", "parts": [{"text": "Word: paranoid"}]},
            {"role": "model", "parts": [{"text": sample}]},
            {"role": "user", "parts": [{"text": ask}]}
        ],
        "generationConfig": {"temperature": 0.3}
    });
    // Skipping the "thinking" step makes 2.5 models answer much faster.
    if quick && model.contains("2.5-flash") && !model.contains("lite") {
        body["generationConfig"]["thinkingConfig"] = serde_json::json!({"thinkingBudget": 0});
    }
    a.post(&format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"))
        .set("x-goog-api-key", key)
        .set("content-type", "application/json")
        .send_string(&body.to_string())
}

fn gemini_try(a: &ureq::Agent, key: &str, sys: &str, sample: &str, ask: &str) -> Result<ureq::Response, ureq::Error> {
    let mut order: Vec<String> = vec![];
    if let Some(g) = GEM_GOOD.lock().ok().and_then(|g| g.clone()) {
        order.push(g);
    }
    for m in gemini_models(a, key).into_iter().take(5) {
        if !order.contains(&m) {
            order.push(m);
        }
    }
    let mut first: Option<ureq::Error> = None;
    let mut last: Option<ureq::Error> = None;
    for m in &order {
        let mut r = gemini_one(a, key, m, sys, sample, ask, true);
        if let Err(ureq::Error::Status(400, _)) = &r {
            r = gemini_one(a, key, m, sys, sample, ask, false);
        }
        match r {
            Ok(resp) => {
                if let Ok(mut g) = GEM_GOOD.lock() {
                    *g = Some(m.clone());
                }
                return Ok(resp);
            }
            Err(ureq::Error::Status(code, resp)) if matches!(code, 401 | 403) => {
                return Err(ureq::Error::Status(code, resp));
            }
            Err(e @ ureq::Error::Transport(_)) => return Err(e),
            Err(ureq::Error::Status(code, resp)) => {
                if code == 503 || code == 429 || code == 500 {
                    std::thread::sleep(std::time::Duration::from_millis(1200));
                }
                let e = ureq::Error::Status(code, resp);
                if code != 404 && first.is_none() {
                    first = Some(e);
                } else {
                    last = Some(e);
                }
            }
        }
    }
    Err(first.or(last).unwrap_or_else(|| ureq::Error::Status(503, ureq::Response::new(503, "Busy", "").unwrap())))
}

/// mode "short" = the quick answer, mode "more" = the extra lessons. `on` gets every new piece of text as it arrives.
pub fn ai_answer(word: &str, line: &str, key: &str, mode: &str, on: &dyn Fn(&str)) -> Result<String, String> {
    let key = key.trim();
    if key.len() < 20 {
        return Err("The key looks too short. Copy the whole key.".into());
    }
    let word = ai_clean(word, 40);
    let line = ai_clean(line, 300);
    let more = mode == "more";
    let (sys, sample) = if more { (MORE_SYSTEM, MORE_SAMPLE) } else { (SHORT_SYSTEM, SHORT_SAMPLE) };
    let ask = if line.is_empty() || more { format!("Word: {word}") } else { format!("Word: {word}\nLyric line: {line}") };
    let claude = key.starts_with("sk-ant");
    let a = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(8))
        .timeout(std::time::Duration::from_secs(60))
        .user_agent("Pulse/0.1 (personal music player)")
        .build();
    let req = if claude {
        let body = serde_json::json!({
            "model": "claude-haiku-5-5",
            "max_tokens": 3500,
            "stream": true,
            "system": sys,
            "messages": [
                {"role": "user", "content": "Word: paranoid"},
                {"role": "assistant", "content": sample},
                {"role": "user", "content": ask}
            ]
        });
        a.post("https://api.anthropic.com/v1/messages")
            .set("x-api-key", key)
            .set("anthropic-version", "2023-06-01")
            .set("content-type", "application/json")
            .send_string(&body.to_string())
    } else {
        gemini_try(&a, key, sys, sample, &ask)
    };
    match req {
        Ok(resp) => {
            use std::io::BufRead;
            let mut all = String::new();
            for l in std::io::BufReader::new(resp.into_reader()).lines() {
                let Ok(l) = l else { break };
                let Some(d) = l.strip_prefix("data:") else { continue };
                let Ok(v) = serde_json::from_str::<Value>(d.trim()) else { continue };
                let t = ai_chunk(claude, &v);
                if !t.is_empty() {
                    all.push_str(&t);
                    on(&t);
                }
            }
            let all = all.trim().to_string();
            if all.is_empty() { Err("The AI sent an empty answer. Try again.".to_string()) } else { Ok(all) }
        }
        Err(ureq::Error::Status(code, resp)) => {
            let detail = resp.into_string().unwrap_or_default();
            let hint = match code {
                400 | 401 | 403 => "The key was not accepted. Check that you copied all of it.",
                429 => "The free limit is used up for now. Wait a minute, or until tomorrow.",
                _ => "The AI service had a problem. Try again in a moment.",
            };
            let short: String = detail.chars().take(160).collect();
            Err(format!("{hint} ({code}) [v5] {short}"))
        }
        Err(ureq::Error::Transport(_)) => Err("Can't reach the internet right now.".into()),
    }
}

#[cfg(test)]
mod ai_tests {
    use super::*;
    #[test]
    fn chunks_both_shapes() {
        let c: Value = serde_json::json!({"type":"content_block_delta","delta":{"type":"text_delta","text":" hi "}});
        assert_eq!(ai_chunk(true, &c), " hi ");
        let g: Value = serde_json::json!({"candidates":[{"content":{"parts":[{"text":"a"},{"text":"b"}]}}]});
        assert_eq!(ai_chunk(false, &g), "ab");
        assert_eq!(ai_chunk(false, &serde_json::json!({})), "");
    }
    #[test]
    fn cleans_input() {
        assert_eq!(ai_clean("  te\nase ", 40), "tease");
    }
    #[test]
    fn samples_have_the_right_parts() {
        assert!(SHORT_SAMPLE.contains("Meaning(s)") && SHORT_SAMPLE.contains("How to say it") && !SHORT_SAMPLE.contains("Word type"));
        assert!(MORE_SAMPLE.starts_with("Word type") && MORE_SAMPLE.contains("Easy way to remember") && !MORE_SAMPLE.contains("Meaning(s)"));
    }
}
