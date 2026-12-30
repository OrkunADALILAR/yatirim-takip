if (!window.YATIRIM_KURULUM) {
const H = Hesap, $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nf = (x, max = 2, min = 0) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: max, minimumFractionDigits: min }).format(x);
const SYM = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };
const money = (x, c, dec = 0) => { const v = nf(Math.abs(x), dec, dec), neg = x < 0 && /[1-9]/.test(v); return (neg ? '−' : '') + (SYM[c] ? SYM[c] + v : v + ' ' + esc(c)); };
const signed = (x, c) => (/[1-9]/.test(nf(Math.abs(x), 0)) && x > 0 ? '+' : '') + money(x, c);
const pct = x => x == null ? '–' : (x < 0 && /[1-9]/.test(nf(-x, 1)) ? '−' : '') + '%' + nf(Math.abs(x), 1, 1);
const tone = x => Math.abs(x) < .5 ? '' : x > 0 ? 'up' : 'down';
const dt = d => !d ? 'girilmemiş' : d.split('-').reverse().join('.');

/* Ana ekrana eklenen uygulama sürümünde uygulama.js bu bayrağı koyar; deneme sayfasında yoktur. */
const APP = !!window.YATIRIM_APP;
/* Depolama tek yerde. Okunamayan kayıt üzerine yazılmadan önce ayrı bir anahtara kopyalanır. */
const store = {
  key: 'yatirim-takip',
  load() { try { return JSON.parse(localStorage.getItem(this.key)); } catch { return null; } },
  rescue() { try { const raw = localStorage.getItem(this.key); if (raw) localStorage.setItem(this.key + '-bozuk', raw); return !!raw; } catch { return false; } },
  save(s) { try { localStorage.setItem(this.key, JSON.stringify(s)); return true; } catch { return false; } }
};
const BACKUP = 'yatirim-takip-yedek';
const lastBackup = () => { try { return localStorage.getItem(BACKUP); } catch { return null; } };
const backupDue = () => { if (!APP || S.txs.length < 3) return false; const l = lastBackup(); return !l || H.days(l, today()) >= 14; };
const valid = s => s && s.v === 1 && ['currencies', 'platforms', 'instruments', 'txs', 'prices', 'values', 'fx'].every(k => Array.isArray(s[k])) &&
  s.txs.every(t => /^\d{4}-\d\d-\d\d$/.test(t.date) && t.amount > 0 && s.instruments.some(i => i.id === t.ins) && s.platforms.some(p => p.id === t.plat)) &&
  s.currencies.every(c => /^[A-Z]{3}$/.test(c)) && s.fx.every(f => f.rate > 0);

const saved = store.load();
/* Kullanıcı bir şey eklemediyse eski örnekler yenisiyle değişir. */
const onlySample = s => s.sample && (s.rev || 1) < 5 && s.txs.every(t => /^t\d+$/.test(t.id)) && s.platforms.every(p => /^p\d$/.test(p.id)) && s.instruments.every(i => /^(i\d$|nakit-|mevduat-|vadesiz-)/.test(i.id));
const SIDE = { al: 'Alım', sat: 'Satım', gelir: 'Gelir', acilis: 'Açılış' }, CASH = { al: 'Para girişi', sat: 'Para çıkışı', gelir: 'Faiz', acilis: 'Açılış' };
let S = valid(saved) && !onlySample(saved) ? H.migrate(saved) : APP ? H.empty() : H.sample(today());
const rescued = !valid(saved) && store.rescue();
let saveOk = store.save(S);
let ui = { tab: 'ozet', period: 'all', plat: '', dim: 'ins', q: '', side: '' }, draft = null, chartData = [], downloads = null;

