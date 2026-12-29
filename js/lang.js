'use strict';
// 言葉の切り替え。画面に文字を出す所で受け止めて、js/en.js の辞書で英語にする。ほかのファイルは日本語のまま書けばよい
//   英語にする条件：アドレスの ?lang=en、前に選んだ設定、ブラウザの言葉（日本語以外なら英語）の順
//   辞書の書き方：1行に「日本語 => 英語」。{} は変わる部分で、英語では $1、$2 と書く。辞書にない日本語は LANG.miss にたまる
const LANG = {
  key: 'game:lang', dict: new Map(), rules: [], parts: null, memo: new Map(), miss: new Set(),
  jp: /[ぁ-んァ-ヶ一-龠々]/, wide: /[ぁ-んァ-ヶ一-龠々ー、。・「」『』！？（）　]/,
  pick() {
    const save = (v) => { try { localStorage.setItem(this.key, v); } catch {} return v; }, q = new URLSearchParams(location.search).get('lang'); if (q === 'en' || q === 'ja') return save(q);
    let v = null; try { v = localStorage.getItem(this.key); } catch {} if (v === 'en' || v === 'ja') return v; return /^ja/i.test(navigator.language || 'ja') ? 'ja' : 'en';
  },
  put(text) {
    if (!this.en) return;
    for (const row of text.split('\n')) {
      const i = row.indexOf(' => '); if (i < 0) continue; const a = row.slice(0, i), b = row.slice(i + 4); this.dict.set(a.trim(), b);
      if (a.includes('{}') && a.trim() !== '{}') { const bits = a.split('{}'); this.rules.push({ n: bits.join('').length, re: new RegExp('^' + bits.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)') + '$'), to: b }); }
    }
    this.rules.sort((x, y) => y.n - x.n); this.parts = null; this.memo.clear();
  },
  // 1つの文を英語にする
  say(s) {
    if (!this.en || s === null || s === undefined) return s; s = String(s); if (!this.wide.test(s)) return s;
    let r = this.memo.get(s); if (r !== undefined) return r; r = this.work(s, 0); if (this.memo.size > 4000) this.memo.clear(); this.memo.set(s, r); if (this.jp.test(r)) this.miss.add(s); return r;
  },
  work(s, deep) {
    if (!this.wide.test(s)) return s; const head = s.match(/^\s*/)[0], tail = s.trim() ? s.match(/\s*$/)[0] : '', core = s.trim(), hit = this.dict.get(core); if (hit !== undefined) return head + hit + tail;
    if (deep < 6 && s.includes(' ・ ')) { const p = s.split(' ・ ').map((x) => this.work(x, deep + 1)); if (!p.some((x) => this.jp.test(x))) return p.join(' · '); }      // 「・」で並べた物は、1つずつ
    if (deep < 6) for (const r of this.rules) { const m = r.re.exec(s) || r.re.exec(core); if (m) return this.neat(r.to.replace(/\$(\d)(?=( (?:to|at|and|before) )?)/g, (_, k, verb) => { const x = this.work(m[k] ?? '', deep + 1); return verb && /^(“|Space$|Shift$|Click|↓ or)/.test(x) ? (x[0] === '“' ? 'tap ' : 'press ') + x : x; })); }
    if (/<[^>]+>/.test(s) && deep < 6) return this.neat(s.replace(/(^|>)([^<>]+)/g, (_, a, b) => a + this.work(b, deep + 1)));      // 印の付いた文は、間の言葉を1つずつ
    if (!this.parts) this.parts = [...this.dict].filter(([a]) => !a.includes('{}')).sort((a, b) => b[0].length - a[0].length);
    for (const [a, b] of this.parts) { if (!this.jp.test(s)) break; if (s.includes(a)) s = s.split(a).join(b); }
    return this.neat(s);
  },
  // 句読点をそろえ、文の始めを大きな文字にする
  neat(s) { return s.replace(/[ 　]*・[ 　]*/g, ' · ').replace(/！+/g, '!').replace(/？/g, '?').replace(/、/g, ', ').replace(/。/g, '. ').replace(/「/g, '“').replace(/」/g, '”').replace(/（/g, ' (').replace(/）/g, ')').replace(/：/g, ': ').replace(/　/g, ' ').replace(/(^|<\/b>\s*|[.!?] )([a-z])(?=[a-z])/g, (_, a, b) => a + b.toUpperCase()); },
  node(n) {
    if (n.nodeType === 3) { if (this.wide.test(n.data)) n.data = this.say(n.data); return; } if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName)) return;
    for (const a of ['aria-label', 'title', 'placeholder', 'data-t', 'content']) if (n.hasAttribute(a)) n.setAttribute(a, n.getAttribute(a)); for (const c of [...n.childNodes]) this.node(c);
  },
  hook() {
    const wrap = (P, k) => { const d = Object.getOwnPropertyDescriptor(P, k); Object.defineProperty(P, k, { ...d, set(v) { d.set.call(this, this.nodeName === 'STYLE' || this.nodeName === 'SCRIPT' ? v : LANG.say(v)); if (k === 'innerHTML' && / (title|aria-label)="[^"]*[ぁ-んァ-ヶ一-龠]/.test(v)) for (const c of this.children) LANG.node(c); } }); };
    wrap(Node.prototype, 'textContent'); wrap(Element.prototype, 'innerHTML'); wrap(CharacterData.prototype, 'data');
    const set = Element.prototype.setAttribute; Element.prototype.setAttribute = function (k, v) { return set.call(this, k, /^(aria-label|title|placeholder|data-t|content)$/.test(k) ? LANG.say(v) : v); };
  },
  // 物語のせりふは1文字ずつ出すので、先に全部を英語にしておく
  deep(o) { if (!this.en) return; for (const k in o) { const v = o[k]; if (typeof v === 'string') { if (this.jp.test(v)) o[k] = this.say(v); } else if (v && typeof v === 'object') this.deep(v); } },
  page() {
    if (this.en) { document.documentElement.lang = 'en'; document.title = this.say(document.title); this.node(document.querySelector('meta[name=description], meta[name="claude:search"]') || document.createElement('i')); this.node(document.body); }
    const b = document.getElementById('lang'); if (!b) return; b.replaceChildren(document.createTextNode(this.en ? '日本語' : 'English'));
    b.lang = this.en ? 'ja' : 'en'; b.addEventListener('click', () => { const v = this.en ? 'ja' : 'en'; try { localStorage.setItem(this.key, v); } catch {} const u = new URL(location.href); u.searchParams.set('lang', v); location.replace(u); });
  },
};
LANG.en = LANG.pick() === 'en'; if (LANG.en) LANG.hook();
