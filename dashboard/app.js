// Token Radar dashboard (radar-2). Reads window.RADAR from data.js beside dashboard/.
// No network, no framework, no external font: every number on screen comes from data.js
// plus the fitted category table below. The page recomputes every row's implied value
// from the snapshot figures (methodology section 9) and self-checks it against the board.
(function () {
  'use strict';

  // ---- Fitted category table (methodology section 2) ----
  // [category, live comps n, median mcap/TVL, applied multiple]. Categories with fewer
  // than 3 live comps, or none, are absent here and fall back to the global median.
  var CATT = [
    ['Cross Chain Bridge', 4, 1.2205, 0.6363],
    ['Canonical Bridge', 8, 0.7464, 0.5243],
    ['Privacy', 3, 0.9691, 0.4690],
    ['Basis Trading', 8, 0.4822, 0.3617],
    ['Dexs', 11, 0.3424, 0.2882],
    ['RWA', 9, 0.2748, 0.2370],
    ['CDP', 3, 0.1687, 0.1688],
    ['Indexes', 3, 0.1477, 0.1609],
    ['Lending', 15, 0.1324, 0.1415],
    ['Yield', 13, 0.1206, 0.1340],
    ['Bridge', 8, 0.0884, 0.1194],
    ['Yield Aggregator', 5, 0.0504, 0.1096],
    ['Onchain Capital Allocator', 3, 0.0059, 0.1078],
    ['Liquid Staking', 11, 0.0343, 0.0764]
  ];
  var CAT = {};
  CATT.forEach(function (c) { CAT[c[0]] = c[3]; });

  // The 40 watchlist slugs, as the snapshot lists them. Membership is data, not a rule.
  var WL = {};
  ['armitage-by-wintermute', 'axis', 'b14g', 'bittensor-dtao', 'clearstar', 'curvance',
    'doppler-finance', 'ember', 'firelight', 'galaxy-curation', 'gami-labs', 'gauntlet',
    'hive-protocol', 'hyperithm', 'infinifi', 'k3-capital', 'keyrock', 'lagoon',
    'lightning-network', 'lofty', 'mezo-earn', 'noble', 'nonce-capital', 'onre', 'opentrade',
    'plume-vaults', 'r25', 'reti-pooling', 'rockawayx', 'saturn', 'steakhouse-financial',
    'symbiotic', 'tori-finance', 'tulipa-capital', 'tydro', 'upshift', 'usdd', 'valos',
    'veda', 'yuzu-money'].forEach(function (s) { WL[s] = true; });

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var r4 = function (n) { return Math.round(n * 1e4) / 1e4; };

  // Recompute one row exactly as lib/model.ts scores it (methodology section 9):
  // category multiple from the fitted table (else the global median), growth clamped
  // to [-30, 60] and weighted 0.5, maturity from age, launch factor rounded to 4dp
  // (the model rounds the launch factor; growth and maturity keep full precision).
  function recompute(row, model) {
    var mult = CAT[row.category] !== undefined ? CAT[row.category] : model.base_multiple;
    var growth = clamp(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, model.growth_floor, model.growth_cap);
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var ageScore = row.age_days === null || row.age_days === undefined ? 0.5 : r4(clamp(1 - Math.abs(row.age_days - model.launch_age_peak_days) / model.launch_age_peak_days, 0, 1));
    var chainScore = Math.min(row.chains.length, 5) / 5;
    var launch = r4(model.launch_floor + model.launch_weight_age * ageScore + model.launch_weight_chains * chainScore);
    var implied = Math.max(1, Math.round(row.tvl_usd * mult * growthMult * maturity * launch));
    var sample = 0, median = model.base_multiple;
    CATT.forEach(function (c) { if (c[0] === row.category) { sample = c[1]; median = c[2]; } });
    return { multiple: mult, sample: sample, median: median, growthPct: growth, growthMult: growthMult, maturityMult: maturity, ageScore: ageScore, chainScore: chainScore, launch: launch, implied: implied };
  }
  function checkRows(rows, model) {
    var ok = 0, bad = [];
    rows.forEach(function (r) { if (recompute(r, model).implied === r.implied_value_usd) ok++; else bad.push(r.slug); });
    return { ok: ok, total: rows.length, bad: bad };
  }

  // ---- Farm plan: the same derivation as lib/model.ts farmSteps ----
  // Capital follows TVL, gas follows the main chain's name, hold follows age.
  // No protocol name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasPerTx(chain) {
    var c = chain.toLowerCase();
    if (c.indexOf('ethereum') >= 0) return { usd: 4, label: 'about $4 of gas per transaction on Ethereum mainnet' };
    if (c.indexOf('solana') >= 0) return { usd: 0.05, label: 'under $0.05 of gas per transaction on Solana' };
    if (c.indexOf('bitcoin') >= 0) return { usd: 2, label: 'about $2 of network fees per transaction on Bitcoin' };
    if (c.indexOf('tron') >= 0) return { usd: 1, label: 'about $1 of energy fees per transaction on Tron' };
    var low = ['arbitrum', 'optimism', 'base', 'polygon', 'avalanche', 'binance', 'bnb', 'linea', 'scroll', 'zksync', 'starknet', 'mantle', 'blast', 'mode', 'ink', 'unichain', 'sonic', 'berachain', 'monad', 'hyperliquid', 'sui', 'aptos', 'plume', 'katana', 'arc', 'tempo', 'stable'];
    for (var i = 0; i < low.length; i++) if (c.indexOf(low[i]) >= 0) return { usd: 0.5, label: 'under $0.50 of gas per transaction on this low-fee chain' };
    return { usd: 1, label: 'about $1 of gas per transaction' };
  }
  function weeklyGas(chain) {
    var w = gasPerTx(chain).usd * 2;
    if (w < 0.2) return 'under $0.10 of gas a week';
    if (w < 1) return 'under $1 of gas a week';
    return 'about $' + Math.round(w) + ' of gas a week';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + n + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + n + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + n + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + n + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + n + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + n + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + n + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' into a ' + n + ' basis vault on ' + chain + ' and keep the position open.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + n + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + n + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + ' of the ' + n + ' index token on ' + chain + ' and hold it.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + n + " and use it in the chain's own apps.";
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + n + ' on ' + chain + '.';
    if (c.indexOf('governance') >= 0) return 'Deposit $' + capital + ' into ' + n + ' on ' + chain + ' and vote in its next round.';
    if (c.indexOf('farm') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + n + ' farm on ' + chain + ' and keep the position open.';
    return 'Deposit $' + capital + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }
  function secondFor(p, chain, second) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $20 against the deposit, hold the loan for a week, then repay it in full.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return "Swap $25 through " + p.name + "'s main pool on " + chain + ' once a week, in addition to the liquidity position.';
    if (second !== null) return 'Repeat a $25 position once on ' + second + ", the protocol's second chain, so the wallet is active on two chains.";
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('basis') >= 0) return "Vote in the vault's next allocation round, or deposit a further $25, once a week.";
    return "Make one further qualifying action each week, such as a swap, a deposit or a vote in the protocol's app.";
  }
  function stepText(s) {
    var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
    if (t.length > 600) t = t.slice(0, 596) + '...';
    if (t.length < 20) t = t + " Hold the position and check the protocol's own page.";
    return t;
  }
  function farmSteps(p) {
    var chain = chainOf(p), second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    var capital = capitalFor(p), hold = holdFor(p.age_days), gas = gasPerTx(chain);
    var unwind = gas.usd >= 4 ? 8 : gas.usd >= 1 ? 4 : 1;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'no cost to create the wallet', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas.label, time: '15 minutes to set up' },
      { text: secondFor(p, chain, second), cost: second !== null ? '$25 of capital and ' + gasPerTx(second).label : weeklyGas(chain), time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log, then unwind in reverse order and keep the receipts.', cost: 'about $' + unwind + ' of gas to unwind', time: '10 minutes to unwind' }
    ].map(stepText);
  }

  // Node test hook: require() this file and check recompute/farmSteps against board.json.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { recompute: recompute, farmSteps: farmSteps, checkRows: checkRows, CATT: CATT };
  }

  var DATA = (typeof window !== 'undefined' && window.RADAR) || null;
  if (!DATA || typeof document === 'undefined') return;

  var state = { q: '', cat: 'all', chain: 'all', scope: 'all', tab: 'board', sort: 'rank', dir: 1, sel: null };
  var app = document.getElementById('app');
  var dialog = document.getElementById('detail');
  var usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var numFmt = new Intl.NumberFormat('en-US');

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFull.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function fmtDate(s) { return s || 'unknown'; }
  function h(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function opt(value, label, selected) {
    var o = h('option', null, label);
    o.value = value;
    if (selected) o.selected = true;
    return o;
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && !WL[r.slug]) return false;
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, r.chains.join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  var SORTS = {
    rank: function (a, b) { return a.rank - b.rank; },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    growth: function (a, b) { return (b.change_7d === null ? -Infinity : b.change_7d) - (a.change_7d === null ? -Infinity : a.change_7d); },
    age: function (a, b) { return (b.age_days === null ? -Infinity : b.age_days) - (a.age_days === null ? -Infinity : a.age_days); },
    implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    name: function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }
  };
  var SORT_DIR = { rank: 1, tvl: 1, growth: 1, age: 1, implied: 1, name: 1 };
  function sortedRows(list) {
    var cmp = SORTS[state.sort] || SORTS.rank;
    return list.slice().sort(function (a, b) {
      var d = cmp(a, b) * state.dir * SORT_DIR[state.sort];
      return d !== 0 ? d : (a.slug < b.slug ? -1 : 1);
    });
  }

  function rankBadge(rank) {
    var b = h('span', 'rank' + (rank <= 3 ? ' top' + rank : ''), String(rank));
    return b;
  }
  function boardTable() {
    var list = sortedRows(visibleRows());
    var wrap = h('div', 'panel');
    var count = document.getElementById('count');
    count.textContent = list.length + ' of ' + DATA.board_size + ' rows' + (state.scope === 'watchlist' ? ' (watchlist only)' : '');
    if (list.length === 0) {
      var empty = h('div', 'empty');
      empty.appendChild(h('h2', null, 'No protocol matches that filter'));
      empty.appendChild(h('p', 'sub', 'Clear the search or pick another category or chain to see the board again.'));
      var clr = h('button', 'button primary', 'Clear filters');
      clr.type = 'button';
      clr.addEventListener('click', function () { state.q = ''; state.cat = 'all'; state.chain = 'all'; state.scope = 'all'; document.getElementById('q').value = ''; syncControls(); syncHash(); renderBoard(); });
      empty.appendChild(clr);
      wrap.appendChild(empty);
      return wrap;
    }
    var max = 0;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var tableWrap = h('div', 'table-wrap');
    var table = document.createElement('table');
    var cap = h('caption', 'sub', 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.');
    table.appendChild(cap);
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    [['rank', 'Rank'], ['name', 'Protocol'], ['tvl', 'TVL'], ['growth', '7d'], ['age', 'Age'], ['implied', 'Implied value']].forEach(function (pair) {
      var th = document.createElement('th');
      th.scope = 'col';
      var btn = h('button', 'thbtn', pair[1] + (state.sort === pair[0] ? (state.dir * SORT_DIR[pair[0]] < 0 ? ' \u25B2' : ' \u25BC') : ''));
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Sort by ' + pair[1]);
      btn.addEventListener('click', function () {
        if (state.sort === pair[0]) state.dir = -state.dir;
        else { state.sort = pair[0]; state.dir = 1; }
        renderBoard();
      });
      th.appendChild(btn);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = document.createElement('tbody');
    list.forEach(function (r) {
      var tr = document.createElement('tr');
      if (state.sel === r.slug) tr.setAttribute('data-selected', 'true');
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } });
      var tdR = h('td', 'num');
      tdR.appendChild(rankBadge(r.rank));
      tr.appendChild(tdR);
      var tdN = document.createElement('td');
      var nm = h('div', 'name');
      var b = h('b', null, r.name);
      nm.appendChild(b);
      var sub = h('span', 'sub', (r.category || 'Other') + ' \u00B7 ' + (r.chains.length ? r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') : 'no chain listed'));
      nm.appendChild(sub);
      if (WL[r.slug]) nm.appendChild(h('span', 'wl', 'WATCHLIST'));
      tdN.appendChild(nm);
      tr.appendChild(tdN);
      tr.appendChild(h('td', 'num', fmtUsd(r.tvl_usd)));
      var g = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      tr.appendChild(h('td', 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), g));
      tr.appendChild(h('td', 'num', fmtAge(r.age_days)));
      var tdI = document.createElement('td');
      var imp = h('div', 'implied');
      var bar = h('div', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      var fill = h('i');
      fill.style.width = Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%';
      bar.appendChild(fill);
      imp.appendChild(bar);
      imp.appendChild(h('span', 'num', fmtUsd(r.implied_value_usd)));
      tdI.appendChild(imp);
      tr.appendChild(tdI);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    wrap.appendChild(tableWrap);
    return wrap;
  }

  function liveTable() {
    var wrap = h('div', 'panel');
    var max = DATA.live[0] ? DATA.live[0].mcap_usd : 1;
    var tableWrap = h('div', 'table-wrap');
    var table = document.createElement('table');
    table.appendChild(h('caption', 'sub', 'Already trading, largest market cap first. Market cap is a fact, not a model \u2014 these 24 are set aside from the pre-token ranking.'));
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Protocol', 'TVL', '7d', 'Market cap', 'Mcap / TVL'].forEach(function (t) { var th = document.createElement('th'); th.scope = 'col'; th.textContent = t; hr.appendChild(th); });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = document.createElement('tbody');
    DATA.live.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.className = 'live-row';
      var tdN = document.createElement('td');
      var nm = h('div', 'name');
      nm.appendChild(h('b', null, r.name));
      nm.appendChild(h('span', 'sub', (r.category || 'Other') + ' \u00B7 ' + (r.chains.length ? r.chains.slice(0, 2).join(', ') : 'no chain listed')));
      tdN.appendChild(nm);
      tr.appendChild(tdN);
      tr.appendChild(h('td', 'num', fmtUsd(r.tvl_usd)));
      tr.appendChild(h('td', 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), fmtPct(r.change_7d)));
      var tdM = document.createElement('td');
      var imp = h('div', 'implied');
      var bar = h('div', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      var fill = h('i');
      fill.style.width = Math.max(2, Math.round(((r.mcap_usd || 0) / max) * 100)) + '%';
      bar.appendChild(fill);
      imp.appendChild(bar);
      imp.appendChild(h('span', 'num', fmtUsd(r.mcap_usd)));
      tdM.appendChild(imp);
      tr.appendChild(tdM);
      var ratio = r.mcap_usd !== null && r.tvl_usd > 0 ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '\u00D7' : 'n/a';
      tr.appendChild(h('td', 'num', ratio));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    wrap.appendChild(tableWrap);
    return wrap;
  }

  function kvRow(label, value) {
    var d = h('div', 'kv');
    d.appendChild(h('span', null, label));
    var b = h('b', 'num', value);
    d.appendChild(b);
    return d;
  }
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.sel = slug;
    syncHash();
    var c = recompute(row, DATA.model);
    dialog.textContent = '';
    var head = h('div', 'detail-head');
    var ht = h('div');
    ht.appendChild(h('span', 'brand-name', 'Rank ' + row.rank + ' of ' + DATA.board_size + (WL[row.slug] ? ' \u00B7 Watchlist' : ' \u00B7 Early row')));
    var title = h('h2', null, row.name);
    title.id = 'detail-title';
    ht.appendChild(title);
    ht.appendChild(h('p', 'sub', (row.category || 'Other') + ' on ' + (row.chains.length ? row.chains.join(', ') : 'no chain listed')));
    head.appendChild(ht);
    var close = h('button', 'close', 'Close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close details');
    close.addEventListener('click', function () { dialog.close(); });
    head.appendChild(close);
    dialog.appendChild(head);

    var big = h('div', 'bigval');
    big.appendChild(h('span', 'sub', 'Implied value (recomputed in this page)'));
    big.appendChild(h('b', 'num', usdFull.format(c.implied)));
    dialog.appendChild(big);

    var sec = h('section', 'detail-section');
    sec.appendChild(h('h3', null, 'Model breakdown'));
    var eq = h('div', 'equation');
    eq.appendChild(kvRow('TVL', usdFull.format(row.tvl_usd)));
    var catNote = c.sample >= 3
      ? c.multiple.toFixed(4) + '\u00D7 \u2014 ' + row.category + ', fitted from ' + c.sample + ' live comps (median ' + c.median.toFixed(4) + '\u00D7)'
      : c.multiple.toFixed(4) + '\u00D7 \u2014 ' + (row.category || 'Other') + ', global median (fewer than 3 live comps)';
    eq.appendChild(kvRow('Category multiple', catNote));
    eq.appendChild(kvRow('7d growth', fmtPct(row.change_7d) + ' \u2192 \u00D7' + r4(c.growthMult).toFixed(4)));
    eq.appendChild(kvRow('Maturity', (row.age_days === null ? 'age unknown, 365d assumed' : row.age_days + ' days') + ' \u2192 \u00D7' + r4(c.maturityMult).toFixed(4)));
    eq.appendChild(kvRow('Launch factor', 'age score ' + c.ageScore.toFixed(4) + ' \u00B7 chain score ' + c.chainScore.toFixed(2) + ' (' + row.chains.length + ' chains) \u2192 \u00D7' + c.launch.toFixed(4)));
    eq.appendChild(kvRow('Implied value', usdFull.format(c.implied)));
    sec.appendChild(eq);
    var match = c.implied === row.implied_value_usd;
    sec.appendChild(h('p', 'sub', 'The page recomputes this row as ' + usdFull.format(c.implied) + (match ? ', the same number board.json carries.' : ', which differs from the board value ' + usdFull.format(row.implied_value_usd) + ' \u2014 the data would be stale.') + ' The launch factor is a stated heuristic weight, not a probability: nothing in the snapshot says whether or when a token will launch.'));
    sec.appendChild(h('p', 'sub', 'Listed ' + fmtDate(row.listed_at) + ' \u00B7 age ' + (row.age_days === null ? 'unknown' : row.age_days + ' days') + ' \u00B7 slug ' + row.slug));
    dialog.appendChild(sec);

    var farm = h('section', 'detail-section');
    farm.appendChild(h('h3', null, 'Farm plan \u2014 6 steps'));
    var ol = h('ol', 'steps');
    farmSteps(row).forEach(function (s) {
      var at = s.indexOf(' Cost: ');
      var li = document.createElement('li');
      li.appendChild(h('b', null, at >= 0 ? s.slice(0, at) : s));
      if (at >= 0) li.appendChild(h('span', 'cost', s.slice(at + 1)));
      ol.appendChild(li);
    });
    farm.appendChild(ol);
    farm.appendChild(h('p', 'sub', 'Capital follows TVL, gas follows the main chain, the hold follows age. Never pay to claim: use only the link the protocol itself publishes.'));
    dialog.appendChild(farm);

    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
    renderBoard();
  }

  function renderModel() {
    var m = DATA.model;
    var f = document.getElementById('formula');
    f.textContent = 'implied = round( tvl_usd \u00D7 category_multiple \u00D7 (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 \u00D7 ' + m.growth_weight + ') \u00D7 (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' \u00D7 ' + m.maturity_range + ') \u00D7 launch_factor )';
    var note = document.getElementById('formula-note');
    note.textContent = 'Age is whole days from listed_at to the snapshot date ' + DATA.as_of + '; unknown age uses ' + m.unknown_age_days + ' days. Missing 7d growth counts as 0%. The launch factor is rounded to 4 decimal places, as in the model; growth and maturity keep full precision. Launch factor = ' + m.launch_floor + ' + ' + m.launch_weight_age + ' \u00D7 age_score + ' + m.launch_weight_chains + ' \u00D7 chain_score, where the age score humps at ' + m.launch_age_peak_days + ' days and the chain score is min(chains, 5) / 5.';
    var body = document.getElementById('catbody');
    body.textContent = '';
    CATT.forEach(function (c) {
      var tr = document.createElement('tr');
      tr.appendChild(h('td', null, c[0]));
      tr.appendChild(h('td', 'num', String(c[1])));
      tr.appendChild(h('td', 'num', c[2].toFixed(4) + '\u00D7'));
      tr.appendChild(h('td', 'num', c[3].toFixed(4) + '\u00D7'));
      body.appendChild(tr);
    });
    var tr = document.createElement('tr');
    tr.className = 'fallback';
    tr.appendChild(h('td', null, 'All other categories (fewer than 3 live comps)'));
    tr.appendChild(h('td', 'num', '\u2014'));
    tr.appendChild(h('td', 'num', '\u2014'));
    tr.appendChild(h('td', 'num', m.base_multiple.toFixed(4) + '\u00D7'));
    body.appendChild(tr);
    var top = DATA.rows[0];
    if (top) {
      var c = recompute(top, DATA.model);
      document.getElementById('worked').textContent = 'Worked example \u2014 rank 1, ' + top.name + ': ' + usdFull.format(top.tvl_usd) + ' \u00D7 ' + c.multiple.toFixed(4) + ' \u00D7 ' + r4(c.growthMult).toFixed(4) + ' \u00D7 ' + r4(c.maturityMult).toFixed(4) + ' \u00D7 ' + c.launch.toFixed(4) + ' = ' + usdFull.format(c.implied) + '.';
    }
  }

  function renderBoard() {
    var host = document.getElementById('board-host');
    host.textContent = '';
    host.appendChild(state.tab === 'live' ? liveTable() : boardTable());
    document.getElementById('tab-board').setAttribute('aria-pressed', state.tab === 'board' ? 'true' : 'false');
    document.getElementById('tab-live').setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
    document.getElementById('count').textContent = state.tab === 'live'
      ? DATA.live_size + ' live-token protocols (not ranked)'
      : document.getElementById('count').textContent;
    app.setAttribute('aria-busy', 'false');
  }

  function syncControls() {
    document.getElementById('q').value = state.q;
    document.getElementById('category').value = state.cat;
    document.getElementById('chain').value = state.chain;
    document.getElementById('scope-all').setAttribute('aria-pressed', state.scope === 'all' ? 'true' : 'false');
    document.getElementById('scope-watchlist').setAttribute('aria-pressed', state.scope === 'watchlist' ? 'true' : 'false');
  }

  function syncHash() {
    var hash;
    if (state.sel) hash = '#/protocol/' + state.sel;
    else if (state.tab === 'live') hash = '#/live';
    else if (state.cat !== 'all' || state.chain !== 'all' || state.q) {
      var p = new URLSearchParams();
      if (state.cat !== 'all') p.set('category', state.cat);
      if (state.chain !== 'all') p.set('chain', state.chain);
      if (state.q) p.set('q', state.q);
      hash = '#/filter?' + p.toString();
    } else hash = '#/board';
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }

  function parseHash() {
    var raw = window.location.hash.replace(/^#\/?/, '');
    state.sel = null;
    if (!raw || raw === 'board') {
      state.tab = 'board'; state.q = ''; state.cat = 'all'; state.chain = 'all'; state.scope = 'all';
      return;
    }
    if (raw === 'live') { state.tab = 'live'; return; }
    if (raw.indexOf('protocol/') === 0) {
      state.tab = 'board';
      state.sel = decodeURIComponent(raw.slice('protocol/'.length).split('?')[0].split('/')[0]);
      return;
    }
    if (raw.indexOf('filter') === 0) {
      state.tab = 'board';
      var qi = raw.indexOf('?');
      if (qi >= 0) {
        var p = new URLSearchParams(raw.slice(qi + 1));
        if (p.get('category')) state.cat = p.get('category');
        if (p.get('chain')) state.chain = p.get('chain');
        if (p.get('q')) state.q = p.get('q');
        if (p.get('scope')) state.scope = p.get('scope');
      }
      return;
    }
  }

  function init() {
    // Self-check, shown at the top of the page: recompute every row, count matches.
    var check = checkRows(DATA.rows, DATA.model);
    var sc = document.getElementById('selfcheck');
    if (check.ok === check.total) {
      sc.textContent = 'Model self-check: ' + check.ok + '/' + check.total + ' rows recompute to the board value \u00B7 radar-2 \u00B7 snapshot ' + DATA.as_of;
      sc.classList.add('ok');
    } else {
      sc.textContent = 'Model self-check FAILED: ' + check.ok + '/' + check.total + ' rows match (' + check.bad.slice(0, 5).join(', ') + ')';
      sc.classList.add('bad');
    }
    document.getElementById('stat-watch').textContent = DATA.watchlist_size + ' / ' + DATA.watchlist_size;
    document.getElementById('stat-board').textContent = String(DATA.board_size);
    document.getElementById('stat-early').textContent = String(DATA.early_size);
    document.getElementById('stat-live').textContent = String(DATA.live_size);
    document.getElementById('floor-note').textContent = 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.';

    var cats = {};
    DATA.rows.forEach(function (r) { var k = r.category || 'Other'; cats[k] = (cats[k] || 0) + 1; });
    var catSel = document.getElementById('category');
    Object.keys(cats).sort().forEach(function (c) { catSel.appendChild(opt(c, c + ' (' + cats[c] + ')')); });
    var chains = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (ch) { chains[ch] = (chains[ch] || 0) + 1; }); });
    var chainSel = document.getElementById('chain');
    Object.keys(chains).sort(function (a, b) { return chains[b] - chains[a] || (a < b ? -1 : 1); }).forEach(function (ch) { chainSel.appendChild(opt(ch, ch + ' (' + chains[ch] + ')')); });

    document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; state.tab = 'board'; syncHash(); renderBoard(); });
    catSel.addEventListener('change', function (e) { state.cat = e.target.value; state.tab = 'board'; syncHash(); renderBoard(); });
    chainSel.addEventListener('change', function (e) { state.chain = e.target.value; state.tab = 'board'; syncHash(); renderBoard(); });
    document.getElementById('scope-all').addEventListener('click', function () { state.scope = 'all'; state.tab = 'board'; syncHash(); syncControls(); renderBoard(); });
    document.getElementById('scope-watchlist').addEventListener('click', function () { state.scope = 'watchlist'; state.tab = 'board'; syncHash(); syncControls(); renderBoard(); });
    document.getElementById('tab-board').addEventListener('click', function () { state.tab = 'board'; state.sel = null; syncHash(); renderBoard(); });
    document.getElementById('tab-live').addEventListener('click', function () { state.tab = 'live'; state.sel = null; syncHash(); renderBoard(); });
    dialog.addEventListener('close', function () {
      state.sel = null;
      syncHash();
      renderBoard();
    });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    window.addEventListener('hashchange', function () {
      parseHash();
      syncControls();
      renderBoard();
      if (state.sel) openDetail(state.sel);
      else if (dialog.open) dialog.close();
    });

    parseHash();
    syncControls();
    renderModel();
    renderBoard();
    if (state.sel) openDetail(state.sel);
  }

  init();
})();