const label = i => i.code && i.code !== i.name ? `${i.name} (${i.code})` : i.name;
const ins = id => { const i = S.instruments.find(i => i.id === id); return i ? { ...i, name: label(i) } : { name: '?', type: '?' }; };
const sideOf = t => (ins(t.ins).method === 'nakit' ? CASH : SIDE)[t.open ? 'acilis' : t.side];
const plat = id => S.platforms.find(p => p.id === id) || { name: '?' };
const clone = () => JSON.parse(JSON.stringify(S));
const opts = (list, sel, first) => (first == null ? '' : `<option value="">${first}</option>`) + list.map(([v, n]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
const byName = l => [...l].sort((a, b) => a.name.localeCompare(b.name, 'tr'));

let toastTimer, waiting = null; /* tanım eklenirken bekleyen işlem taslağı */
function resume(kind, x) {
  draft = waiting; waiting = null;
  if (x && kind === 'instruments') { draft.ins = x.id; draft.cur = x.cur; draft.lot = ''; loadTerms(draft); } else if (x) draft.plat = x.id;
  drawTx();
}
function toast(msg, undo) {
  $('toast').innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-do="undo">Geri al</button>' : ''}`;
  $('toast').hidden = false; $('toast').undo = undo;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 7000);
}
function commit(next, msg) { const prev = S; S = next; saveOk = store.save(S); render(); toast(msg, prev); }

/* ---------- Özet ---------- */
const DIMS = [['ins', 'Enstrüman'], ['type', 'Tür'], ['plat', 'Platform'], ['cur', 'Para birimi']];
function periodFrom() {
  const t = today();
  return ui.period === 'year' ? `${+t.slice(0, 4) - 1}-12-31` : ui.period === '12' ? H.addDays(t, -365) : ui.period === '3' ? H.addDays(t, -91) : ui.period === '1' ? H.addDays(t, -30) : null;
}
const setupHtml = () => (APP ? '<div class="note"><span>Deneme sayfasında kayıtlarınız varsa orada “Tanımlar” ekranından “Yedeği kopyala”ya dokunun, sonra bu düğmeyle buraya yapıştırın.</span><button class="link" data-do="restore">Yedekten yükle</button></div>' : '') + (!S.platforms.length
  ? `<div class="empty"><h2>Önce listelerinizi tanımlayın</h2><p>Kullandığınız platformları ve yatırım enstrümanlarını bir kez ekleyin. İşlem girerken bunları listeden seçeceksiniz.</p><button class="go" data-do="goto-tanim">Tanımlara git</button></div>`
  : `<div class="empty"><h2>Bugünkü mevcutlarınızla başlayın</h2><p>Hisse, fon, altın, BES ve nakit için bugünkü miktar ya da değeri açılış olarak girin. Vadeli mevduat ve tahvilleri gerçek alış tarihleriyle “İşlem ekle”den girebilirsiniz.</p><button class="go" data-do="open">Açılış değeri gir</button> <button class="ln" data-do="new">İşlem ekle</button></div>`);

/* Pasta: enstrüman kırılımında MERGED türleri tek dilimdir. En çok 7 dilim adlı, kalanı "Diğerleri".
   Renk varlığa aittir: platform süzülünce aynı enstrüman aynı rengi korur. */
const MERGED = { 'BES': 'BES (toplam)', 'Yabancı hisse senedi': 'Yabancı hisseler (toplam)' };
function slices(items) {
  const m = new Map();
  for (const p of items) {
    const i = ins(p.ins), one = MERGED[i.type];
    const [k, n] = ui.dim === 'plat' ? [p.plat, plat(p.plat).name] : ui.dim === 'cur' ? [p.cur, p.cur] : ui.dim === 'type' || one ? ['t:' + i.type, one && ui.dim === 'ins' ? one : i.type] : [p.ins, i.name];
    if (!m.has(k)) m.set(k, { k, n, v: 0 }); m.get(k).v += p.v1;
  }
  return [...m.values()].filter(x => x.v > 0).sort((a, b) => b.v - a.v);
}
function pieHtml(R, arg) {
  const list = slices(R.items), sum = list.reduce((a, x) => a + x.v, 0); if (!sum) return '';
  /* Birleştirilen türler payı küçük olsa da kendi diliminde kalır */
  const top = l => { if (l.length <= 8) return l;
    const must = l.filter(x => Object.keys(MERGED).some(t => x.k === 't:' + t)), keep = new Set([...must, ...l.filter(x => !must.includes(x))].slice(0, 7));
    return l.filter(x => keep.has(x)); };
  const all = ui.plat ? slices(H.report(S, { ...arg, plat: '' }).items) : list, named = top(list), rest = list.filter(x => !named.includes(x));
  const color = new Map(); top(all).forEach((x, i) => named.some(y => y.k === x.k) && color.set(x.k, i + 1));
  const free = [1, 2, 3, 4, 5, 6, 7, 8].filter(i => ![...color.values()].includes(i)); named.forEach(x => color.has(x.k) || color.set(x.k, free.shift()));
  const show = named.map(x => ({ ...x, c: `var(--c${color.get(x.k)})` })).concat(rest.length ? { n: `Diğerleri (${rest.length})`, v: rest.reduce((a, x) => a + x.v, 0), c: 'var(--soft)' } : []);
  let at = 0; const pt = (f, r) => [120 + r * Math.sin(f * 2 * Math.PI), 120 - r * Math.cos(f * 2 * Math.PI)].map(x => x.toFixed(2)).join(' ');
  const arcs = show.map((x, i) => { const f = x.v / sum, a = at, b = at += f;
    const shape = show.length === 1 ? `<circle cx="120" cy="120" r="92" fill="${x.c}" data-s="${i}"/>` : `<path d="M120 120L${pt(a, 92)}A92 92 0 ${f > .5 ? 1 : 0} 1 ${pt(b, 92)}Z" fill="${x.c}" stroke="var(--land)" stroke-width="2" stroke-linejoin="round" data-s="${i}"/>`;
    const [lx, ly] = pt((a + b) / 2, 106).split(' ');
    return shape + (f >= .05 && show.length > 1 ? `<text x="${lx}" y="${+ly + 4}" text-anchor="middle">%${nf(f * 100, 0)}</text>` : ''); }).join('');
  return `<div class="pie"><svg viewBox="0 0 240 240" role="img" aria-label="Portföy dağılımı: ${show.map(x => esc(x.n) + ' ' + pct(x.v / sum * 100)).join(', ')}">${arcs}</svg>
  <ul>${show.map((x, i) => `<li data-s="${i}"><i style="background:${x.c}"></i><span>${esc(x.n)}</span><b>${pct(x.v / sum * 100)}</b><em>${money(x.v, S.base)}</em></li>`).join('')}</ul></div>`;
}
function pickSlice(e) {
  const box = document.querySelector('.pie'); if (!box) return;
  const x = e.target.closest && e.target.closest('.pie [data-s]'), s = x ? x.dataset.s : null;
  if (box.dataset.on === (s ?? '')) return; box.dataset.on = s ?? '';
  box.querySelectorAll('[data-s]').forEach(el => el.classList.toggle('dim', s != null && el.dataset.s !== s));
}
function ozet() {
  if (!S.txs.length) return `<section class="band">${setupHtml()}</section>`;
  const from = periodFrom(), to = today(), base = S.base, arg = { from, to, base, plat: ui.plat };
  const R = H.report(S, arg), T = R.total, year = H.xirr(R.perf, from, to);
  chartData = H.series(S, arg);
  const missing = [...new Set(R.items.filter(p => p.now.missing).map(p => ins(p.ins).name))];
  const w = k => [...R.warn].filter(x => x[1] === k).map(x => x[0]).join(', ');
  const used = APP && !S.sample ? [...new Set(S.txs.map(t => t.cur))].filter(c => c !== 'TRY').map(c => [c, H.fxAt(S, c, today())]).filter(([, x]) => x && x.gap > 7 && x.gap <= 31) : [];
  const notes = [used.length && `${used.map(([c]) => c).join(', ')} kuru en son ${dt(used.map(([, x]) => x.date).sort()[0])} tarihli. Yeni kuru elle yazabilirsiniz.`,
    w('yok') && `${w('yok')} için kur girilmemiş; bu tutarlar toplama katılmıyor.`,
    w('eski') && `${w('eski')} için bazı tarihlerde kur yok; en yakın tarihli kur kullanıldı.`,
    missing.length && `Güncel değeri girilmemiş: ${missing.join(', ')}. Bunlar alış değerinden gösteriliyor.`].filter(Boolean);
  const noTerm = S.txs.filter(t => t.side === 'al' && ins(t.ins).method === 'faiz' && !t.maturity);
  const noBond = R.items.filter(p => p.now.noTerms).map(p => S.txs.find(t => t.ins === p.ins && t.plat === p.plat && t.side === 'al' && !t.of && !(t.nominal > 0)) || p.txs[0]);
  const bonds = H.openBonds(S, to).filter(p => !ui.plat || p.plat === ui.plat);
  const groups = new Map();
  for (const p of R.items) {
    const [k, n, sub] = ui.dim === 'ins' ? [p.ins, ins(p.ins).name, ins(p.ins).type] : ui.dim === 'plat' ? [p.plat, plat(p.plat).name] : ui.dim === 'cur' ? [p.cur, p.cur] : [ins(p.ins).type, ins(p.ins).type];
    if (!groups.has(k)) groups.set(k, { n, sub, items: [] }); groups.get(k).items.push(p);
  }
  const rows = [...groups.values()].map(g => ({ ...g, ...H.summarise(g.items) })).sort((a, b) => b.v1 - a.v1);
  const max = Math.max(1, ...rows.map(r => r.v1)), share = r => T.v1 > 0 ? pct(r.v1 / T.v1 * 100) : '–';
  const dep = H.openDeposits(S, to).filter(t => !ui.plat || t.plat === ui.plat);
  const pos = [...R.items].sort((a, b) => b.v1 - a.v1);
  return `<div class="sea"><div class="band"><div class="filters">
    <label>Dönem<select id="f-period">${opts([['all', 'Başlangıçtan beri'], ['year', 'Bu yıl'], ['12', 'Son 12 ay'], ['3', 'Son 3 ay'], ['1', 'Son 1 ay']], ui.period)}</select></label>
    <label>Platform<select id="f-plat">${opts(byName(S.platforms).map(p => [p.id, p.name]), ui.plat, 'Tümü')}</select></label>
    <label>Rapor para birimi<select id="f-base">${opts(S.currencies.map(c => [c, c]), base)}</select></label></div>
  <div class="hero"><div><div>Portföy değeri</div><h1>${money(T.v1, base)}</h1><dl>
    <div><dt>Kâr / zarar</dt><dd class="${tone(T.profit)}">${signed(T.profit, base)}</dd></div>
    <div><dt>Getiri</dt><dd class="${tone(T.profit)}">${pct(T.pct)}</dd></div>
    <div><dt>Yıllık getiri</dt><dd>${year == null ? '–' : pct(year)}</dd></div>
    <div><dt>${from ? 'Dönemde net yatırılan' : 'Net yatırılan'}</dt><dd>${money(T.invested, base)}</dd></div>${T.income ? `<div><dt>Temettü ve kupon (kâra dahil)</dt><dd>${money(T.income, base)}</dd></div>` : ''}</dl></div>
  <div><div class="key"><span><i></i>Portföy değeri</span><span><i class="n"></i>${from ? 'Dönem başı değer + net yatırılan' : 'Net yatırılan'}</span></div><div id="chart"></div></div></div></div></div>
  <section class="band">${backupDue() ? `<div class="note"><span>${lastBackup() ? 'Son yedeğin üzerinden ' + H.days(lastBackup(), today()) + ' gün geçti.' : 'Kayıtlarınızın henüz yedeği yok.'} Kayıtlar yalnızca bu cihazda duruyor.</span><button class="link" data-do="backup">Yedek al</button></div>` : ''}${notes.map(n => `<div class="note"><span>${esc(n)}</span><button class="link" data-do="goto-guncel">Güncelle</button></div>`).join('')}
  ${noTerm.map(t => `<div class="note"><span>${esc(ins(t.ins).name)}, ${dt(t.date)}: faiz ve vade girilmemiş, faiz hesaplanmıyor.</span><button class="link" data-edit="${esc(t.id)}">Vadeyi gir</button></div>`).join('')}
  ${noBond.map(t => `<div class="note"><span>${esc(ins(t.ins).name)}: nominal ve kupon bilgisi girilmemiş, faiz hesaplanmıyor.</span><button class="link" data-edit="${esc(t.id)}">Bilgileri gir</button></div>`).join('')}
  <div class="top"><h2>Dağılım ve kârlılık</h2><div class="seg">${DIMS.map(([k, n]) => `<button data-dim="${k}" aria-pressed="${k === ui.dim}">${n}</button>`).join('')}</div></div>
  ${pieHtml(R, arg)}
  <table class="dist"><thead><tr><th>${DIMS.find(d => d[0] === ui.dim)[1]}</th><th class="barw"></th><th class="r">Pay</th><th class="r">Değer</th><th class="r">Kâr / zarar</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.n)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</td><td class="barw"><div class="bar" style="width:${r.v1 / max * 100}%"></div></td><td class="r">${share(r)}</td><td class="r">${money(r.v1, base)}</td><td class="r ${tone(r.profit)}">${signed(r.profit, base)}<small>${pct(r.pct)}</small></td></tr>`).join('')}</tbody></table></section>
  ${dep.length ? `<section class="band"><h2>Açık vadeli mevduatlar</h2><table class="stack"><thead><tr><th>Mevduat</th><th>Vade sonu</th><th class="r">Bugünkü değer</th><th class="r">Vade sonunda net</th></tr></thead><tbody>
  ${dep.map(t => { const d = H.days(to, t.maturity); return `<tr data-tx="${esc(t.id)}"><td>${esc(ins(t.ins).name)}<small>${esc(plat(t.plat).name)}, yıllık %${nf(t.rate)}</small></td><td class="${d <= 7 ? 'down' : ''}">${dt(t.maturity)}<small>${d > 0 ? d + ' gün kaldı' : d === 0 ? 'Bugün doluyor' : 'Vadesi doldu, çekimi girin'}</small></td><td><small class="m">Bugünkü değer</small><div class="dv">${money(H.depositValue(t, to), t.cur)}</div></td><td class="r"><small class="m">Vade sonunda net</small>${money(H.depositValue(t, t.maturity), t.cur)}</td></tr>`; }).join('')}</tbody></table></section>` : ''}
  ${bonds.length ? `<section class="band"><h2>Tahviller</h2><table class="stack"><thead><tr><th>Tahvil</th><th>Sıradaki kupon</th><th>Vade sonu</th><th class="r">Yıllık faiz</th></tr></thead><tbody>
  ${bonds.map(p => { const d = H.days(to, p.mat); return `<tr><td>${esc(ins(p.ins).name)}<small>${esc(plat(p.plat).name)}, nominal ${nf(p.nominal)} ${esc(p.cur)}</small></td><td><small class="m">Sıradaki kupon</small>${p.next ? `${dt(p.next)}<small>net ${money(p.coupon, p.cur)}</small>` : 'Yok'}</td><td><small class="m">Vade sonu</small>${dt(p.mat)}<small>${d > 0 ? d + ' gün kaldı' : 'Vadesi doldu, itfayı Satım olarak girin'}</small></td><td class="r"><small class="m">Yıllık faiz</small>${p.yield == null ? '–' : pct(p.yield)}</td></tr>`; }).join('')}</tbody></table></section>` : ''}
  <section class="band"><h2>Pozisyonlar, kendi para biriminde</h2><p class="hint">Burada kur etkisi yoktur. Yukarıdaki raporda döviz kazancı da kâra dahildir.</p><table class="stack three"><thead><tr><th>Pozisyon</th><th class="r">Alımlar</th><th class="r">Satımlar</th><th class="r">Değer</th><th class="r">Kâr / zarar</th></tr></thead><tbody>
  ${pos.map(p => { const n = p.native; return `<tr><td>${esc(ins(p.ins).name)}<small>${esc(plat(p.plat).name)}${p.now.nominal ? ', nominal ' + nf(p.now.nominal) : ''}${p.now.qty ? ', ' + nf(p.now.qty, 6) + ' adet' : ''}</small></td><td class="r"><small class="m">Alım</small>${money(n.buys, p.cur)}</td><td class="r"><small class="m">Satım</small>${money(n.sells, p.cur)}${n.income ? `<small>Gelir ${money(n.income, p.cur)}</small>` : ''}</td><td class="r"><small class="m">Değer</small>${money(n.v1, p.cur)}</td><td class="r ${tone(n.profit)}">${signed(n.profit, p.cur)}<small>${pct(n.pct)}</small></td></tr>`; }).join('')}</tbody></table>
  <details><summary>Nasıl hesaplanıyor?</summary><p>Açılış maliyeti yalnızca “Başlangıçtan beri” kârına girer; diğer dönemler ve yıllık getiri açılış değerinden başlar. Taze nakitle yapılan alım yeni yatırım sayılır; bir hesaptan yapılan alım yalnızca parayı yer değiştirir. Kâr = bugünkü değer + satımlar + gelirler − alımlar. Döviz işlemleri, işlem tarihindeki kurla (girmediyseniz TCMB döviz satış kuruyla) rapor para birimine çevrilir. Getiri yüzdesi, kârın o dönemde bağlı kalan en yüksek net sermayeye oranıdır. Yıllık getiri, para giriş ve çıkış tarihlerini hesaba katan iç verim oranıdır; 90 günden kısa sürede gösterilmez. Vadeli mevduat 365 gün üzerinden, basit faizle ve stopaj düşülerek hesaplanır. Tahvilde değer, ödediğiniz tutardan bulunan yıllık bileşik faizle günlük ilerler. Günü gelen kuponlar gelire kendiliğinden eklenir; aynı kuponu Gelir olarak elle girerseniz sizinki geçerli olur. Fon, hisse ve tahvil satışındaki vergi hesaba katılmaz.</p></details></section>`;
}
const compact = x => { const a = Math.abs(x), s = x < 0 ? '−' : ''; return s + (a >= 1e9 ? nf(a / 1e9, 1) + ' Mr' : a >= 1e6 ? nf(a / 1e6, 1) + ' Mn' : a >= 1e3 ? nf(a / 1e3, 1) + ' B' : nf(a, 0)); };
function drawChart(hover) {
  const box = $('chart'); if (!box) return;
  if (chartData.length < 2) { box.innerHTML = '<p class="hint">Grafik, ilk işlemin ertesi günü oluşmaya başlar.</p>'; return; }
  const W = box.clientWidth, h = box.clientHeight, L = 58, B = 26, Tp = 12, Rr = 12, D = chartData, span = H.days(D[0].d, D.at(-1).d);
  const all = D.flatMap(p => [p.value, p.invested]), hi = Math.max(...all, 1), lo = Math.min(0, ...all);
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
  const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
  const X = p => L + H.days(D[0].d, p.d) / span * (W - L - Rr), Y = v => Tp + (y1 - v) / (y1 - y0) * (h - Tp - B);
  const path = k => D.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p[k]).toFixed(1)).join('');
  let g = ''; for (let v = y0; v <= y1 + step / 2; v += step) g += `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ink)" opacity="${Math.abs(v) < step / 2 ? .45 : .13}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${compact(v)}</text>`;
  const n = Math.max(2, Math.min(5, Math.floor(W / 130)));
  for (let i = 0; i < n; i++) { const d = H.addDays(D[0].d, Math.round(span * i / (n - 1))), l = new Date(d + 'T12:00').toLocaleDateString('tr-TR', span > 100 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
    g += `<text x="${X({ d })}" y="${h - 5}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${l}</text>`; }
  const p = hover == null ? null : D[hover], e = p || D.at(-1);
  box.innerHTML = `<svg role="img" aria-label="Portföy değeri ve net yatırılan tutarın zaman içindeki değişimi">${g}<path d="${path('value')}L${X(D.at(-1))} ${Y(0)}L${X(D[0])} ${Y(0)}Z" fill="var(--v)" opacity=".1"/>
    <path d="${path('invested')}" fill="none" stroke="var(--soft)" stroke-width="2" stroke-linejoin="round"/><path d="${path('value')}" fill="none" stroke="var(--v)" stroke-width="2.5" stroke-linejoin="round"/>
    ${p ? `<line x1="${X(p)}" x2="${X(p)}" y1="${Tp}" y2="${h - B}" stroke="var(--ink)" opacity=".5"/>` : ''}<circle cx="${X(e)}" cy="${Y(e.value)}" r="5" fill="var(--v)" stroke="var(--sea)" stroke-width="2"/></svg>` +
    (p ? `<div id="tip"><b>${dt(p.d)}</b><br>Değer ${money(p.value, S.base)}<br>${periodFrom() ? 'Başlangıç + net' : 'Net yatırılan'} ${money(p.invested, S.base)}<br>Fark ${signed(p.value - p.invested, S.base)}</div>` : '');
  if (p) { const t = $('tip'); t.style.left = Math.max(0, Math.min(W - t.offsetWidth, X(p) > W / 2 ? X(p) - t.offsetWidth - 12 : X(p) + 12)) + 'px'; }
}
function hoverChart(ev) {
  const box = ev.target.closest && ev.target.closest('#chart'); if (!box || chartData.length < 2) return;
  const r = box.getBoundingClientRect(), x = (ev.clientX - r.left - 58) / (r.width - 70) * H.days(chartData[0].d, chartData.at(-1).d);
  let k = 0; chartData.forEach((p, i) => { if (Math.abs(H.days(chartData[0].d, p.d) - x) < Math.abs(H.days(chartData[0].d, chartData[k].d) - x)) k = i; });
  drawChart(k);
}

