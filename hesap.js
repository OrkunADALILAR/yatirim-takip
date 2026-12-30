/* Hesap çekirdeği: ekrandan ve depolamadan bağımsızdır, iPad uygulamasında aynen kullanılır.
   Tarihler "YYYY-AA-GG" metnidir. Kurlar "1 birim döviz = kaç TRY" olarak tutulur. */
(function (root) {
  const DAY = 864e5;
  const toNum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;
  const toStr = n => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (d, n) => toStr(toNum(d) + n);
  const days = (a, b) => toNum(b) - toNum(a);

  /* [tür, değerleme yöntemi, varsayılan para birimi] */
  const TYPES = [
    ['Yatırım fonu', 'adet', 'TRY'], ['Yerli hisse senedi', 'adet', 'TRY'], ['Yabancı hisse senedi', 'adet', 'USD'],
    ['Vadeli TL mevduatı', 'faiz', 'TRY'], ['Vadeli döviz mevduatı', 'faiz', 'USD'], ['Vadesiz mevduat', 'nakit', 'TRY'], ['Nakit TL', 'nakit', 'TRY'], ['Nakit döviz', 'nakit', 'USD'],
    ['Tahvil / bono', 'tahvil', 'TRY'], ['BES', 'deger', 'TRY'], ['Altın / emtia', 'adet', 'TRY'], ['Kripto', 'adet', 'USD'], ['Diğer', 'deger', 'TRY']];
  const FOREIGN = ['USD', 'EUR', 'GBP', 'CHF'];
  /* Silinebilir hazır tanımlar: her para birimi için nakit, vadesiz ve vadeli */
  const starters = () => ['TRY', ...FOREIGN].flatMap(c => { const n = c === 'TRY' ? 'TL' : c, tl = c === 'TRY'; return [
    { id: 'nakit-' + c, name: n + ' nakit', type: tl ? 'Nakit TL' : 'Nakit döviz', method: 'nakit', cur: c },
    { id: 'vadesiz-' + c, name: n + ' vadesiz mevduat', type: 'Vadesiz mevduat', method: 'nakit', cur: c },
    { id: 'mevduat-' + c, name: n + ' vadeli mevduat', type: tl ? 'Vadeli TL mevduatı' : 'Vadeli döviz mevduatı', method: 'faiz', cur: c }]; });

  const empty = () => ({ v: 1, rev: 5, base: 'TRY', currencies: ['TRY', ...FOREIGN], platforms: [], instruments: starters(),
    txs: [], prices: [], values: [], fx: [], sample: false });

  /* Eski sürümlerde tutulan kayıtları güncel biçime taşır; işlemlere dokunmaz. */
  function migrate(s) {
    const rev = s.rev || 1;
    if (rev >= 5) return s;
    const tl = i => i.cur === 'TRY', deposit = i => tl(i) ? 'Vadeli TL mevduatı' : 'Vadeli döviz mevduatı';
    const type = i => ({ 'Hisse senedi': tl(i) ? 'Yerli hisse senedi' : 'Yabancı hisse senedi', 'Vadeli mevduat': deposit(i), 'TL mevduatı': deposit(i), 'Döviz mevduatı': deposit(i),
      'Döviz': 'Nakit döviz', 'Emeklilik (BES)': 'BES' })[i.type] || i.type;
    const ready = starters(), fresh = i => i.id === 'mevduat-' + i.cur && i.name === (tl(i) ? 'TL' : i.cur) + ' mevduatı' ? ready.find(x => x.id === i.id).name : i.name;
    const old = s.instruments.map(i => ({ ...i, type: type(i), name: fresh(i) }));
    const currencies = rev < 2 ? [...new Set([...s.currencies, ...FOREIGN])] : s.currencies;
    const has = new Set(old.map(i => i.name.toLocaleLowerCase('tr'))), hasTl = old.some(i => i.method === 'faiz' && tl(i));
    /* Yalnızca o sürümden sonra gelen hazır tanımlar eklenir; silinmiş olanlar geri gelmez. */
    const since = i => i.id === 'nakit-TRY' || i.id.startsWith('vadesiz-') ? 4 : i.id === 'mevduat-TRY' ? 3 : 2;
    const add = ready.filter(i => rev < since(i) && currencies.includes(i.cur) && !has.has(i.name.toLocaleLowerCase('tr')) && !(i.id === 'mevduat-TRY' && hasTl));
    const out = { ...s, rev: 5, currencies, instruments: old.concat(add) };
    /* Tahviller nominal ve kuponla hesaplanır. Nominali girilmemiş eski kayıtların değeri değişmez. */
    for (const i of out.instruments) {
      if (i.type !== 'Tahvil / bono' || (i.method !== 'deger' && i.method !== 'faiz')) continue;
      const own = out.txs.filter(t => t.ins === i.id);
      if (i.method === 'faiz') {
        if (own.some(t => t.side !== 'al')) continue;
        if (own[0] && own[0].maturity) i.mat = own[0].maturity;
        out.txs = out.txs.map(t => { if (t.ins !== i.id) return t; const { rate, tax, maturity, ...rest } = t; return rest; });
      }
      i.method = 'tahvil';
    }
    return out;
  }

  /* Adı mevduat olduğu halde başka yöntemle tanımlanmış mı? Çekimi olan kayıtlar çevrilemez. */
  const looksDeposit = name => { const n = String(name).toLocaleLowerCase('tr'); return /mevduat|vadeli hesap/.test(n) && !/vadesiz/.test(n); };
  const canBeDeposit = (s, i) => !!i && i.method !== 'faiz' && i.method !== 'nakit' && looksDeposit(i.name) && !s.txs.some(t => t.ins === i.id && t.side !== 'al');
  function toDeposit(s, id) {
    return { ...s, instruments: s.instruments.map(i => i.id === id ? { ...i, method: 'faiz', type: i.cur === 'TRY' ? 'Vadeli TL mevduatı' : 'Vadeli döviz mevduatı' } : i),
      txs: s.txs.map(t => { if (t.ins !== id) return t; const { qty, ...rest } = t; return rest; }) };
  }

  /* Listede verilen tarihte geçerli son kayıt. Aynı gün birden çoksa en son girilen geçerlidir. */
  const later = (a, b) => !a || b.date > a.date || (b.date === a.date && (b.at || 0) >= (a.at || 0)) ? b : a;
  const lastOn = (list, date) => list.reduce((m, x) => x.date <= date ? later(m, x) : m, null);

  /* TCMB döviz satış listesi: tarihe göre sıralı [{date, USD, EUR, ...}]. Kullanıcı kayıtlarından ayrı durur. */
  let official = [];
  const setOfficial = list => {
    official = (Array.isArray(list) ? list : []).filter(x => x && /^\d{4}-\d\d-\d\d$/.test(x.date)).sort((a, b) => a.date < b.date ? -1 : 1);
    return official.length;
  };
  const officialLast = () => official.length ? official[official.length - 1].date : null;
  const hasOfficial = cur => official.length > 0 && official[official.length - 1][cur] > 0;
  function officialAt(cur, date) {
    if (!hasOfficial(cur)) return null;
    let lo = 0, hi = official.length;
    while (lo < hi) { const m = (lo + hi) >> 1; official[m].date <= date ? lo = m + 1 : hi = m; }
    const x = official[Math.max(0, lo - 1)];
    return x[cur] > 0 ? { date: x.date, rate: x[cur], src: 'tcmb' } : null;
  }

  /* Yeni satırları listeye katar; bir önceki güne göre %15'ten büyük sıçrama hatalı sayılıp atlanır. */
  function mergeRates(list, rows) {
    const m = new Map(list.map(x => [x.date, x]));
    for (const x of [...rows].sort((a, b) => a.date < b.date ? -1 : 1)) {
      const prev = [...m.keys()].filter(d => d < x.date).sort().pop(), p = prev && days(prev, x.date) < 15 ? m.get(prev) : null;
      if (p && ['USD', 'EUR'].some(c => p[c] > 0 && Math.abs(x[c] / p[c] - 1) > .15)) continue;
      m.set(x.date, { ...m.get(x.date), ...x });
    }
    return [...m.values()].sort((a, b) => a.date < b.date ? -1 : 1);
  }

  /* Tarihe en yakın önceki kur. Aynı günde elle girilen kur, TCMB kurundan önce gelir. */
  function fxAt(s, cur, date) {
    if (cur === 'TRY') return { rate: 1, gap: 0 };
    const bank = officialAt(cur, date), list = s.sample && bank ? [] : s.fx.filter(x => x.cur === cur);
    if (!list.length && !bank) return null;
    const mine = lastOn(list, date);
    let hit = mine && (!bank || bank.date > date || mine.date >= bank.date) ? mine : bank;
    if (!hit || hit.date > date) hit = list.concat(bank || []).reduce((m, x) => !m || Math.abs(days(x.date, date)) < Math.abs(days(m.date, date)) ? x : m, null);
    return { rate: hit.rate, gap: Math.abs(days(hit.date, date)), date: hit.date, src: hit.src };
  }
  /* warn: eksik ya da eski kurları toplayan Map */
  function convert(s, amount, from, to, date, warn) {
    if (from === to || !amount) return amount;
    const a = fxAt(s, from, date), b = fxAt(s, to, date);
    for (const [c, r] of [[from, a], [to, b]]) if (warn && (!r || r.gap > 31)) warn.set(c, r ? 'eski' : 'yok');
    return a && b ? amount * a.rate / b.rate : 0;
  }

  /* İşlem tutarı rapor para biriminde. İşlemin kendi kuru girilmişse o kullanılır. */
  /* Açılış kaydı (t.open): amount o günkü değerdir, cost ve fx isteğe bağlı eski maliyet ile alış kurudur.
     Maliyet yalnızca "başlangıçtan beri" raporunda kullanılır (withCost); dönem ve yıllık getiri açılış değerinden başlar. */
  const size = (t, withCost) => t.side === 'al' ? (withCost && t.open && t.cost > 0 ? t.cost : t.amount) : -t.amount;
  function flowIn(s, t, base, warn, withCost) {
    const a = size(t, withCost);
    if (t.open && !withCost) return convert(s, a, t.cur, base, t.date, warn);
    const own = t.fx && !(s.sample && hasOfficial(t.cur) && /^t\d+$/.test(t.id));
    return own && t.cur !== base ? convert(s, a * t.fx, 'TRY', base, t.date, warn) : convert(s, a, t.cur, base, t.date, warn);
  }

  /* Hesapta kalan faiz dışarıya para çıkışı değildir; yalnızca bakiyeyi ve kârı artırır. */
  const stays = (s, t) => t.side === 'gelir' && (s.instruments.find(i => i.id === t.ins) || {}).method === 'nakit';

  const priceAt = (s, ins, cur, date) => {
    const implied = s.txs.filter(t => t.ins === ins && t.cur === cur && t.qty > 0)
      .map(t => ({ date: t.date, price: t.amount / t.qty, at: t.open ? 0 : -1 }));
    return lastOn(implied.concat(s.prices.filter(p => p.ins === ins && p.cur === cur)), date);
  };

  /* Vadeli mevduat: basit faiz, 365 gün, stopaj düşülmüş; vadeden sonra faiz işlemez. */
  const depositValue = (t, date) => {
    const end = t.maturity && t.maturity < date ? t.maturity : date;
    return t.amount * (1 + (t.rate || 0) / 100 * Math.max(0, days(t.date, end)) / 365 * (1 - (t.tax || 0) / 100));
  };

  /* Tahvil gibi görünen ama başka yöntemle tanımlanmış enstrüman; satışı olan kayıtlar çevrilemez. */
  const looksBond = i => i.type === 'Tahvil / bono' || /tahvil|bono|eurobond/.test(String(i.name).toLocaleLowerCase('tr')) || /^(TR[TBDSP]|XS|US)[A-Z0-9]{5,}/i.test(i.code || i.name);
  const canBeBond = (s, i) => !!i && !['tahvil', 'nakit'].includes(i.method) && looksBond(i) && !s.txs.some(t => t.ins === i.id && t.side === 'sat');
  const toBond = (s, id) => ({ ...s, instruments: s.instruments.map(i => i.id === id ? { ...i, method: 'tahvil', type: 'Tahvil / bono', mat: i.mat || (s.txs.find(t => t.ins === id && t.maturity) || {}).maturity || '' } : i),
    txs: s.txs.map(t => { if (t.ins !== id) return t; const { qty, rate, tax, maturity, ...rest } = t; return rest; }) });

  /* ---- Tahvil ----
     Koşullar enstrümandadır: mat vade sonu, freq kupon aralığı ('0' kuponsuz, 12/6/3 ay, '182'/'91' gün), cpn yıllık %, ctax stopaj %.
     İşlemlerde nominal tutulur. Değer, ödenen tutardan bulunan iç verimle bugüne taşınır. */
  const PER_YEAR = { 12: 1, 6: 2, 3: 4, 182: 2, 91: 4 };
  function backMonths(d, m) {
    const y = +d.slice(0, 4), k = +d.slice(5, 7) - 1 - m, day = +d.slice(8, 10);
    const first = Date.UTC(y, k, 1), last = new Date(Date.UTC(y, k + 1, 0)).getUTCDate();
    return toStr(first / DAY + Math.min(day, last) - 1);
  }
  /* after < tarih <= vade olan kupon günleri, eskiden yeniye */
  function couponDates(b, after) {
    const f = +b.freq, out = [];
    if (!PER_YEAR[f] || !(b.cpn > 0) || !b.mat) return out;
    for (let k = 0; k < 400; k++) {
      const d = f > 12 ? addDays(b.mat, -f * k) : backMonths(b.mat, f * k);
      if (d <= after) break;
      out.unshift(d);
    }
    return out;
  }
  const couponRate = b => PER_YEAR[+b.freq] && b.cpn > 0 ? b.cpn / 100 / PER_YEAR[+b.freq] * (1 - (b.ctax || 0) / 100) : 0;
  /* 1 birim nominalin d günündeki değeri, y yıllık bileşik verimle */
  function bondPV(b, y, d) {
    if (d >= b.mat) return 1;
    const c = couponRate(b);
    return couponDates(b, d).reduce((v, x) => v + c / Math.pow(1 + y, days(d, x) / 365), 1 / Math.pow(1 + y, days(d, b.mat) / 365));
  }
  /* price: 1 birim nominal için ödenen tutar */
  function bondYield(b, price, d) {
    if (d >= b.mat || !(price > 0)) return 0;
    let lo = -0.95, hi = 20;
    for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; bondPV(b, m, d) > price ? lo = m : hi = m; }
    return (lo + hi) / 2;
  }
  const bondReady = (b, p) => !!b && b.method === 'tahvil' && !!b.mat && p.txs.every(t => t.side === 'gelir' || t.nominal > 0);
  function bondAt(s, p, b, date) {
    const mark = lastOn(s.values.filter(v => v.ins === p.ins && v.plat === p.plat && v.cur === p.cur), date);
    const ev = p.txs.filter(t => t.date <= date && t.side !== 'gelir').concat(mark ? { side: 'mark', ...mark } : [])
      .sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : (x.at || 0) - (y.at || 0));
    let lots = [];
    const held = () => lots.reduce((v, l) => v + l.n, 0);
    for (const t of ev) {
      if (t.side === 'al') lots.push({ n: t.nominal, y: bondYield(b, t.amount / t.nominal, t.date) });
      else if (t.side === 'sat') { const h = held(), k = h > 0 ? Math.max(0, 1 - t.nominal / h) : 0; lots.forEach(l => l.n *= k); }
      else { const h = held(); if (h > 0 && t.value > 0) lots = [{ n: h, y: bondYield(b, t.value / h, t.date) }]; }
    }
    const nominal = held() < 1e-6 ? 0 : held(), value = nominal ? lots.reduce((v, l) => v + l.n * bondPV(b, l.y, date), 0) : 0;
    return { value, qty: 0, nominal, mark, bond: true };
  }
  /* Vadesi gelen kuponlar. Aynı kupon 10 gün içinde Gelir olarak elle girilmişse hesaplanan sayılmaz. */
  function coupons(s, p, to) {
    const b = s.instruments.find(i => i.id === p.ins);
    if (!bondReady(b, p)) return [];
    const buys = p.txs.filter(t => t.side === 'al'); if (!buys.length) return [];
    const first = buys.reduce((m, t) => t.date < m ? t.date : m, buys[0].date), used = new Set(), out = [];
    for (const d of couponDates(b, first)) {
      if (d > to) break;
      const n = p.txs.reduce((v, t) => t.date < d && t.side !== 'gelir' ? v + (t.side === 'al' ? t.nominal : -t.nominal) : v, 0);
      if (n < 1e-6) continue;
      const own = p.txs.find(t => t.side === 'gelir' && !used.has(t.id) && t.date <= to && Math.abs(days(d, t.date)) <= 10);
      if (own) { used.add(own.id); continue; }
      out.push({ date: d, side: 'gelir', amount: n * couponRate(b), ins: p.ins, plat: p.plat, cur: p.cur, auto: true });
    }
    return out;
  }
  const events = (s, p, to) => p.txs.filter(t => t.date <= to).concat(coupons(s, p, to));

  /* Elde tutulan tahviller: sıradaki kupon, vade ve alış fiyatına göre yıllık verim */
  function openBonds(s, date) {
    return positions(s).map(p => {
      const b = s.instruments.find(i => i.id === p.ins); if (!bondReady(b, p)) return null;
      const v = bondAt(s, p, b, date); if (!v.nominal) return null;
      const next = couponDates(b, date)[0];
      return { ...p, ...v, mat: b.mat, next, coupon: next ? v.nominal * couponRate(b) : 0,
        yield: date < b.mat ? bondYield(b, v.value / v.nominal, date) * 100 : null };
    }).filter(Boolean).sort((a, b) => a.mat < b.mat ? -1 : 1);
  }

  const keyOf = t => t.ins + '|' + t.plat + '|' + t.cur;
  function positions(s) {
    const m = new Map();
    for (const t of s.txs) {
      const k = keyOf(t);
      if (!m.has(k)) m.set(k, { key: k, ins: t.ins, plat: t.plat, cur: t.cur, txs: [] });
      m.get(k).txs.push(t);
    }
    return [...m.values()];
  }

  /* Bir pozisyonun verilen tarihteki değeri (kendi para biriminde) */
  function valueAt(s, p, date) {
    const b = s.instruments.find(i => i.id === p.ins), method = (b || {}).method;
    const txs = p.txs.filter(t => t.date <= date);
    if (!txs.length) return { value: 0, qty: 0 };
    if (method === 'adet') {
      let qty = txs.reduce((q, t) => q + (t.side === 'al' ? 1 : t.side === 'sat' ? -1 : 0) * (t.qty || 0), 0);
      if (qty < 1e-6) qty = 0;
      const pr = qty ? priceAt(s, p.ins, p.cur, date) : null;
      return { value: qty * (pr ? pr.price : 0), qty, price: pr, missing: !!pr && pr.at === -1 };
    }
    if (method === 'faiz') {
      const closed = new Set(txs.filter(t => t.side === 'sat').map(t => t.lot));
      return { value: txs.reduce((v, t) => t.side === 'al' && !closed.has(t.id) ? v + depositValue(t, date) : v, 0), qty: 0 };
    }
    if (method === 'tahvil' && bondReady(b, p)) return bondAt(s, p, b, date);
    if (method === 'nakit') return { value: Math.max(0, txs.reduce((v, t) => v + (t.side === 'sat' ? -t.amount : t.amount), 0)), qty: 0 };
    const mark = lastOn(s.values.filter(v => v.ins === p.ins && v.plat === p.plat && v.cur === p.cur), date);
    const after = mark ? txs.filter(t => t.date > mark.date || (t.date === mark.date && (t.at || 0) > (mark.at || 0))) : txs;
    const net = after.filter(t => t.side !== 'gelir').reduce((v, t) => v + (t.side === 'al' ? t.amount : -t.amount), 0);
    const value = Math.max(0, (mark ? mark.value : 0) + net);
    return { value, qty: 0, mark, noTerms: method === 'tahvil' && value > 0, missing: method !== 'tahvil' && !mark && value > 0 && !txs.some(t => t.open) };
  }

  /* Yüzde getiri = kâr / dönem içinde bağlı kalan en yüksek net sermaye.
     Böylece vadesi dolup yenilenen mevduat sermayeyi şişirmez. */
  function summarise(items) {
    const r = { v0: 0, v1: 0, buys: 0, sells: 0, income: 0 }, byDay = new Map();
    for (const it of items) {
      r.v0 += it.v0; r.v1 += it.v1;
      for (const f of it.flows) {
        if (f.i) r.income -= f.a; else if (f.a > 0) r.buys += f.a; else r.sells -= f.a;
        byDay.set(f.d, (byDay.get(f.d) || 0) + f.a);
      }
    }
    let run = r.v0, peak = r.v0;
    for (const d of [...byDay.keys()].sort()) { run += byDay.get(d); peak = Math.max(peak, run); }
    r.invested = r.buys - r.sells - r.income;
    r.profit = r.v1 - r.v0 - r.invested;
    r.capital = peak;
    r.pct = peak > 0 ? r.profit / peak * 100 : null;
    r.flows = byDay;
    return r;
  }

  function report(s, { from, to, base, plat }) {
    const warn = new Map(), items = [];
    for (const p of positions(s)) {
      if (plat && p.plat !== plat) continue;
      const a = from ? valueAt(s, p, from).value : 0, b = valueAt(s, p, to);
      const inside = events(s, p, to).filter(t => (!from || t.date > from));
      if (!a && !inside.length) continue;
      const cv = (x, d) => convert(s, x, p.cur, base, d, warn);
      const moved = inside.filter(t => !stays(s, t));
      items.push({ ...p, now: b, native: summarise([{ v0: a, v1: b.value, flows: moved.map(t => ({ d: t.date, a: size(t, !from), i: t.side === 'gelir' })) }]),
        v0: from ? cv(a, from) : 0, v1: cv(b.value, to), flows: moved.map(t => ({ d: t.date, a: flowIn(s, t, base, warn, !from), i: t.side === 'gelir' })),
        market: moved.map(t => ({ d: t.date, a: flowIn(s, t, base) })) });
    }
    return { items, total: summarise(items), perf: summarise(items.map(i => ({ ...i, flows: i.market }))), warn };
  }

  /* Yıllık iç verim oranı (para ağırlıklı). 90 günden kısa sürede yanıltıcı olduğu için boş döner. */
  function xirr(total, from, to) {
    const list = [...total.flows].map(([d, a]) => [d, -a]);
    if (from && total.v0) list.push([from, -total.v0]);
    list.push([to, total.v1]);
    const used = list.filter(x => x[1]);
    if (!used.some(x => x[1] < 0) || !used.some(x => x[1] > 0)) return null;
    const t0 = used.reduce((m, x) => x[0] < m ? x[0] : m, to);
    if (days(t0, to) < 90) return null;
    const f = r => used.reduce((v, [d, a]) => v + a / Math.pow(1 + r, days(t0, d) / 365), 0);
    let lo = -0.99, hi = 100;
    if (f(lo) * f(hi) > 0) return null;
    for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; f(lo) * f(m) <= 0 ? hi = m : lo = m; }
    return (lo + hi) / 2 * 100;
  }

  function series(s, { from, to, base, plat }) {
    const ps = positions(s).filter(p => !plat || p.plat === plat);
    const first = ps.flatMap(p => p.txs).reduce((m, t) => !m || t.date < m ? t.date : m, null);
    if (!first || first > to) return [];
    const start = from && from > first ? from : first, span = days(start, to), out = new Set([start, to]);
    if (span <= 100) for (let d = 7; d < span; d += 7) out.add(addDays(start, d));
    else for (let y = +start.slice(0, 4), m = +start.slice(5, 7); ; m++) {
      const d = toStr(Date.UTC(y, m, 0) / DAY);
      if (d >= to) break;
      if (d > start) out.add(d);
    }
    const flows = ps.flatMap(p => events(s, p, to).filter(t => !stays(s, t))
      .map(t => ({ d: t.date, a: flowIn(s, t, base, null, !from) })));
    const val = d => ps.reduce((v, p) => v + convert(s, valueAt(s, p, d).value, p.cur, base, d), 0);
    const base0 = from && from >= first ? val(from) : 0;
    return [...out].sort().map(d => ({ d, value: val(d),
      invested: base0 + flows.reduce((v, f) => f.d <= d && (!from || f.d > from) ? v + f.a : v, 0) }));
  }

  /* Defterin tutarlılığı: eldekinden çok satış, sahipsiz ya da çift mevduat çekimi. Sorun yoksa null. */
  function validate(s) {
    for (const p of positions(s)) {
      const ins = s.instruments.find(i => i.id === p.ins) || { name: '?' };
      const bond = bondReady(ins, p);
      if (ins.method === 'adet' || ins.method === 'nakit' || bond) {
        const cash = ins.method === 'nakit';
        let q = 0;
        for (const t of p.txs.filter(t => cash || t.side !== 'gelir').sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.side < b.side ? -1 : 1)) {
          q += (t.side === 'sat' ? -1 : 1) * (cash ? t.amount : bond ? t.nominal : t.qty);
          if (q < -1e-6 * (bond ? 1e3 : 1)) return { code: ins.method, cur: p.cur, ins: ins.name, date: t.date, short: -q };
        }
      }
      if (ins.method === 'faiz') {
        const seen = new Set();
        for (const t of p.txs.filter(t => t.side === 'sat')) {
          const lot = p.txs.find(x => x.id === t.lot && x.side === 'al');
          if (!lot) return { code: 'lot', ins: ins.name, date: t.date };
          if (seen.has(t.lot)) return { code: 'cift', ins: ins.name, date: t.date };
          if (t.date < lot.date) return { code: 'tarih', ins: ins.name, date: t.date };
          seen.add(t.lot);
        }
      }
    }
    return null;
  }

  const openDeposits = (s, date) => {
    const closed = new Set(s.txs.filter(t => t.side === 'sat' && t.lot && t.date <= date).map(t => t.lot));
    return s.txs.filter(t => t.side === 'al' && t.maturity && t.date <= date && !closed.has(t.id))
      .sort((a, b) => a.maturity < b.maturity ? -1 : 1);
  };

  /* "1.250.000,50", "12.5" ve "1.500" yazımlarını okur. Geçersizse NaN. */
  function parseNum(x) {
    let t = String(x).replace(/[\s\u00a0₺$€%]/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    return /^\d*\.?\d+$|^\d+\.$/.test(t) ? parseFloat(t) : NaN;
  }

  /* today yerel tarihtir; örnekler her zaman yakın geçmişe düşer. Fiyat ve kurlar uydurmadır. */
  function sample(today) {
    const s = empty(), ago = n => addDays(today, -n);
    s.sample = true;
    s.platforms = [['p1', 'Örnek Banka'], ['p2', 'Örnek Yatırım'], ['p3', 'Örnek Portföy']].map(([id, name]) => ({ id, name }));
    s.instruments = s.instruments.concat([['i1', 'Para piyasası fonu', 0], ['i2', 'Örnek hisse A', 1, 'AAAA'], ['i6', 'Örnek hisse B', 2, 'BBBB'], 
      ['i4', 'Gram altın', 10], ['i5', 'Devlet tahvili', 8, 'ORNEK-TAHVIL'], ['i7', 'Emeklilik planı', 9]]
      .map(([id, name, t, code]) => ({ id, name, type: TYPES[t][0], method: TYPES[t][1], cur: TYPES[t][2], ...(code ? { code } : {}) })));
    const T = (id, d, side, ins, plat, amount, cur, more) => s.txs.push({ id, date: ago(d), side, ins, plat, amount, cur, note: '', at: 1000 - d, ...more });
    T('t1', 330, 'al', 'i1', 'p3', 150000, 'TRY', { qty: 60000 });
    T('t2', 290, 'al', 'i2', 'p2', 120000, 'TRY', { qty: 24000 });
    T('t3', 250, 'al', 'mevduat-TRY', 'p1', 200000, 'TRY', { rate: 38, tax: 15, maturity: ago(158) });
    Object.assign(s.instruments.find(i => i.id === 'i5'), { mat: addDays(today, 336), freq: '182', cpn: 36 });
    T('t4', 210, 'al', 'i5', 'p2', 98500, 'TRY', { nominal: 100000 });
    T('t9', 200, 'al', 'i6', 'p2', 2400, 'USD', { qty: 20, fx: 42.1 });
    T('t10', 180, 'al', 'nakit-EUR', 'p1', 1500, 'EUR', { fx: 48.6 });
    T('t11', 90, 'al', 'mevduat-USD', 'p1', 3000, 'USD', { rate: 3, tax: 25, maturity: addDays(today, 40), fx: 44.1 });
    T('t14', 70, 'al', 'vadesiz-TRY', 'p1', 40000, 'TRY');
    T('t13', 45, 'gelir', 'i2', 'p2', 4800, 'TRY');
    T('t12', 170, 'al', 'i7', 'p3', 60000, 'TRY');
    T('t5', 158, 'sat', 'mevduat-TRY', 'p1', 216281, 'TRY', { lot: 't3' });
    T('t6', 150, 'al', 'mevduat-TRY', 'p1', 216000, 'TRY', { rate: 36, tax: 15, maturity: addDays(today, 12) });
    T('t7', 120, 'al', 'i4', 'p1', 90000, 'TRY', { qty: 15 });
    T('t8', 60, 'sat', 'i2', 'p2', 45000, 'TRY', { qty: 8000 });
    const series = (ins, list) => list.forEach(([d, price]) => s.prices.push({ ins, cur: 'TRY', date: ago(d), price, at: 1 }));
    series('i1', [[240, 2.71], [150, 2.95], [60, 3.19], [2, 3.36]]);
    series('i2', [[240, 5.3], [180, 4.7], [100, 5.45], [2, 5.32]]);
    series('i4', [[60, 6350], [2, 6720]]);
    s.prices.push({ ins: 'i6', cur: 'USD', date: ago(2), price: 131, at: 1 });
    s.values = [['i7', 'p3', 2, 71500]].map(([ins, plat, d, value]) => ({ ins, plat, cur: 'TRY', date: ago(d), value, at: 1 }));
    [[330, 40, 45], [240, 41.5, 47], [210, 42, 48], [120, 43.6, 50], [60, 44.5, 51.5], [20, 45, 52], [2, 45.3, 52.4]]
      .forEach(([d, u, e]) => s.fx.push({ cur: 'USD', date: ago(d), rate: u, at: 1 }, { cur: 'EUR', date: ago(d), rate: e, at: 1 }));
    return s;
  }

  const api = { TYPES, mergeRates, setOfficial, officialLast, hasOfficial, empty, migrate, looksDeposit, canBeDeposit, toDeposit, canBeBond, toBond, couponDates, couponRate, bondPV, bondYield, coupons, openBonds, sample, addDays, days, fxAt, convert, priceAt, depositValue, positions, valueAt, summarise,
    report, xirr, series, validate, openDeposits, parseNum, lastOn };
  if (typeof module !== 'undefined') module.exports = api; else root.Hesap = api;
})(this);