/* ---------- İşlemler ---------- */
function txRows() {
  const q = ui.q.toLocaleLowerCase('tr');
  const list = S.txs.filter(t => (!ui.side || (t.open ? 'acilis' : t.side) === ui.side) && (!q || [ins(t.ins).name, ins(t.ins).type, plat(t.plat).name, t.note, t.cur, dt(t.date)].join(' ').toLocaleLowerCase('tr').includes(q)))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0));
  return list.map(t => `<tr data-tx="${esc(t.id)}"><td>${dt(t.date)}</td><td>${sideOf(t)}</td><td>${esc(ins(t.ins).name)}<small>${esc(plat(t.plat).name)}${t.note ? ', ' + esc(t.note) : ''}${t.of ? ', bağlı işlem: ' + esc(ins((S.txs.find(x => x.id === t.of) || {}).ins).name) : ''}</small></td><td class="r">${money(t.amount, t.cur, 2)}<small>${t.open && t.cost ? 'maliyet ' + money(t.cost, t.cur) : t.nominal ? 'nominal ' + nf(t.nominal) : ins(t.ins).method === 'tahvil' && t.side !== 'gelir' ? 'Nominal girilmemiş' : t.qty ? nf(t.qty, 6) + ' adet' : t.side === 'al' && ins(t.ins).method === 'faiz' && !t.maturity ? 'Vade girilmemiş' : t.rate != null ? '%' + nf(t.rate) + ', vade ' + dt(t.maturity) : ''}</small></td><td class="r ed"><button class="link" data-edit="${esc(t.id)}">Düzenle</button></td></tr>`).join('') || '<tr><td colspan="5">Bu aramaya uyan işlem yok.</td></tr>';
}
const islem = () => `<section class="band">${!S.txs.length ? setupHtml() : `<div class="top"><h2>İşlemler</h2><button class="ln" data-do="open">Açılış değeri gir</button></div><div class="top"><div class="filters"><label>Ara<input id="f-q" type="search" value="${esc(ui.q)}" placeholder="Fon, platform, not"></label><label>Yön<select id="f-side">${opts(Object.entries(SIDE), ui.side, 'Tümü')}</select></label></div></div>
  <table class="stack"><thead><tr><th>Tarih</th><th>Yön</th><th>Enstrüman ve platform</th><th class="r">Tutar</th><th></th></tr></thead><tbody id="txbody">${txRows()}</tbody></table>`}</section>`;

/* ---------- Güncelle ---------- */
function guncel() {
  const t = today(), ps = H.positions(S), prices = new Map(), vals = [];
  for (const p of ps) {
    const m = ins(p.ins).method, v = H.valueAt(S, p, t);
    if (m === 'adet' && v.qty) prices.set(p.ins + '|' + p.cur, p);
    if ((m === 'deger' || m === 'tahvil') && (v.value || v.mark)) vals.push([p, v]);
  }
  const row = (id, attr, name, last, cur) => `<div class="row"><div>${name}<small>${last}</small></div><label for="${id}" class="lab">${esc(cur)}</label><input id="${id}" ${attr} inputmode="decimal" autocomplete="off" aria-label="${name}"></div>`;
  const P = [...prices.values()].map((p, i) => { const l = H.priceAt(S, p.ins, p.cur, t); return row('u-p' + i, `data-k="p|${esc(p.ins)}|${esc(p.cur)}"`, esc(ins(p.ins).name), l ? `Son: ${nf(l.price, 6)} (${dt(l.date)}${l.at === -1 ? ', işlem fiyatı' : ''})` : '', p.cur); });
  const V = vals.map(([p, v], i) => row('u-v' + i, `data-k="v|${esc(p.ins)}|${esc(p.plat)}|${esc(p.cur)}"`, esc(ins(p.ins).name) + ', ' + esc(plat(p.plat).name), v.bond ? `Hesaplanan: ${nf(v.value)}. Piyasa değerini yazmanız isteğe bağlı.` : v.mark ? `Son: ${nf(v.mark.value)} (${dt(v.mark.date)})` : 'Henüz girilmedi', p.cur));
  const F = S.currencies.filter(c => c !== 'TRY').map(c => { const l = H.fxAt(S, c, t); return row('u-f' + c, `data-k="f|${esc(c)}"`, '1 ' + esc(c), l ? `${l.src ? 'TCMB' : 'Son'}: ${nf(l.rate, 4)} (${dt(l.date)})` : 'Henüz girilmedi', 'TRY'); });
  const hist = [...S.prices.map((x, i) => ['prices', i, x.date, ins(x.ins).name + ' fiyatı', nf(x.price, 6) + ' ' + x.cur]), ...S.values.map((x, i) => ['values', i, x.date, ins(x.ins).name + ' değeri', nf(x.value) + ' ' + x.cur]), ...S.fx.map((x, i) => ['fx', i, x.date, '1 ' + x.cur, nf(x.rate, 4) + ' TRY'])].sort((a, b) => a[2] < b[2] ? 1 : -1);
  return `<section class="band"><div class="top"><div><h2>Güncel değerler</h2><p class="hint">Yalnızca değişenleri doldurun. Boş bıraktıklarınız aynı kalır.</p></div><label>Tarih<input type="date" id="u-date" value="${t}" max="${t}"></label></div>
  <form id="upd"><div class="cols"><div><h3>Birim fiyatlar</h3>${P.join('') || '<p class="hint">Adetle takip edilen açık pozisyon yok.</p>'}</div>
  <div><h3>Kurlar</h3>${S.currencies.some(H.hasOfficial) ? `<p class="hint">TCMB döviz satış kurları ${dt(H.officialLast())} tarihine kadar hazır. Yeni kuru aşağıya yazın; sonraki kaydınıza kadar o kullanılır.</p>` : ''}${F.join('') || '<p class="hint">Döviz tanımlı değil.</p>'}</div>${V.length ? `<div><h3>Toplam değerler</h3>${V.join('')}</div>` : ''}</div>
  <p class="err" id="u-err" role="alert" hidden></p><div class="act"><button class="go">Değerleri kaydet</button></div></form>
  ${hist.length ? `<details><summary>Geçmiş kayıtlar (${hist.length})</summary>${hist.slice(0, 200).map(([k, i, d, n, v]) => `<div class="row"><div>${esc(n)}<small>${dt(d)}</small></div><span>${esc(v)}</span><button class="link" data-del="${k}" data-i="${i}" aria-label="${esc(n)} ${dt(d)} kaydını sil">Sil</button></div>`).join('')}${hist.length > 200 ? '<p class="hint">Son 200 kayıt gösteriliyor.</p>' : ''}</details>` : ''}</section>`;
}
function saveUpdates() {
  const n = clone(), date = $('u-date').value; let count = 0, bad = null;
  for (const el of document.querySelectorAll('#upd [data-k]')) {
    if (!el.value.trim()) continue;
    const x = H.parseNum(el.value), [k, a, b, c] = el.dataset.k.split('|');
    if (isNaN(x) || (k !== 'v' && !x)) { bad = el; break; }
    const at = Date.now(); count++;
    if (k === 'p') { n.prices = n.prices.filter(p => !(p.ins === a && p.cur === b && p.date === date)); n.prices.push({ ins: a, cur: b, date, price: x, at }); }
    if (k === 'v') { n.values = n.values.filter(p => !(p.ins === a && p.plat === b && p.cur === c && p.date === date)); n.values.push({ ins: a, plat: b, cur: c, date, value: x, at }); }
    if (k === 'f') setFx(n, a, date, x);
  }
  const msg = bad ? 'Geçerli bir sayı girin, örneğin 1.250,50.' : !date || date > today() ? 'Bugün ya da daha eski bir tarih seçin.' : !count ? 'Kaydetmek için en az bir değer girin.' : '';
  if (msg) { $('u-err').textContent = msg; $('u-err').hidden = false; if (bad) bad.focus(); return; }
  commit(n, count + ' değer kaydedildi');
}
const setFx = (n, cur, date, rate) => { n.fx = n.fx.filter(f => !(f.cur === cur && f.date === date)); n.fx.push({ cur, date, rate, at: Date.now() }); };

/* ---------- Tanımlar ---------- */
const HOW = { adet: 'Adet × fiyat', faiz: 'Faiz ve vade', deger: 'Toplam değeri elle', nakit: 'Bakiye', tahvil: 'Nominal ve kupon' };
const FREQ = [['182', '182 günde bir (TL devlet tahvili)'], ['91', '91 günde bir'], ['6', '6 ayda bir (eurobond)'], ['3', '3 ayda bir'], ['12', 'Yılda bir']];
/* Tür başına: ad örneği, kod etiketi, kod örneği, boşken gösterilen açıklama */
const KIND = {
  'Yerli hisse senedi': ['Türk Hava Yolları', 'Hisse kodu', 'THYAO', 'Borsa İstanbul hisselerinizi tek tek ekleyin.'],
  'Yabancı hisse senedi': ['Apple', 'Hisse kodu', 'AAPL', 'Yurt dışı borsalardaki hisselerinizi ekleyin.'],
  'Yatırım fonu': ['Para piyasası fonu', 'Fon kodu', '', 'Fonlarınızı adı ya da koduyla ekleyin.'],
  'Altın / emtia': ['Gram altın', 'Kod (isteğe bağlı)', '', 'Gram altın, çeyrek altın, gümüş gibi.'],
  'BES': ['Emeklilik planım', 'Sözleşme no (isteğe bağlı)', '', 'Her BES sözleşmenizi ayrı ekleyin.'],
  'Tahvil / bono': ['Devlet tahvili', 'Tahvil kodu (ISIN)', '', 'Her tahvili koduyla ekleyin.'],
  'Kripto': ['Bitcoin', 'Kod (isteğe bağlı)', 'BTC', 'Kripto varlıklarınızı ekleyin.'],
  'Diğer': ['', 'Kod (isteğe bağlı)', '', 'Yukarıdakilere uymayan yatırımlar.'] };
const kind = t => KIND[t] || ['', 'Kod (isteğe bağlı)', '', ''];
const CASHLIKE = ['Vadeli TL mevduatı', 'Vadeli döviz mevduatı', 'Vadesiz mevduat', 'Nakit TL', 'Nakit döviz'];
function tanim() {
  const used = (k, id) => S.txs.filter(t => t[k] === id).length;
  const row = (kind, x, sub, n) => `<div class="row"><div>${esc(x.name)}<small>${sub}${n ? (sub ? ', ' : '') + n + ' işlem' : ''}</small></div><button class="link" data-def="${kind}" data-id="${esc(x.id)}" aria-label="${esc(x.name)} düzenle">Düzenle</button></div>`;
  const group = ty => { const l = byName(S.instruments.filter(i => i.type === ty));
    return `<div class="grp"><div class="gh"><h3>${ty}</h3><button class="ln" data-def="instruments" data-type="${ty}" aria-label="${ty} ekle">Ekle</button></div>${l.map(i => row('instruments', { ...i, name: label(i) }, `${esc(i.cur)}, ${HOW[i.method]}`, used('ins', i.id))).join('') || `<p class="hint">${kind(ty)[3]}</p>`}</div>`; };
  const ready = S.instruments.filter(i => CASHLIKE.includes(i.type)).length;
  return `<section class="band"><div class="cols"><div><h2>Yatırım enstrümanları</h2><p class="hint">Burada eklediğiniz her şey, işlem girerken listede çıkar.</p>${Object.keys(KIND).map(group).join('')}
  <details id="cashd"${ui.cash ? ' open' : ''}><summary>Nakit ve mevduat (${ready} tanım)</summary>${CASHLIKE.map(group).join('')}</details></div>
  <div><div class="top"><h2>Platformlar</h2><button class="ln" data-def="platforms">Platform ekle</button></div>${byName(S.platforms).map(p => row('platforms', p, '', used('plat', p.id))).join('') || '<p class="hint">Yatırım yaptığınız banka ya da aracı kurumu ekleyin.</p>'}
  <div class="top" style="margin-top:32px"><h2>Para birimleri</h2></div>${S.currencies.map(c => `<div class="row"><div>${esc(c)}</div>${c === 'TRY' ? '' : `<button class="link" data-do="delcur" data-c="${esc(c)}" aria-label="${esc(c)} sil">Sil</button>`}</div>`).join('')}
  <form id="curf" class="row"><input id="c-code" maxlength="3" placeholder="JPY" aria-label="Üç harfli para birimi kodu" autocomplete="off" style="text-align:start"><button class="ln">Para birimi ekle</button></form></div></div></section>
  <section class="band"><h2>Yedek</h2><p>${APP ? `Kayıtlarınız yalnızca bu cihazın hafızasında durur, hiçbir yere gönderilmez. Uygulamayı ana ekrandan silerseniz kaybolur; düzenli yedek alıp Dosyalar'a kaydedin. ${lastBackup() ? `Son yedek: ${dt(lastBackup())}.` : 'Henüz yedek alınmadı.'}` : 'Kayıtlarınız yalnızca bu cihazda, bu tarayıcının hafızasında durur. Tarayıcı verileri silinirse kaybolur; düzenli yedek alın.'}</p>
  <div class="act"><button class="ln" data-do="backup">Yedek dosyası al</button><button class="ln" data-do="copyBackup">Yedeği kopyala</button><button class="ln" data-do="csv">İşlemleri Excel için al (CSV)</button><button class="ln" data-do="restore">Yedekten geri yükle</button><button class="ln" data-do="wipe">Tümünü sil</button></div></section>`;
}

/* ---------- Pencereler ---------- */
const openDlg = html => { $('dlg').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); };
const closeDlg = () => { if (waiting) return resume(); draft = null; $('dlg').close(); };
const fail = msg => { const e = $('d-err'); e.textContent = msg; e.hidden = false; e.scrollIntoView({ block: 'nearest' }); };
const F = (id, name, attr = '', hint = '') => `<label>${name}<input id="${id}" value="${esc(draft[id] ?? '')}" autocomplete="off" ${attr}>${hint}</label>`;
const NUM = 'inputmode="decimal" data-num';

/* Tahvil koşulları enstrümanda durur, işlem penceresinde sorulur */
function loadTerms(d, b = S.instruments.find(i => i.id === d.ins)) {
  if (!b || b.method !== 'tahvil') return;
  const n = x => x == null ? '' : nf(x, 6);
  d.mat = b.mat || ''; d.freq = b.freq || (d.cur === 'TRY' ? '182' : '6'); d.cpn = n(b.cpn); d.ctax = n(b.ctax);
}
const terms = d => ({ mat: d.mat, freq: d.freq, cpn: d.freq === '0' ? 0 : H.parseNum(d.cpn || '') || null, ctax: H.parseNum(d.ctax || '0') || 0 });
const termsHtml = d => `<fieldset class="wide" aria-label="Kupon">${[['var', 'Kuponlu'], ['yok', 'Kuponsuz']].map(([v, n]) => `<label><input type="radio" name="ckind" id="ck-${v}" value="${v}"${(d.freq === '0') === (v === 'yok') ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>`
  + `<div${d.freq === '0' ? ' class="wide"' : ''}>${F('mat', 'Vade sonu', 'type="date"')}</div>`
  + (d.freq === '0' ? '' : `<label>Kupon sıklığı<select id="freq">${opts(FREQ, d.freq)}</select></label>` + F('cpn', 'Yıllık kupon oranı (%)', NUM) + F('ctax', 'Kupon stopajı (%)', NUM + ' placeholder="0"')
    + '<p class="hint wide" style="margin:-8px 0 0">Elinizdeki oran tek kupon içinse yıllık orana çevirin: 6 ayda %18 ise 36 yazın.</p>')
  + (d.kind === 'tx' ? '<div class="note wide"><span id="bprev" style="white-space:pre-line"></span></div>' : '');
function openTx(id, side = 'al', keep) {
  if (!id && (!S.platforms.length || !S.instruments.length)) { ui.tab = 'tanim'; render(); toast('Önce en az bir enstrüman ve bir platform ekleyin'); return; }
  const linked = S.txs.find(x => x.id === id && x.of); if (linked) id = linked.of;
  const t = S.txs.find(x => x.id === id), pair = t && S.txs.find(x => x.of === id), n = (x, d = 8) => x == null ? '' : nf(x, d);
  const last = [...S.txs].sort((a, b) => (b.at || 0) - (a.at || 0))[0];
  draft = t ? { kind: 'tx', id, side: t.open ? 'acilis' : t.side, price: t.open && t.qty ? n(t.amount / t.qty) : '', avg: t.cost && t.qty ? n(t.cost / t.qty) : '', cost: n(t.cost), date: t.date, ins: t.ins, plat: t.plat, cur: t.cur, amount: n(t.amount), nominal: n(t.nominal), qty: n(t.qty), rate: n(t.rate), tax: n(t.tax), fx: n(t.fx), maturity: t.maturity || '', term: t.maturity ? String(H.days(t.date, t.maturity)) : '', lot: t.lot || '', note: t.note || '', acct: pair ? pair.ins + '|' + pair.plat + '|' + pair.cur : '', amountSet: true }
    : { kind: 'tx', side, date: keep ? keep.date : today(), ins: '', price: '', avg: '', cost: '', plat: keep ? keep.plat : last && !S.sample ? last.plat : '', cur: S.base, amount: '', nominal: '', qty: '', rate: '', tax: '', maturity: '', lot: '', note: '', acct: '' };
  loadTerms(draft); drawTx();
}
/* Paranın çıkabileceği ya da girebileceği nakit ve vadesiz hesaplar */
const accounts = d => H.positions(S).filter(p => ins(p.ins).method === 'nakit' && (p.cur === d.cur || p.cur === 'TRY') && p.key !== [d.ins, d.plat, d.cur].join('|'));
const openOn = (list, date) => list.filter(p => p.txs.some(t => t.date <= date));
function acctHtml(d) {
  const cash = ins(d.ins).method === 'nakit', opening = d.side === 'acilis', buy = d.side === 'al', income = d.side === 'gelir';
  const all = opening ? [] : accounts(d), accts = cash && income ? [] : openOn(all, d.date);
  if (!accts.some(a => a.key === d.acct)) d.acct = '';
  return `${d.ins && !opening && !(cash && income) ? `<label>${buy ? 'Para hangi hesaptan çıktı?' : 'Para hangi hesaba girdi?'}<select id="acct">${opts(accts.map(p => [p.key, `${ins(p.ins).name}, ${plat(p.plat).name} (${money(H.valueAt(S, p, today()).value, p.cur)})`]), d.acct, buy ? 'Taze nakit (dışarıdan gelen para)' : 'Hiçbiri (portföyden çıktı)')}</select><span class="hint">${buy ? 'Taze nakit hiçbir hesabın bakiyesini düşürmez. Hesap seçerseniz tutar o bakiyeden düşer.' : 'Hesap seçerseniz tutar o bakiyeye eklenir.'}</span></label>` : ''}${d.ins && all.length > accts.length && !income ? '<p class="hint">Bu tarihte kaydı olmayan nakit hesaplar listelenmez; bugünkü bakiyenizden düşülmez.</p>' : ''}`;
}
/* Tarih alanı odaktayken form yeniden çizilmez: iPhone ve iPad'de çizilirse açık tarih seçici kapanır.
   Tarihe bağlı hesap listesi alandan çıkınca yenilenir. */
const acctState = () => openOn(accounts(draft), draft.date).map(p => p.key).join();
const refreshAccts = () => {
  if (!draft || draft.kind !== 'tx' || !$('acctw') || acctState() === draft.shown) return;
  $('acctw').innerHTML = acctHtml(draft); draft.shown = acctState();
};
function drawTx(focus) {
  const d = draft, I = ins(d.ins), m = I.method, noIncome = m === 'faiz', cash = m === 'nakit';
  const redirected = m === 'faiz' && d.side === 'acilis';
  if (redirected || (noIncome && d.side === 'gelir')) d.side = 'al';
  const opening = d.side === 'acilis', buy = d.side === 'al', income = d.side === 'gelir';
  const groups = H.TYPES.map(([ty]) => [ty, byName(S.instruments.filter(i => i.type === ty))]).filter(g => g[1].length);
  let extra = '';
  if (opening && m === 'adet') extra = F('qty', 'Adet ya da gram', NUM) + F('price', 'O günkü birim fiyat', NUM) + F('avg', 'Ortalama alış fiyatı (isteğe bağlı)', NUM) + `<div><span class="lab">Açılış değeri</span><p id="oval" style="margin:14px 0 0"></p></div>`;
  else if (opening && m === 'deger') extra = F('cost', 'Toplam maliyet (isteğe bağlı)', NUM);
  else if (m === 'adet' && !income) extra = F('qty', 'Adet', NUM) + `<div><span class="lab">Birim fiyat</span><p id="unit" style="margin:14px 0 0"></p></div>`;
  const bond = m === 'tahvil' && !income;
  if (bond) extra = opening ? F('cost', 'Toplam maliyet (isteğe bağlı)', NUM) : '';
  if (bond && d.side !== 'sat') extra += termsHtml(d);
  if (m === 'faiz' && buy) extra = F('rate', 'Yıllık brüt faiz (%)', NUM) + F('tax', 'Stopaj (%)', NUM + ' placeholder="0"') + F('term', 'Vade (gün)', 'inputmode="numeric" placeholder="32"') + F('maturity', 'Vade sonu tarihi', 'type="date"') + `<div class="wide"><span class="lab">Vade sonunda net</span><p id="net" style="margin:14px 0 0"></p></div>`;
  if (m === 'faiz' && !buy) {
    const taken = new Set(S.txs.filter(t => t.side === 'sat' && t.id !== d.id).map(t => t.lot));
    const lots = S.txs.filter(t => t.side === 'al' && t.ins === d.ins && !taken.has(t.id));
    extra = `<label class="wide">Hangi mevduat kapanıyor?<select id="lot">${opts(lots.map(t => [t.id, `${dt(t.date)}, ${nf(t.amount)} ${t.cur}, ${plat(t.plat).name}, vade ${dt(t.maturity)}`]), d.lot, lots.length ? 'Seçin' : 'Açık mevduat yok')}</select></label>`;
  }
  const lotLock = m === 'faiz' && !buy;
  openDlg(`<form id="txf"><div class="top"><h2 id="dlgt">${d.id ? 'İşlemi düzenle' : 'Yeni işlem'}</h2><button type="button" data-do="close">Vazgeç</button></div><div class="grid">
  <fieldset class="wide" aria-label="Yön">${Object.entries(cash ? CASH : SIDE).filter(x => (x[0] !== 'gelir' && x[0] !== 'acilis') || !noIncome).map(([v, n]) => `<label><input type="radio" name="side" id="side-${v}" value="${v}"${d.side === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
  <label class="wide">Yatırım enstrümanı<select id="ins"><option value="">Seçin</option>${groups.map(([g, l]) => `<optgroup label="${esc(g)}">${opts(l.map(i => [i.id, label(i)]), d.ins)}</optgroup>`).join('')}</select></label><p class="hint wide" style="margin:-10px 0 0">Listede yok mu?<button type="button" class="link" data-do="newins">Yeni enstrüman tanımla</button><button type="button" class="link" data-do="newplat">Yeni platform tanımla</button></p>${lotLock ? extra : ''}${!d.ins ? '<p class="hint wide" style="margin:0">Vadeli mevduat seçerseniz faiz, stopaj ve vade alanları açılır.</p>' : H.canBeBond(S, S.instruments.find(i => i.id === d.ins)) ? '<div class="note wide"><span>Bu enstrüman tahvil olarak hesaplanmıyor, bu yüzden nominal ve kupon sorulmuyor.</span><button type="button" class="link" data-do="tobond">Tahvile çevir</button></div>' : H.canBeDeposit(S, S.instruments.find(i => i.id === d.ins)) ? '<div class="note wide"><span>Bu enstrüman mevduat olarak tanımlı değil, bu yüzden vade ve faiz sorulmuyor.</span><button type="button" class="link" data-do="todep">Mevduata çevir</button></div>' : ''}
  ${redirected ? '<p class="note wide"><span>Vadeli mevduatı gerçek açılış tarihiyle Alım olarak girin. Faiz o günden hesaplanır.</span></p>' : opening ? '<p class="hint wide" style="margin:0">Seçtiğiniz tarihte elinizde olanı yazın. Maliyeti de yazarsanız önceki kazancınız kâra katılır, yazmazsanız kâr bu tarihten başlar.</p>' : ''}
  <label>Platform<select id="plat"${lotLock ? ' disabled' : ''}>${opts(byName(S.platforms).map(p => [p.id, p.name]), d.plat, 'Seçin')}</select></label>${F('date', opening ? 'Açılış tarihi' : 'Tarih', `type="date" max="${today()}"`)}
  ${bond ? F('nominal', d.side === 'sat' ? 'Satılan ya da itfa olan nominal' : 'Nominal tutar', NUM) : ''}${opening && m === 'adet' ? '' : F('amount', bond && !opening ? (buy ? 'Ödenen toplam tutar' : 'Ele geçen anapara tutarı') : opening ? (cash ? 'Bakiye' : 'O günkü toplam değer') : lotLock ? 'Ele geçen tutar' : cash ? (income ? 'Net faiz tutarı' : 'Tutar') : income ? 'Ele geçen net tutar' : 'Yatırım tutarı', NUM)}<label>Para birimi<select id="cur"${lotLock ? ' disabled' : ''}>${opts(S.currencies.map(c => [c, c]), d.cur)}</select></label>
  ${lotLock ? '' : extra}<div class="wide" id="fxw" hidden>${F('fx', `<span id="fxl"></span>`, NUM)}<p class="hint" id="fxh"></p></div>
  ${m === 'tahvil' && d.side !== 'al' && !opening ? `<p class="hint wide">${income ? 'Kuponlar kendiliğinden hesaplanır. Hesaba yatan tutar farklıysa ya da parayı bir hesaba işlemek isterseniz buradan girin; hesaplanan kuponun yerine geçer.' : 'Aynı gün ödenen kuponu bu tutara katmayın, o ayrıca hesaplanır.'}</p>` : ''}
  ${m === 'deger' && !opening ? `<p class="hint wide">${I.type === 'BES' ? 'Her katkı payını Alım olarak girin. Devlet katkısını güncel değere ekleyin.' : 'Kupon ödemesini Gelir, kısmi çekimi Satım olarak girin.'} Güncel değeri “Güncelle” ekranından yazarsınız.</p>` : ''}
  <div class="wide" id="acctw">${acctHtml(d)}</div>
  <div class="wide">${F('note', 'Not (isteğe bağlı)', 'maxlength="200"')}</div></div>
  <p class="err" id="d-err" role="alert" hidden></p><div class="act"><button class="go">Kaydet</button>${opening && !d.id ? '<button class="ln" value="next">Kaydet, sıradakini gir</button>' : ''}${d.id ? '<button type="button" class="ln" data-do="deltx">İşlemi sil</button>' : ''}</div></form>`);
  d.shown = acctState(); liveTx(); if (focus && $(focus)) $(focus).focus();
}
function liveTx() {
  const d = draft, a = H.parseNum(d.amount), q = H.parseNum(d.qty);
  if ($('unit')) $('unit').textContent = a > 0 && q > 0 ? nf(a / q, 6) + ' ' + d.cur : 'Tutar ve adetten hesaplanır';
  if ($('oval')) { const p = H.parseNum(d.price); $('oval').textContent = q > 0 && p > 0 ? money(q * p, d.cur, 2) : 'Adet ve fiyattan hesaplanır'; }
  if ($('bprev')) {
    const b = { ...terms(d), method: 'tahvil' }, N = H.parseNum(d.nominal), c = H.couponRate(b), next = d.date && d.mat > d.date ? H.couponDates(b, d.date)[0] : null;
    $('bprev').textContent = !(N > 0 && d.mat > d.date && (d.freq === '0' || b.cpn > 0)) ? d.freq === '0' ? 'Nominal, ödenen tutar ve vadeyi girince faiz burada hesaplanır.' : 'Nominal, vade ve kuponu girince ödemeler ve faiz burada hesaplanır.'
      : [next && `Her kuponda net ${money(N * c, d.cur, 2)}, ilk ödeme ${dt(next)}`, `Vade sonunda anapara ${money(N, d.cur, 2)} (${dt(d.mat)})`,
        a > 0 && `Vadeye kadar yıllık bileşik faiz ${pct(H.bondYield(b, a / N, d.date) * 100)}`].filter(Boolean).join('\n');
  }
  if ($('net')) { const r = H.parseNum(d.rate); $('net').innerHTML = a > 0 && r >= 0 && d.maturity > d.date ? money(H.depositValue({ amount: a, rate: r, tax: H.parseNum(d.tax || '0') || 0, date: d.date, maturity: d.maturity }, d.maturity), d.cur, 2) : 'Faiz ve vadeden hesaplanır'; }
  $('fxw').hidden = d.cur === 'TRY' || !d.date;
  if (!$('fxw').hidden) {
    const r = H.fxAt(S, d.cur, d.date), op = d.side === 'acilis';
    $('fxl').textContent = `${op ? 'Ortalama alış kuru (isteğe bağlı)' : ins(d.ins).method === 'nakit' ? (d.side === 'al' ? 'Alış kuru' : 'Satış kuru') : 'İşlem kuru'}: 1 ${d.cur} kaç TRY?`; $('fx').placeholder = r ? nf(r.rate, 4) : '';
    $('fxh').textContent = op && r ? 'Yazarsanız önceki kur kazancınız da kâra katılır.' : !r ? 'Raporlarda çevirmek için gerekli.' : r.gap ? `Boş bırakırsanız ${dt(r.date)} tarihli ${r.src ? 'TCMB döviz satış kuru ' : ''}${nf(r.rate, 4)} kullanılır.` : `Boş bırakırsanız o günün ${r.src ? 'TCMB döviz satış' : 'kayıtlı'} kuru ${nf(r.rate, 4)} kullanılır.`;
  }
}
function fillLot() {
  const t = S.txs.find(x => x.id === draft.lot); if (!t) return;
  draft.plat = t.plat; draft.cur = t.cur;
  if (!draft.amountSet) draft.amount = nf(H.depositValue(t, draft.date || today()), 2);
}
function saveTx(next) {
  refreshAccts();
  const d = draft, m = ins(d.ins).method, opening = d.side === 'acilis', num = k => H.parseNum(d[k] || ''), units = opening && m === 'adet';
  const amount = units ? num('qty') * num('price') : num('amount');
  if (!d.ins) return fail('Yatırım enstrümanını seçin.');
  if (m === 'faiz' && d.side === 'sat' && !d.lot) return fail('Kapanan mevduatı seçin.');
  if (!d.plat) return fail('Platformu seçin.');
  if (!d.date || d.date > today()) return fail('Bugün ya da daha eski bir tarih seçin.');
  if (units && !(num('qty') > 0)) return fail('Adedi sıfırdan büyük bir sayı olarak girin.');
  if (units && !(num('price') > 0)) return fail('O günkü birim fiyatı girin.');
  if (!(amount > 0)) return fail('Tutarı sıfırdan büyük bir sayı olarak girin.');
  const old = S.txs.find(t => t.id === d.id);
  const t = { id: d.id || uid(), date: d.date, side: opening ? 'al' : d.side, ins: d.ins, plat: d.plat, amount, cur: d.cur, note: d.note.trim(), at: old ? old.at : Date.now() };
  if (m === 'adet' && d.side !== 'gelir') { t.qty = H.parseNum(d.qty); if (!(t.qty > 0)) return fail('Adedi sıfırdan büyük bir sayı olarak girin.'); }
  if (opening) {
    t.open = true;
    const k = units ? 'avg' : 'cost', c = num(k);
    if (m !== 'nakit' && (d[k] || '').trim()) { if (!(c > 0)) return fail('Maliyeti sıfırdan büyük bir sayı olarak girin ya da boş bırakın.'); t.cost = units ? c * t.qty : c; }
  }
  const bond = m === 'tahvil' && d.side !== 'gelir', b = bond && d.side !== 'sat' ? terms(d) : null;
  if (bond) { t.nominal = num('nominal'); if (!(t.nominal > 0)) return fail('Nominal tutarı girin.'); }
  if (b) {
    if (!(b.mat > t.date)) return fail('Vade sonu, işlem tarihinden sonra olmalı.');
    if (b.freq !== '0' && !(b.cpn > 0)) return fail('Yıllık kupon oranını girin ya da “Kuponsuz” seçin.');
    if (!(b.ctax >= 0 && b.ctax <= 100)) return fail('Stopaj 0 ile 100 arasında olmalı.');
  }
  if (m === 'faiz' && d.side === 'al') {
    t.rate = H.parseNum(d.rate); t.tax = d.tax.trim() ? H.parseNum(d.tax) : 0; t.maturity = d.maturity;
    if (!(t.rate >= 0)) return fail('Yıllık faiz oranını girin.');
    if (!(t.tax >= 0 && t.tax <= 100)) return fail('Stopaj 0 ile 100 arasında olmalı.');
    if (!(t.maturity > t.date)) return fail('Vadeyi gün olarak ya da vade sonu tarihi olarak girin.');
  }
  if (m === 'faiz' && d.side === 'sat') t.lot = d.lot;
  const n = clone();
  if (b) Object.assign(n.instruments.find(i => i.id === t.ins), b);
  if (d.cur !== 'TRY') {
    const r = H.parseNum(d.fx || '');
    if ((d.fx || '').trim() ? !(r > 0) : !H.fxAt(S, d.cur, d.date)) return fail(`1 ${d.cur} kaç TRY, onu girin.`);
    if (r > 0) { t.fx = r; if (!(H.hasOfficial(d.cur) && d.date <= H.officialLast()) && !(opening && H.fxAt(S, d.cur, d.date)) && !n.fx.some(f => f.cur === d.cur && f.date === d.date)) setFx(n, d.cur, d.date, r); }
  }
  n.txs = n.txs.filter(x => x.id !== t.id && x.of !== t.id).concat(t);
  if (d.acct) {
    const [i, p, c] = d.acct.split('|'), other = c !== t.cur;
    const sum = other ? Math.round(t.amount * (t.fx || H.fxAt(n, t.cur, t.date).rate) * 100) / 100 : t.amount;
    n.txs.push({ id: uid(), of: t.id, date: t.date, side: t.side === 'al' ? 'sat' : 'al', ins: i, plat: p, cur: c, amount: sum, note: '', at: t.at, ...(t.fx && !other ? { fx: t.fx } : {}) });
  }
  const e = problem(n); if (e) return fail(e);
  closeDlg(); commit(n, d.id ? 'İşlem güncellendi' : opening ? 'Açılış değeri kaydedildi' : 'İşlem kaydedildi');
  if (next) openTx(null, 'acilis', d);
}
function problem(n) {
  const e = H.validate(n); if (!e) return null;
  return e.code === 'tahvil' ? `${e.ins}: ${dt(e.date)} tarihinde bu platformda elinizdekinden ${nf(e.short)} ${e.cur} fazla nominal satılıyor.`
    : e.code === 'adet' ? `${e.ins}: ${dt(e.date)} tarihinde bu platformda elinizdekinden ${nf(e.short, 6)} adet fazla satış oluyor.`
    : e.code === 'nakit' ? `${e.ins}: ${dt(e.date)} tarihinde bu platformda elinizdekinden ${nf(e.short)} ${e.cur} fazla çıkış oluyor.`
    : e.code === 'lot' ? `${e.ins}: ${dt(e.date)} tarihli çekim bu mevduata bağlı. Önce o çekimi silin ya da düzenleyin.`
    : e.code === 'cift' ? `${e.ins}: bu mevduat zaten kapatılmış.` : `${e.ins}: çekim tarihi, mevduatın açılışından önce olamaz.`;
}
function openDef(kind, id, type) {
  const x = S[kind].find(i => i.id === id);
  draft = { kind, id, name: x ? x.name : '', code: x && x.code || '', type: x ? x.type : 'Yatırım fonu', method: x ? x.method : 'adet', dcur: x ? x.cur : S.base };
  if (type) { setType(type); draft.typeSet = true; }
  loadTerms(draft, { method: 'tahvil', freq: draft.dcur === 'TRY' ? '182' : '6', ...(x && x.method === 'tahvil' ? x : {}) });
  drawDef();
}
function setType(name) { const ty = H.TYPES.find(x => x[0] === name); draft.type = name; draft.method = ty[1]; if (S.currencies.includes(ty[2])) draft.dcur = ty[2]; }
const defHint = () => { if ($('mh')) $('mh').textContent = draft.method === 'faiz' ? 'Faiz, stopaj ve vadeyi her mevduat için “İşlem ekle” penceresinde girersiniz.' : draft.method === 'tahvil' ? 'Vade ve kuponu burada ya da ilk alımı girerken yazabilirsiniz. Nominal her alımda sorulur.' : ''; };
function drawDef() {
  const d = draft, I = d.kind === 'instruments', n = d.id ? S.txs.filter(t => t[I ? 'ins' : 'plat'] === d.id).length : 0;
  openDlg(`<form id="deff"><div class="top"><h2 id="dlgt">${!I ? 'Platform' : d.typeSet ? esc(d.type) : 'Enstrüman'}${d.id ? ' düzenle' : ' ekle'}</h2><button type="button" data-do="close">Vazgeç</button></div><div class="grid"><div${I ? '' : ' class="wide"'}>${F('name', d.type === 'Tahvil / bono' && I ? 'Ad (isteğe bağlı)' : 'Ad', `maxlength="60" placeholder="${I ? kind(d.type)[0] && 'Örnek: ' + kind(d.type)[0] : 'Banka ya da aracı kurum'}"`)}</div>${I ? F('code', kind(d.type)[1], `maxlength="30" autocapitalize="characters" placeholder="${kind(d.type)[2] && 'Örnek: ' + kind(d.type)[2]}"`) : ''}
  ${I ? `<label>Tür<select id="type">${opts(H.TYPES.map(t => [t[0], t[0]]), d.type)}</select></label><label>Varsayılan para birimi<select id="dcur">${opts(S.currencies.map(c => [c, c]), d.dcur)}</select></label>
  <label class="wide">Güncel değer nasıl bulunsun?<select id="method"${n ? ' disabled' : ''}>${opts([['adet', 'Adet × fiyat: adedi girerim, fiyatı güncellerim'], ['faiz', 'Faiz ve vade: program kendisi hesaplar'], ['tahvil', 'Tahvil: nominal, vade ve kupondan hesaplanır'], ['deger', 'Toplam değeri elle güncellerim'], ['nakit', 'Nakit ya da vadesiz: bakiye giriş ve çıkışlardan hesaplanır']], d.method)}</select>${n ? '<span class="hint">İşlem girildiği için değiştirilemez.</span>' : ''}</label><p class="hint wide" id="mh" style="margin:0"></p>${d.method === 'tahvil' ? termsHtml(d) : ''}` : ''}</div>
  <p class="err" id="d-err" role="alert" hidden></p><div class="act"><button class="go">Kaydet</button>${d.id ? `<button type="button" class="ln" data-do="deldef"${n ? ' disabled' : ''}>${n ? n + ' işlemde kullanılıyor, silinemez' : 'Sil'}</button>` : ''}</div></form>`);
  defHint();
}
function saveDef() {
  const d = draft, code = (d.code || '').trim().toLocaleUpperCase('en'), bond = d.kind === 'instruments' && d.type === 'Tahvil / bono', name = d.name.trim() || (bond ? code : '');
  if (bond && !code) return fail('Tahvilin kodunu girin.');
  if (d.kind === 'instruments' && d.method === 'tahvil' && !(terms(d).ctax >= 0 && terms(d).ctax <= 100)) return fail('Stopaj 0 ile 100 arasında olmalı.');
  if (code && S.instruments.some(x => x.id !== d.id && x.code === code)) return fail('Bu kod zaten tanımlı.');
  if (!name) return fail('Bir ad girin.');
  if (S[d.kind].some(x => x.id !== d.id && x.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) return fail('Bu ad zaten tanımlı.');
  const n = clone(), x = { ...(d.kind === 'instruments' && d.method === 'tahvil' ? terms(d) : {}), id: d.id || uid(), name, ...(d.kind === 'instruments' ? { type: d.type, method: d.method, cur: d.dcur, ...(code ? { code } : {}) } : {}) };
  const i = n[d.kind].findIndex(y => y.id === x.id); i < 0 ? n[d.kind].push(x) : n[d.kind][i] = x;
  if (waiting) { commit(n, `${name} kaydedildi`); return resume(d.kind, x); }
  closeDlg(); commit(n, `${name} kaydedildi`);
}

/* ---------- Dosyalar ---------- */
/* Dosyayı verir: deneme sayfasında Claude'un indirme izni, iPad'de paylaşma penceresi (Dosyalar'a Kaydet), diğerlerinde indirme.
   Kullanıcı vazgeçerse false döner. */
async function saveFile(filename, text, type) {
  try {
    if (window.claude) { downloads = downloads || await claude.use('downloads'); if (!downloads) throw 0; await downloads.save({ filename, data: new Blob([text], { type }) }); return true; }
    const file = new File([text], filename, { type });
    if (APP && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  } catch {
    openDlg(`<div class="top"><h2 id="dlgt">Dosya kaydedilmedi</h2><button data-do="close">Kapat</button></div><p>Dilerseniz metni kopyalayıp ${esc(filename)} adıyla saklayın.</p><textarea id="raw" rows="8" readonly aria-label="Dosya içeriği">${esc(text)}</textarea><div class="act"><button class="go" data-do="copy">Kopyala</button></div>`);
    return false;
  }
}
/* Yedekten yükleme: dosya seçerek ya da kopyalanan yedeği yapıştırarak. Sonuç pencerenin içinde yazar. */
function openRestore() {
  openDlg(`<div class="top"><h2 id="dlgt">Yedekten yükle</h2><button data-do="close">Vazgeç</button></div>
  <p><b>Yapıştırarak:</b> eski sayfada “Tanımlar” ekranında “Yedeği kopyala”ya dokunun, buraya dönüp kutuya uzun basın ve Yapıştır'ı seçin.</p>
  <textarea id="paste" rows="5" aria-label="Kopyalanan yedek" placeholder="Yedeği buraya yapıştırın" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
  <p class="err" id="r-msg" role="alert" hidden></p>
  <div class="act"><button class="go" data-do="paste">Yapıştırılanı yükle</button><button class="ln" data-do="pick">Dosya seç</button></div>`);
}
function restoreMsg(m) { if (!$('r-msg')) return; $('r-msg').textContent = m; $('r-msg').hidden = !m; }
function restoreText(x) {
  x = x.replace(/^\uFEFF/, '').trim();
  if (!x) return restoreMsg('Yedek boş görünüyor. Önce yedeği yapıştırın ya da dosyasını seçin.');
  let n = null;
  try { n = JSON.parse(x); } catch { return restoreMsg(x[0] === '{' ? 'Yedek eksik kopyalanmış görünüyor. Yeniden kopyalayıp yapıştırın. Kayıtlarınız değişmedi.' : 'Bu bir yedek değil. Kayıtlarınız değişmedi.'); }
  if (!valid(n)) return restoreMsg('Bu dosya geçerli bir yedek değil. Kayıtlarınız değişmedi.');
  n = H.migrate(n);
  const bad = problem(n); if (bad) return restoreMsg(`Yedekte tutarsız bir kayıt var: ${bad} Kayıtlarınız değişmedi.`);
  $('dlg').close(); commit(n, `Yedek yüklendi: ${n.txs.length} işlem`);
}
/* Panoya yazar; izin yoksa metni seçili bir kutuda gösterir */
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); return; } catch {}
  openDlg(`<div class="top"><h2 id="dlgt">Yedeği kopyalayın</h2><button data-do="close">Kapat</button></div><p>“Kopyala”ya dokunun. Olmazsa kutuya uzun basıp Tümünü Seç ve Kopyala'yı seçin.</p><textarea id="raw" rows="8" readonly aria-label="Yedek">${esc(text)}</textarea><div class="act"><button class="go" data-do="copy">Kopyala</button></div>`);
}
function csv() {
  const c = x => { let t = String(x ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }, n = x => x == null ? '' : String(x).replace('.', ',');
  return '\ufeff' + [['Tarih', 'Yön', 'Enstrüman', 'Kod', 'Tür', 'Platform', 'Tutar', 'Para birimi', 'İşlem kuru', 'Adet', 'Nominal', 'Faiz %', 'Stopaj %', 'Vade', 'Açılış maliyeti', 'Not'],
    ...[...S.txs].sort((a, b) => a.date < b.date ? -1 : 1).map(t => [dt(t.date), sideOf(t), S.instruments.find(i => i.id === t.ins).name, ins(t.ins).code, ins(t.ins).type, plat(t.plat).name, n(t.amount), t.cur, n(t.fx), n(t.qty), n(t.nominal), n(t.rate), n(t.tax), t.maturity ? dt(t.maturity) : '', n(t.cost), t.note])].map(r => r.map(c).join(';')).join('\r\n');
}
const DO = {
  new: () => openTx(), open: () => openTx(null, 'acilis'), close: closeDlg, 'goto-tanim': () => go('tanim'), 'goto-guncel': () => go('guncel'),
  undo: () => { S = $('toast').undo; saveOk = store.save(S); $('toast').hidden = true; render(); },
  newins: () => { waiting = draft; openDef('instruments'); }, newplat: () => { waiting = draft; openDef('platforms'); },
  tobond: () => { const keep = draft; commit(H.toBond(clone(), keep.ins), 'Enstrüman tahvile çevrildi'); draft = keep; loadTerms(draft); drawTx('nominal'); },
  todep: () => { const keep = draft; commit(H.toDeposit(clone(), keep.ins), 'Enstrüman mevduata çevrildi'); draft = keep; drawTx('rate'); },
  deltx: () => { const n = clone(); n.txs = n.txs.filter(t => t.id !== draft.id && t.of !== draft.id); const e = problem(n); if (e) return fail(e); closeDlg(); commit(n, 'İşlem silindi'); },
  deldef: () => { const n = clone(), { kind, id, name } = draft; n[kind] = n[kind].filter(x => x.id !== id); if (kind === 'instruments') for (const k of ['prices', 'values']) n[k] = n[k].filter(x => x.ins !== id); closeDlg(); commit(n, `${name} silindi`); },
  delcur: el => { const c = el.dataset.c; if (S.base === c || S.txs.some(t => t.cur === c) || S.instruments.some(i => i.cur === c)) return toast(`${c} kullanımda olduğu için silinemez`); const n = clone(); n.currencies = n.currencies.filter(x => x !== c); n.fx = n.fx.filter(f => f.cur !== c); commit(n, `${c} silindi`); },
  clear: () => { ui.plat = ''; ui.tab = 'tanim'; commit(H.empty(), 'Örnekler silindi, kendi listenizi ekleyebilirsiniz'); },
  wipe: () => openDlg('<h2 id="dlgt">Tüm kayıtlar silinsin mi?</h2><p>İşlemler, tanımlar, fiyatlar ve kurlar silinir. Önce yedek almanızı öneririz.</p><div class="act"><button class="go" data-do="wipeyes">Tümünü sil</button><button class="ln" data-do="close">Vazgeç</button></div>'),
  wipeyes: () => { closeDlg(); ui.plat = ''; commit(H.empty(), 'Tüm kayıtlar silindi'); },
  backup: async () => { if (await saveFile(`yatirim-yedek-${today()}.json`, JSON.stringify(S, null, 1), 'application/json')) { try { localStorage.setItem(BACKUP, today()); } catch {} if (APP) { render(); toast('Yedek alındı'); } } },
  csv: () => saveFile(`yatirim-islemler-${today()}.csv`, csv(), 'text/csv'), restore: openRestore, pick: () => $('file').click(), paste: () => restoreText($('paste').value),
  copyBackup: () => copyText(JSON.stringify(S), 'Yedek kopyalandı. Uygulamada “Yedekten yükle”ye dokunup yapıştırın.'),
  copy: async () => {
    const el = $('raw'); let ok = false;
    try { await navigator.clipboard.writeText(el.value); ok = true; } catch { el.focus(); el.setSelectionRange(0, el.value.length); try { ok = document.execCommand('copy'); } catch {} }
    if (ok) { $('dlg').close(); toast('Kopyalandı'); }
  }
};

/* ---------- Çizim ve olaylar ---------- */
const VIEWS = { ozet, islem, guncel, tanim };
const go = tab => { ui.tab = tab; render(); scrollTo(0, 0); };
function render() {
  if (ui.plat && !S.platforms.some(p => p.id === ui.plat)) ui.plat = '';
  document.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('view').innerHTML = (saveOk ? '' : '<div class="band"><div class="note" style="margin-top:12px"><span>Bu tarayıcı kayıt tutmaya izin vermiyor. Girdikleriniz sayfa kapanınca kaybolur.</span></div></div>') +
    (S.sample ? '<div class="sea"><div class="band"><div class="note"><span>Şu an örnek veriler görünüyor; tutarlar ve fiyatlar gerçek değildir.</span><button class="link" data-do="clear">Örnekleri sil ve başla</button></div></div></div>' : '') + VIEWS[ui.tab]();
  drawChart();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'), d = b && b.dataset;
  if (b && b.disabled) return;
  if (d && d.tab) go(d.tab);
  else if (d && d.do) DO[d.do](b);
  else if (d && d.dim) { ui.dim = d.dim; const y = scrollY; render(); scrollTo(0, y); }
  else if (d && d.edit) openTx(d.edit);
  else if (d && d.def) openDef(d.def, d.id, d.type);
  else if (d && d.del) { const n = clone(); n[d.del].splice(+d.i, 1); commit(n, 'Kayıt silindi'); }
  else if (!b) { const r = e.target.closest('tr[data-tx]'); if (r) openTx(r.dataset.tx); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'txf') saveTx(!!e.submitter && e.submitter.value === 'next');
  if (e.target.id === 'deff') saveDef();
  if (e.target.id === 'upd') saveUpdates();
  if (e.target.id === 'curf') {
    const c = $('c-code').value.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) return toast('Üç harfli bir kod yazın, örneğin JPY');
    if (S.currencies.includes(c)) return toast(`${c} zaten tanımlı`);
    const n = clone(); n.currencies.push(c); commit(n, `${c} eklendi`);
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'f-q') { ui.q = t.value; $('txbody').innerHTML = txRows(); return; }
  if (!draft || !$('dlg').contains(t)) return;
  draft[t.name === 'side' ? 'side' : t.id] = t.value;
  if (t.id === 'amount') draft.amountSet = true;
  if (draft.kind === 'tx' && $('term')) {
    if (t.id === 'term' || t.id === 'date') { const n = +draft.term; if (draft.date && Number.isInteger(n) && n > 0 && n < 20000) $('maturity').value = draft.maturity = H.addDays(draft.date, n); else if (t.id === 'term') $('maturity').value = draft.maturity = ''; }
    if (t.id === 'maturity') { const n = draft.date && draft.maturity ? H.days(draft.date, draft.maturity) : 0; $('term').value = draft.term = n > 0 ? String(n) : ''; }
  }
  if (t.id === 'name' && draft.kind === 'instruments' && !draft.id && !draft.typeSet) {
    const ty = H.looksDeposit(t.value) ? (/dolar|euro|avro|döviz|usd|eur|gbp|chf/i.test(t.value) ? 'Vadeli döviz mevduatı' : 'Vadeli TL mevduatı') : /vadesiz/i.test(t.value) ? 'Vadesiz mevduat' : 'Yatırım fonu';
    if (ty !== draft.type) { setType(ty); $('type').value = ty; $('method').value = draft.method; $('dcur').value = draft.dcur; defHint(); }
  }
  if (draft.kind === 'tx' && t.tagName === 'INPUT' && t.type !== 'radio') liveTx();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'f-period') { ui.period = t.value; render(); }
  if (t.id === 'f-plat') { ui.plat = t.value; render(); }
  if (t.id === 'f-side') { ui.side = t.value; $('txbody').innerHTML = txRows(); }
  if (t.id === 'f-base') { S.base = t.value; saveOk = store.save(S); render(); }
  if (t.id === 'file') {
    const f = t.files[0]; if (!f) return;
    restoreMsg(`${f.name} okunuyor…`);
    f.text().then(restoreText, () => restoreMsg('Dosya okunamadı. iCloud\'da duruyorsa önce Dosyalar\'da indirin ya da yedeği aşağıya yapıştırın.')).finally(() => { t.value = ''; });
  }
  if (!draft || !$('dlg').contains(t)) return;
  if (t.dataset.num != null) { const x = H.parseNum(t.value); if (!isNaN(x)) t.value = draft[t.id] = nf(x, 8); }
  if (t.name === 'ckind') { draft.freq = t.value === 'yok' ? '0' : draft.cur === 'TRY' || draft.dcur === 'TRY' ? '182' : '6'; draft.kind === 'tx' ? drawTx(t.id) : drawDef(); $(t.id).focus(); return; }
  if (draft.kind === 'tx') {
    if (t.id === 'ins') { draft.lot = ''; if (draft.ins) draft.cur = ins(draft.ins).cur; loadTerms(draft); }
    if (t.name === 'side') draft.lot = '';
    if (t.id === 'lot') fillLot();
    if (t.id === 'date' && draft.lot) { fillLot(); $('amount').value = draft.amount; }
    if (['ins', 'lot', 'cur', 'plat', 'freq'].includes(t.id) || t.name === 'side') drawTx(t.id);
  } else if (t.id === 'type') { if (!draft.id || !S.txs.some(x => x.ins === draft.id)) setType(t.value); draft.typeSet = true; drawDef(); $('type').focus(); }
});
document.addEventListener('change', e => { if (e.target.id === 'method') { drawDef(); $('method').focus(); } });
document.addEventListener('focusout', e => { if (e.target.id === 'date') refreshAccts(); });
$('dlg').addEventListener('close', () => { if ($('dlg').open) return; draft = null; waiting = null; });
document.addEventListener('toggle', e => { if (e.target.id === 'cashd') ui.cash = e.target.open; }, true);
document.addEventListener('pointermove', pickSlice); document.addEventListener('pointerdown', pickSlice);
document.addEventListener('pointermove', hoverChart); document.addEventListener('pointerdown', hoverChart);
document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest('#chart') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#chart'))) drawChart(); });
let lastW = 0;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; drawChart(); } });

const start = d => {
  if (d && d.ui) ui = { ...ui, ...d.ui };
  render();
  if (d && d.upd) for (const [id, v] of d.upd) if ($(id)) $(id).value = v;
  if (d && d.draft) { draft = d.draft; waiting = d.waiting || null; draft.kind === 'tx' ? drawTx() : drawDef(); }
};
/* Geçmiş kurlar: cihazda saklanan liste ile programla gelen kurlar.json birleştirilir. TCMB'ye bağlanılmaz; yeni günler elle girilir. */
const RATES = 'yatirim-takip-kur';
let rateList = [];
function useRates(list) {
  rateList = list; if (!H.setOfficial(list)) return;
  try { localStorage.setItem(RATES, JSON.stringify(list)); } catch {}
  if (!draft && ![...document.querySelectorAll('#upd input')].some(i => i.value) && document.activeElement?.id !== 'f-q') { const y = scrollY; render(); scrollTo(0, y); }
}
try { rateList = JSON.parse(localStorage.getItem(RATES)) || []; H.setOfficial(rateList); } catch { rateList = []; }
async function loadRates() {
  try {
    const res = await fetch('kurlar.json', { cache: 'no-cache' });
    if (res.ok) { const list = await res.json(); if (list.length) useRates(H.mergeRates(list, rateList.filter(x => x.date > list[list.length - 1].date || S.currencies.some(c => x[c] > 0 && !(list.find(y => y.date === x.date) || {})[c])))); }
  } catch {}
}
if (APP) {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
const hot = window.claude && claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ ui, draft, waiting, upd: [...document.querySelectorAll('#upd input,#u-date')].map(i => [i.id, i.value]) }));
hot && hot.ready ? hot.ready(start) : start(hot && hot.data);
if (rescued) toast('Eski kayıt okunamadı ve ayrı saklandı. Yedeğiniz varsa Tanımlar ekranından yükleyin.');
loadRates();
}
