/* EMEEG Online - End of the Sales, Sales Profit & Margin, Fast Moving items, Inventory (view only).
   The data comes from Aronium on the store PC, sent here by the EMEEG Sync app. */
(function () {
  'use strict';
  const CFG = window.EMEEG_CONFIG || {};
  const BASE = String(CFG.supabaseUrl || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  const KEY = CFG.supabaseKey || '';
  const TOKEN_KEY = 'emeeg_online_token';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const peso = (n) => '₱' + (Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (n) => (Number(n) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const niceDate = (s) => new Date(s + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
  const monthName = (m) => new Date(m + '-01T12:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* private mode */ } } };

  const ICON = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    eos: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    profit: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    fast: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    stock: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a4 4 0 010 8M22 21c0-3-2-5-4-5.5"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>'
  };
  const svg = (k) => `<svg class="i" viewBox="0 0 24 24">${ICON[k]}</svg>`;

  // ---------------------------------------------------------------- talking to Supabase
  let token = store.get(TOKEN_KEY);
  let me = null;      // { account, store }

  async function rpc(fn, args) {
    if (!BASE || !KEY) throw new Error('This website is not connected to Supabase yet (config.js).');
    let res;
    try {
      res = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {})
      });
    } catch (_) {
      throw new Error('No internet connection. Try again.');
    }
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (_) { body = text; }
    if (!res.ok) {
      const msg = (body && (body.message || body.error)) || res.statusText;
      if (/LOGIN_EXPIRED/.test(msg)) { logout(true); throw new Error('Please log in again.'); }
      if (res.status === 404 || /Could not find the function/.test(msg)) throw new Error('Supabase is not set up yet. Run the setup code from EMEEG Sync.');
      throw new Error(msg);
    }
    return body;
  }
  const call = (fn, args) => rpc(fn, { p_token: token, ...(args || {}) });

  // ---------------------------------------------------------------- small UI helpers
  function toast(msg, bad) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 2500);
  }
  async function attempt(fn, el) {
    if (el) el.classList.add('loading');
    try { return await fn(); } catch (e) { toast(e.message, true); return undefined; } finally { if (el) el.classList.remove('loading'); }
  }
  function ago(iso) {
    if (!iso) return 'never';
    const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  const late = (iso) => !iso || Date.now() - new Date(iso) > 15 * 60 * 1000;

  // ---------------------------------------------------------------- login / logout
  function showLogin() {
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#cfgWarn').hidden = !!(BASE && KEY);
    setTimeout(() => $('#lUser').focus(), 50);
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#lBtn'), err = $('#lErr');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Logging in…';
    try {
      const r = await rpc('eo_login', { p_username: $('#lUser').value, p_password: $('#lPass').value });
      if (!r || r.error || !r.token) throw new Error((r && r.error) || 'Could not log in');
      token = r.token;
      store.set(TOKEN_KEY, token);
      $('#lPass').value = '';
      await start();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Log in';
    }
  });
  function logout(silent) {
    if (token && !silent) rpc('eo_logout', { p_token: token }).catch(() => {});
    token = null;
    me = null;
    store.set(TOKEN_KEY, null);
    stopTimers();
    if (!silent) history.replaceState(null, '', location.pathname + location.search);
    showLogin();
  }

  // ---------------------------------------------------------------- shell + routing
  const can = (k) => me && me.account && me.account[k];
  function routes() {
    const r = [{ id: 'home', label: 'Home', icon: 'home' }];
    if (can('can_eos')) r.push({ id: 'eos', label: 'End of Sales', short: 'Sales', icon: 'eos' });
    if (can('can_profit')) r.push({ id: 'profit', label: 'Profit', icon: 'profit' });
    if (can('can_eos')) r.push({ id: 'fast', label: 'Fast Moving', short: 'Fast', icon: 'fast' });
    if (can('can_eos')) r.push({ id: 'stock', label: 'Inventory', short: 'Stock', icon: 'stock' });
    if (me.account.role === 'admin') r.push({ id: 'accounts', label: 'Accounts', icon: 'users' });
    r.push({ id: 'me', label: 'Me', icon: 'me' });
    return r;
  }
  function drawShell() {
    $('#storeName').textContent = (me.store && me.store.name) || CFG.storeName || 'EMEEG';
    const link = (r, short) => `<a href="#${r.id}" data-r="${r.id}">${svg(r.icon)}<span>${esc(short ? (r.short || r.label) : r.label)}</span></a>`;
    $('#tabs').innerHTML = routes().map((r) => link(r, false)).join('');
    // phones: Accounts is opened from the Me page, so the bottom bar stays readable
    $('#bottom').innerHTML = routes().filter((r) => r.id !== 'accounts').map((r) => link(r, true)).join('');
    drawSyncInfo();
  }
  function drawSyncInfo() {
    const ls = me && me.store && me.store.last_sync;
    const el = $('#syncInfo');
    el.textContent = 'Store data: ' + ago(ls);
    el.className = 'sync-info' + (late(ls) ? ' late' : '');
    el.title = late(ls) ? 'EMEEG Sync on the store PC has not sent anything for a while. Is the store PC on and connected?' : '';
  }

  let timers = [];
  function stopTimers() { timers.forEach(clearInterval); timers = []; }
  function every(ms, fn) { timers.push(setInterval(() => { if (!document.hidden) fn(); }, ms)); }

  const pages = {};
  let current = null;
  function go() {
    const id = (location.hash || '#home').slice(1).split('/')[0];
    const allowed = routes().map((r) => r.id);
    if (allowed.includes('stock')) allowed.push('stocklog');      // Stock In log lives under Inventory
    const page = allowed.includes(id) ? id : 'home';
    const tab = page === 'stocklog' ? 'stock' : page;
    $$('[data-r]').forEach((a) => a.classList.toggle('active', a.dataset.r === tab));
    stopTimers();
    every(60000, refreshMe);
    current = page;
    window.scrollTo(0, 0);
    pages[page]($('#main'));
  }
  window.addEventListener('hashchange', () => { if (me) go(); });

  async function refreshMe() {
    try { me = await call('eo_me'); drawSyncInfo(); } catch (_) { /* shown elsewhere */ }
  }

  async function start() {
    if (!token) return showLogin();
    try {
      me = await call('eo_me');
    } catch (e) {
      if (!token) return;               // logged out by an expired login
      $('#login').hidden = true;
      $('#app').hidden = false;
      $('#main').innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div><p><button class="btn" onclick="location.reload()">Try again</button></p></div>`;
      return;
    }
    $('#login').hidden = true;
    $('#app').hidden = false;
    drawShell();
    go();
  }

  // ---------------------------------------------------------------- Home
  pages.home = async (main) => {
    const a = me.account;
    main.innerHTML = `
      <div class="head"><div><h1>Hi, ${esc(a.full_name || a.username)}</h1><div class="sub">${esc(niceDate(today()))}</div></div></div>
      <div id="hWarn"></div>
      <div class="grid kpis" id="hKpis"><div class="card empty">Loading…</div></div>`;
    const ls = me.store.last_sync;
    if (late(ls)) {
      $('#hWarn').innerHTML = `<div class="warn" style="margin-bottom:14px">The store PC last sent data ${esc(ago(ls))}. Sales shown here may not be complete. Check that the store PC is on, has internet, and EMEEG Sync is running.</div>`;
    }
    const cards = [];
    if (can('can_eos')) {
      const d = await attempt(() => call('eo_eos_day', { p_day: today() }));
      const data = d && d.data;
      cards.push(`<a class="card kpi" href="#eos" style="text-decoration:none;color:inherit"><div class="l">Sales today</div><div class="v">${peso(data ? data.totalSales : 0)}</div>
        <div class="s">${data ? data.users.map((u) => esc(u.name) + ' ' + peso(u.total)).join(' · ') : 'No sales yet today'}</div></a>`);
      cards.push(`<div class="card kpi"><div class="l">Cash Out today</div><div class="v">${peso(data ? data.totalCashOut : 0)}</div><div class="s">${data ? data.cashOuts.length : 0} entries</div></div>`);
    }
    if (can('can_profit')) {
      const pr = await attempt(() => call('eo_profit_day', { p_day: today() }));
      const pd = pr && pr.data;
      cards.push(`<a class="card kpi" href="#profit" style="text-decoration:none;color:inherit"><div class="l">Profit today</div><div class="v ${pd && pd.profit < 0 ? 'neg' : ''}">${peso(pd ? pd.profit : 0)}</div><div class="s">${pd ? 'Margin ' + pd.margin.toFixed(1) + '%' : 'No sales yet today'}</div></a>`);
    }
    cards.push(`<div class="card kpi"><div class="l">Store data</div><div class="v" style="font-size:20px">${esc(ago(ls))}</div><div class="s">Sent by EMEEG Sync on the store PC</div></div>`);
    if (current === 'home') $('#hKpis').innerHTML = cards.join('');
  };

  // ---------------------------------------------------------------- End of the Sales (view only)
  const eos = { mode: 'day', day: null, month: null, data: null };
  pages.eos = (main) => {
    if (!eos.day) eos.day = today();
    if (!eos.month) eos.month = today().slice(0, 7);
    const sub = location.hash.split('/')[1];
    if (sub && /^\d{4}-\d{2}-\d{2}$/.test(sub)) { eos.mode = 'day'; eos.day = sub; }
    main.innerHTML = `
      <div class="head">
        <div><h1>End of the Sales</h1><div class="sub">From Aronium, each user's sales by category (view only)</div></div>
        <div class="seg" id="eMode"><button data-m="day">Day</button><button data-m="month">Month</button></div>
      </div>
      <div id="eBar" class="row" style="margin-bottom:14px"></div>
      <div id="eBody"></div>`;
    $$('#eMode button').forEach((b) => { b.onclick = () => { eos.mode = b.dataset.m; drawEos(); }; });
    drawEos();
    every(60000, () => { if (eos.mode === 'day' && eos.day === today()) loadDay(true); });
  };

  function drawEos() {
    $$('#eMode button').forEach((b) => b.classList.toggle('on', b.dataset.m === eos.mode));
    const bar = $('#eBar');
    if (eos.mode === 'day') {
      bar.innerHTML = `<div class="datebar">
          <button class="btn icon" id="ePrev" aria-label="Day before">‹</button>
          <input class="input" type="date" id="eDate" value="${esc(eos.day)}" max="${today()}">
          <button class="btn icon" id="eNext" aria-label="Next day">›</button>
          <button class="btn" id="eToday">Today</button>
        </div>`;
      $('#eDate').onchange = (e) => { if (e.target.value) { eos.day = e.target.value; loadDay(); } };
      $('#ePrev').onclick = () => { eos.day = addDays(eos.day, -1); $('#eDate').value = eos.day; loadDay(); };
      $('#eNext').onclick = () => { if (eos.day >= today()) return; eos.day = addDays(eos.day, 1); $('#eDate').value = eos.day; loadDay(); };
      $('#eToday').onclick = () => { eos.day = today(); $('#eDate').value = eos.day; loadDay(); };
      loadDay();
    } else {
      bar.innerHTML = `<div class="datebar">
          <button class="btn icon" id="mPrev" aria-label="Month before">‹</button>
          <input class="input" type="month" id="mMonth" value="${esc(eos.month)}">
          <button class="btn icon" id="mNext" aria-label="Next month">›</button>
        </div>`;
      const shift = (n) => { const d = new Date(eos.month + '-15T12:00:00'); d.setMonth(d.getMonth() + n); eos.month = ymd(d).slice(0, 7); $('#mMonth').value = eos.month; loadMonth(); };
      $('#mMonth').onchange = (e) => { if (e.target.value) { eos.month = e.target.value; loadMonth(); } };
      $('#mPrev').onclick = () => shift(-1);
      $('#mNext').onclick = () => shift(1);
      loadMonth();
    }
  }

  async function loadDay(quiet) {
    const body = $('#eBody');
    if (!body) return;
    if (!quiet) body.innerHTML = '<div class="card empty">Loading…</div>';
    const r = await attempt(() => call('eo_eos_day', { p_day: eos.day }));
    if (!r || current !== 'eos' || eos.mode !== 'day') return;
    eos.data = r;
    if (r.last_sync) { me.store.last_sync = r.last_sync; drawSyncInfo(); }
    const d = r.data;
    if (!d) {
      body.innerHTML = `<div class="card empty"><b>No sales for ${esc(niceDate(eos.day))}.</b><br>
        ${eos.day === today() ? 'Sales show here about a minute after they are saved in Aronium.' : 'Either the store was closed, or this day is older than what EMEEG Sync keeps up to date.'}
        ${r.prev ? `<p><button class="btn" id="eGoPrev">Go to ${esc(niceDate(r.prev))}</button></p>` : ''}</div>`;
      const gp = $('#eGoPrev');
      if (gp) gp.onclick = () => { eos.day = r.prev; $('#eDate').value = eos.day; loadDay(); };
      return;
    }
    const cats = d.categories || [];
    const usedCats = cats.filter((c) => Number(d.byCategory[c]) !== 0 || d.users.some((u) => u.categories[c]));
    body.innerHTML = `
      <div class="grid kpis">
        <div class="card kpi"><div class="l">Total sales</div><div class="v">${peso(d.totalSales)}</div><div class="s">${d.users.length} user(s)</div></div>
        <div class="card kpi"><div class="l">Cash Out</div><div class="v">${peso(d.totalCashOut)}</div><div class="s">${d.cashOuts.length} entries</div></div>
        <div class="card kpi"><div class="l">Grand Total</div><div class="v ${d.net < 0 ? 'neg' : ''}">${peso(d.net)}</div><div class="s">Updated ${esc(ago(r.updated_at))}</div></div>
      </div>
      <h2 style="margin:20px 0 10px;font-size:17px">Each user</h2>
      <div class="grid users">
        ${d.users.map((u) => `<div class="card"><h2>${esc(u.name)}</h2>
          <table class="t"><tbody>
            ${cats.filter((c) => u.categories[c]).map((c) => `<tr><td>${esc(c)}</td><td class="n ${u.categories[c] < 0 ? 'neg' : ''}">${num(u.categories[c])}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">No sales</td></tr>'}
            <tr class="total"><td>Total</td><td class="n">${num(u.total)}</td></tr>
          </tbody></table></div>`).join('') || '<div class="card empty">No sales by any user</div>'}
      </div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:14px">
        <div class="card"><h2>All users by category</h2>
          <table class="t"><thead><tr><th>Category</th>${d.users.map((u) => `<th class="n">${esc(u.name.split(' ')[0])}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
            ${usedCats.map((c) => `<tr><td>${esc(c)}</td>${d.users.map((u) => `<td class="n">${u.categories[c] ? num(u.categories[c]) : '–'}</td>`).join('')}<td class="n"><b>${num(d.byCategory[c])}</b></td></tr>`).join('')}
            <tr class="total"><td>Total</td>${d.users.map((u) => `<td class="n">${num(u.total)}</td>`).join('')}<td class="n">${num(d.totalSales)}</td></tr>
          </tbody></table></div>
        <div class="card"><h2>Cash Out (from Aronium)</h2>
          ${d.cashOuts.length ? `<table class="t"><tbody>
            ${d.cashOuts.map((c) => `<tr><td class="muted" style="width:52px">${esc(c.time)}</td><td>${esc(c.description || '(no description)')}</td><td class="n">${num(c.amount)}</td></tr>`).join('')}
            <tr class="total"><td></td><td>Total</td><td class="n">${num(d.totalCashOut)}</td></tr></tbody></table>` : '<div class="empty">No Cash Out this day</div>'}
        </div>
      </div>
      <p class="small muted mt">Expenses typed by hand, the cash count and remarks stay in the End of Sales app at the store.</p>`;
  }

  async function loadMonth() {
    const body = $('#eBody');
    body.innerHTML = '<div class="card empty">Loading…</div>';
    const rows = await attempt(() => call('eo_eos_month', { p_month: eos.month }));
    if (!rows || current !== 'eos' || eos.mode !== 'month') return;
    eos.monthRows = rows;
    if (!rows.length) { body.innerHTML = `<div class="card empty">No sales online for ${esc(monthName(eos.month))}.</div>`; return; }
    const tS = rows.reduce((a, r) => a + Number(r.total_sales), 0), tC = rows.reduce((a, r) => a + Number(r.total_cash_out), 0);
    const catTotals = {};
    for (const c of (me.store && me.store.categories) || []) catTotals[c] = 0;
    for (const r of rows) for (const [c, v] of Object.entries(r.byCategory || {})) catTotals[c] = (catTotals[c] || 0) + Number(v);
    body.innerHTML = `
      <div class="grid kpis">
        <div class="card kpi"><div class="l">Sales in ${esc(monthName(eos.month))}</div><div class="v">${peso(tS)}</div><div class="s">${rows.length} day(s) with sales</div></div>
        <div class="card kpi"><div class="l">Cash Out</div><div class="v">${peso(tC)}</div></div>
        <div class="card kpi"><div class="l">Grand Total</div><div class="v">${peso(tS - tC)}</div><div class="s">Average sales/day ${peso(tS / rows.length)}</div></div>
      </div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:14px">
        <div class="card"><h2>Each day <span class="small muted">(tap a day to open it)</span></h2>
          <table class="t"><thead><tr><th>Day</th><th class="n">Sales</th><th class="n">Cash Out</th><th class="n">Grand Total</th></tr></thead><tbody>
          ${rows.map((r) => `<tr class="click" data-day="${esc(r.day)}"><td>${esc(new Date(r.day + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }))}</td>
            <td class="n">${num(r.total_sales)}</td><td class="n">${num(r.total_cash_out)}</td><td class="n">${num(r.total_sales - r.total_cash_out)}</td></tr>`).join('')}
          <tr class="total"><td>Total</td><td class="n">${num(tS)}</td><td class="n">${num(tC)}</td><td class="n">${num(tS - tC)}</td></tr></tbody></table></div>
        <div class="card"><h2>By category</h2>
          <table class="t"><tbody>${Object.entries(catTotals).filter(([, v]) => v).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="n">${num(v)}</td></tr>`).join('')}
          <tr class="total"><td>Total</td><td class="n">${num(tS)}</td></tr></tbody></table></div>
      </div>`;
    $$('tr[data-day]', body).forEach((tr) => { tr.onclick = () => { eos.mode = 'day'; eos.day = tr.dataset.day; drawEos(); }; });
  }

  // ---------------------------------------------------------------- Sales Profit & Margin (view only)
  const pf = { mode: 'day', day: null, month: null };
  const pct = (n) => (Number(n) || 0).toFixed(1) + '%';
  const margin = (sales, profit) => (Number(sales) ? (Number(profit) * 100 / Number(sales)) : 0);
  pages.profit = (main) => {
    if (!pf.day) pf.day = today();
    if (!pf.month) pf.month = today().slice(0, 7);
    main.innerHTML = `
      <div class="head">
        <div><h1>Sales Profit &amp; Margin</h1><div class="sub">From Aronium: sales minus the cost price of what was sold</div></div>
        <div class="seg" id="pMode"><button data-m="day">Day</button><button data-m="month">Month</button></div>
      </div>
      <div id="pBar" class="row" style="margin-bottom:14px"></div>
      <div id="pBody"></div>`;
    $$('#pMode button').forEach((b) => { b.onclick = () => { pf.mode = b.dataset.m; drawProfit(); }; });
    drawProfit();
    every(60000, () => { if (pf.mode === 'day' && pf.day === today()) loadProfitDay(true); });
  };
  function drawProfit() {
    $$('#pMode button').forEach((b) => b.classList.toggle('on', b.dataset.m === pf.mode));
    const bar = $('#pBar');
    if (pf.mode === 'day') {
      bar.innerHTML = `<div class="datebar">
          <button class="btn icon" id="pPrev" aria-label="Day before">‹</button>
          <input class="input" type="date" id="pDate" value="${esc(pf.day)}" max="${today()}">
          <button class="btn icon" id="pNext" aria-label="Next day">›</button>
          <button class="btn" id="pToday">Today</button></div>`;
      const set = (d) => { pf.day = d; $('#pDate').value = d; loadProfitDay(); };
      $('#pDate').onchange = (e) => { if (e.target.value) set(e.target.value); };
      $('#pPrev').onclick = () => set(addDays(pf.day, -1));
      $('#pNext').onclick = () => { if (pf.day < today()) set(addDays(pf.day, 1)); };
      $('#pToday').onclick = () => set(today());
      loadProfitDay();
    } else {
      bar.innerHTML = `<div class="datebar">
          <button class="btn icon" id="pmPrev" aria-label="Month before">‹</button>
          <input class="input" type="month" id="pMonth" value="${esc(pf.month)}">
          <button class="btn icon" id="pmNext" aria-label="Next month">›</button></div>`;
      const shift = (n) => { const d = new Date(pf.month + '-15T12:00:00'); d.setMonth(d.getMonth() + n); pf.month = ymd(d).slice(0, 7); $('#pMonth').value = pf.month; loadProfitMonth(); };
      $('#pMonth').onchange = (e) => { if (e.target.value) { pf.month = e.target.value; loadProfitMonth(); } };
      $('#pmPrev').onclick = () => shift(-1);
      $('#pmNext').onclick = () => shift(1);
      loadProfitMonth();
    }
  }
  function kpis(sales, cost, profit, noCost, sub) {
    const m = margin(sales, profit);
    return `<div class="grid kpis">
      <div class="card kpi"><div class="l">Sales</div><div class="v">${peso(sales)}</div><div class="s">${sub || ''}</div></div>
      <div class="card kpi"><div class="l">Cost</div><div class="v">${peso(cost)}</div><div class="s">cost price of items sold</div></div>
      <div class="card kpi"><div class="l">Gross Profit</div><div class="v ${profit < 0 ? 'neg' : ''}">${peso(profit)}</div><div class="s">Sales − Cost</div></div>
      <div class="card kpi"><div class="l">Margin</div><div class="v ${m < 0 ? 'neg' : ''}">${pct(m)}</div><div class="s">profit for every ₱100 sold: ${peso(m)}</div></div>
    </div>
    ${Number(noCost) ? `<div class="warn mt">${peso(noCost)} of sales are items with <b>no cost price</b> in Aronium, so they are not counted above. Set their Cost in Aronium to include them.</div>` : ''}`;
  }
  function catTable(byCat) {
    const rows = Object.entries(byCat || {}).filter(([, c]) => Number(c.sales) || Number(c.noCost));
    if (!rows.length) return '<div class="empty">No sales</div>';
    const t = rows.reduce((a, [, c]) => ({ sales: a.sales + Number(c.sales), cost: a.cost + Number(c.cost), profit: a.profit + Number(c.profit) }), { sales: 0, cost: 0, profit: 0 });
    return `<table class="t"><thead><tr><th>Category</th><th class="n">Sales</th><th class="n">Cost</th><th class="n">Profit</th><th class="n">Margin</th></tr></thead><tbody>
      ${rows.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="n">${num(c.sales)}</td><td class="n">${num(c.cost)}</td><td class="n ${c.profit < 0 ? 'neg' : ''}">${num(c.profit)}</td><td class="n">${pct(margin(c.sales, c.profit))}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td class="n">${num(t.sales)}</td><td class="n">${num(t.cost)}</td><td class="n">${num(t.profit)}</td><td class="n">${pct(margin(t.sales, t.profit))}</td></tr></tbody></table>`;
  }
  async function loadProfitDay(quiet) {
    const body = $('#pBody');
    if (!body) return;
    if (!quiet) body.innerHTML = '<div class="card empty">Loading…</div>';
    const r = await attempt(() => call('eo_profit_day', { p_day: pf.day }));
    if (!r || current !== 'profit' || pf.mode !== 'day') return;
    const d = r.data;
    if (!d) {
      body.innerHTML = `<div class="card empty"><b>No sales for ${esc(niceDate(pf.day))}.</b>${r.prev ? `<p><button class="btn" id="pGoPrev">Go to ${esc(niceDate(r.prev))}</button></p>` : ''}</div>`;
      const gp = $('#pGoPrev');
      if (gp) gp.onclick = () => { pf.day = r.prev; $('#pDate').value = pf.day; loadProfitDay(); };
      return;
    }
    const prodRows = (list, withCost = true) => list.map((p) => `<tr><td>${esc(p.name)}</td><td class="n">${num(p.qty).replace(/\.00$/, '')}</td><td class="n">${num(p.sales)}</td>${withCost ? `<td class="n ${p.profit < 0 ? 'neg' : ''}">${num(p.profit)}</td><td class="n">${pct(margin(p.sales, p.profit))}</td>` : ''}</tr>`).join('');
    body.innerHTML = kpis(d.sales, d.cost, d.profit, d.salesNoCost, 'items with a cost price · updated ' + ago(r.updated_at)) + `
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));margin-top:14px">
        <div class="card"><h2>By category</h2>${catTable(d.byCategory)}</div>
        <div class="card"><h2>Top products by profit</h2>
          ${d.topProducts.length ? `<table class="t"><thead><tr><th>Product</th><th class="n">Qty</th><th class="n">Sales</th><th class="n">Profit</th><th class="n">Margin</th></tr></thead><tbody>${prodRows(d.topProducts)}</tbody></table>` : '<div class="empty">No products with a cost price</div>'}</div>
        ${d.lowProducts && d.lowProducts.length ? `<div class="card"><h2>Sold below cost ⚠</h2><table class="t"><thead><tr><th>Product</th><th class="n">Qty</th><th class="n">Sales</th><th class="n">Profit</th><th class="n">Margin</th></tr></thead><tbody>${prodRows(d.lowProducts)}</tbody></table><p class="small muted mt">Check the price or the cost of these items in Aronium.</p></div>` : ''}
        ${d.noCostProducts && d.noCostProducts.length ? `<div class="card"><h2>No cost price in Aronium</h2><table class="t"><thead><tr><th>Product</th><th class="n">Qty</th><th class="n">Sales</th></tr></thead><tbody>${prodRows(d.noCostProducts, false)}</tbody></table></div>` : ''}
      </div>
      <p class="small muted mt">Cost comes from each product's Cost in Aronium. Keep it up to date (Purchases in Aronium update it) for a correct profit.</p>`;
  }
  async function loadProfitMonth() {
    const body = $('#pBody');
    body.innerHTML = '<div class="card empty">Loading…</div>';
    const rows = await attempt(() => call('eo_profit_month', { p_month: pf.month }));
    if (!rows || current !== 'profit' || pf.mode !== 'month') return;
    if (!rows.length) { body.innerHTML = `<div class="card empty">No sales online for ${esc(monthName(pf.month))}.</div>`; return; }
    const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    const tS = sum('sales'), tC = sum('cost'), tP = sum('profit'), tN = sum('salesNoCost');
    const byCat = {};
    for (const c of (me.store && me.store.categories) || []) byCat[c] = { sales: 0, cost: 0, profit: 0, noCost: 0 };
    for (const r of rows) for (const [c, v] of Object.entries(r.byCategory || {})) {
      const x = byCat[c] || (byCat[c] = { sales: 0, cost: 0, profit: 0, noCost: 0 });
      x.sales += Number(v.sales); x.cost += Number(v.cost); x.profit += Number(v.profit); x.noCost += Number(v.noCost);
    }
    body.innerHTML = kpis(tS, tC, tP, tN, `${rows.length} day(s) · ${esc(monthName(pf.month))}`) + `
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));margin-top:14px">
        <div class="card"><h2>Each day <span class="small muted">(tap a day to open it)</span></h2>
          <table class="t"><thead><tr><th>Day</th><th class="n">Sales</th><th class="n">Profit</th><th class="n">Margin</th></tr></thead><tbody>
          ${rows.map((r) => `<tr class="click" data-day="${esc(r.day)}"><td>${esc(new Date(r.day + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }))}</td>
            <td class="n">${num(r.sales)}</td><td class="n ${r.profit < 0 ? 'neg' : ''}">${num(r.profit)}</td><td class="n">${pct(margin(r.sales, r.profit))}</td></tr>`).join('')}
          <tr class="total"><td>Total</td><td class="n">${num(tS)}</td><td class="n">${num(tP)}</td><td class="n">${pct(margin(tS, tP))}</td></tr></tbody></table></div>
        <div class="card"><h2>By category</h2>${catTable(byCat)}</div>
      </div>`;
    $$('tr[data-day]', body).forEach((tr) => { tr.onclick = () => { pf.mode = 'day'; pf.day = tr.dataset.day; drawProfit(); }; });
  }

  // ---------------------------------------------------------------- Fast Moving items (view only)
  const fm = { period: '7', from: null, to: null, sort: 'qty', cat: '' };
  function fmRange() {
    const t = today();
    if (fm.period === 'today') return [t, t];
    if (fm.period === '7') return [addDays(t, -6), t];
    if (fm.period === '30') return [addDays(t, -29), t];
    if (fm.period === 'month') return [t.slice(0, 8) + '01', t];
    return [fm.from || addDays(t, -6), fm.to || t];
  }
  const shortDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  pages.fast = (main) => {
    const cats = (me.store && me.store.categories) || [];
    main.innerHTML = `
      <div class="head">
        <div><h1>Top 30 Fast Moving Items</h1><div class="sub">The items sold the most, from Aronium</div></div>
      </div>
      <div class="fm-controls">
        <div class="seg fm-seg" id="fmPeriod">
          <button data-p="today">Today</button><button data-p="7">7 days</button><button data-p="30">30 days</button><button data-p="month">This month</button><button data-p="custom">Pick dates</button>
        </div>
        <div class="row" id="fmCustom" hidden>
          <label class="field">From<input class="input" type="date" id="fmFrom"></label>
          <label class="field">To<input class="input" type="date" id="fmTo" max="${today()}"></label>
        </div>
        <div class="row">
          <div class="seg" id="fmSort"><button data-s="qty">Most sold (qty)</button><button data-s="sales">Highest sales (₱)</button></div>
          <select class="input fm-cat" id="fmCat"><option value="">All categories</option>${cats.concat(['Others']).map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        </div>
      </div>
      <div id="fmInfo" class="small muted" style="margin:10px 0 12px"></div>
      <div id="fmList"><div class="card empty">Loading…</div></div>
      <p class="small muted mt">Quantity is the number sold (pieces, kilos, sacks… as set in Aronium); refunds are taken away. Up to the last 60 days are kept online.</p>`;
    $$('#fmPeriod button').forEach((b) => { b.onclick = () => { fm.period = b.dataset.p; drawFmControls(); loadFast(); }; });
    $$('#fmSort button').forEach((b) => { b.onclick = () => { fm.sort = b.dataset.s; drawFmControls(); loadFast(); }; });
    $('#fmCat').value = fm.cat;
    $('#fmCat').onchange = (e) => { fm.cat = e.target.value; loadFast(); };
    const [f, t] = fmRange();
    $('#fmFrom').value = fm.from || f; $('#fmTo').value = fm.to || t;
    $('#fmFrom').onchange = (e) => { fm.from = e.target.value; loadFast(); };
    $('#fmTo').onchange = (e) => { fm.to = e.target.value; loadFast(); };
    drawFmControls();
    loadFast();
    every(120000, () => loadFast(true));
  };
  function drawFmControls() {
    $$('#fmPeriod button').forEach((b) => b.classList.toggle('on', b.dataset.p === fm.period));
    $$('#fmSort button').forEach((b) => b.classList.toggle('on', b.dataset.s === fm.sort));
    $('#fmCustom').hidden = fm.period !== 'custom';
  }
  async function loadFast(quiet) {
    const list = $('#fmList');
    if (!list) return;
    let [from, to] = fmRange();
    if (from > to) [from, to] = [to, from];
    if (!quiet) list.innerHTML = '<div class="card empty">Loading…</div>';
    const r = await attempt(() => call('eo_fast_moving', { p_from: from, p_to: to, p_sort: fm.sort, p_category: fm.cat, p_limit: 30 }));
    if (!r || current !== 'fast') return;
    $('#fmInfo').textContent = `${from === to ? niceDate(from) : shortDate(from) + ' – ' + shortDate(to)} · ${r.days} day(s) with sales${fm.cat ? ' · ' + fm.cat : ''}`;
    const items = r.items || [];
    if (!items.length) {
      list.innerHTML = `<div class="card empty">No items sold in this period.${r.first_day ? `<br><span class="small">Items are online from ${esc(niceDate(r.first_day))}.</span>` : '<br><span class="small">EMEEG Sync 1.4 on the store PC sends the items.</span>'}</div>`;
      return;
    }
    const key = fm.sort === 'sales' ? 'sales' : 'qty';
    const top = Math.max(...items.map((i) => Number(i[key]) || 0)) || 1;
    const q = (n) => (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });
    list.innerHTML = `<div class="card fm-card">${items.map((it, i) => `
      <div class="fm-row${i < 3 ? ' fm-top' : ''}">
        <div class="fm-rank">${i + 1}</div>
        <div class="fm-main">
          <div class="fm-name">${esc(it.name)}</div>
          <div class="fm-meta"><span class="chip">${esc(it.category)}</span> sold on ${it.days} of ${r.days} day(s)</div>
          <div class="fm-bar"><span style="width:${Math.max(2, Math.round((Number(it[key]) || 0) * 100 / top))}%"></span></div>
        </div>
        <div class="fm-nums"><b>${fm.sort === 'sales' ? peso(it.sales) : q(it.qty)}</b><span>${fm.sort === 'sales' ? q(it.qty) + ' sold' : 'sold · ' + peso(it.sales)}</span></div>
      </div>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- Inventory (view only)
  const inv = { search: '', cat: '', status: '', sort: 'name', rows: [], total: 0, data: null };
  const qty = (n) => (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const STATUS = { ok: ['ok', 'In stock'], low: ['low', 'Low'], out: ['out', 'Out of stock'], negative: ['neg', 'Below zero'] };
  pages.stock = (main) => {
    const cats = (me.store && me.store.categories) || [];
    main.innerHTML = `
      <div class="head">
        <div><h1>Inventory</h1><div class="sub">Stock on hand from Aronium · <span id="invUpd"></span></div></div>
        <div class="seg"><a class="on" href="#stock">On hand</a><a href="#stocklog">Stock In log</a></div>
      </div>
      <div class="grid kpis" id="invKpis"><div class="card empty">Loading…</div></div>
      <div class="inv-controls mt">
        <input class="input inv-search" id="invSearch" type="search" placeholder="Search an item…" value="${esc(inv.search)}">
        <div class="row">
          <select class="input inv-sel" id="invCat"><option value="">All categories</option>${cats.concat(['Others']).map((c) => `<option>${esc(c)}</option>`).join('')}</select>
          <select class="input inv-sel" id="invSort">
            <option value="name">Sort: A–Z</option><option value="qty">Sort: lowest stock</option>
            <option value="sold">Sort: most sold (30 days)</option>
          </select>
        </div>
        <div class="seg inv-seg" id="invStatus">
          <button data-s="">All</button><button data-s="low">Low</button><button data-s="out">Out of stock</button><button data-s="negative">Below zero</button><button data-s="instock">In stock</button>
        </div>
      </div>
      <div id="invInfo" class="small muted" style="margin:10px 0"></div>
      <div id="invList"><div class="card empty">Loading…</div></div>
      <div class="center mt"><button class="btn" id="invMore" hidden>Show more</button></div>
      <p class="small muted mt"><b>Low</b> = at or below the item's reorder point set in Aronium. Fix stock counts in Aronium (Inventory count) — this page only shows them.</p>`;
    $('#invCat').value = inv.cat; $('#invSort').value = inv.sort;
    let timer = null;
    $('#invSearch').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { inv.search = e.target.value.trim(); loadInv(); }, 350); };
    $('#invCat').onchange = (e) => { inv.cat = e.target.value; loadInv(); };
    $('#invSort').onchange = (e) => { inv.sort = e.target.value; loadInv(); };
    $$('#invStatus button').forEach((b) => { b.onclick = () => { inv.status = b.dataset.s; drawInvSeg(); loadInv(); }; });
    $('#invMore').onclick = () => loadInv(false, true);
    drawInvSeg();
    loadInv();
    every(120000, () => loadInv(true));
  };
  function drawInvSeg() { $$('#invStatus button').forEach((b) => b.classList.toggle('on', b.dataset.s === inv.status)); }
  async function loadInv(quiet, more) {
    const list = $('#invList');
    if (!list) return;
    if (!quiet && !more) list.innerHTML = '<div class="card empty">Loading…</div>';
    const offset = more ? inv.rows.length : 0;
    const limit = more ? 100 : Math.max(100, quiet ? inv.rows.length : 100);
    const r = await attempt(() => call('eo_inventory', { p_search: inv.search, p_category: inv.cat, p_status: inv.status, p_sort: inv.sort, p_limit: limit, p_offset: offset }), $('#invMore'));
    if (!r || current !== 'stock') return;
    inv.rows = more ? inv.rows.concat(r.rows) : r.rows;
    inv.total = r.total;
    const sm = r.summary || {};
    $('#invUpd').textContent = r.updated_at ? 'updated ' + ago(r.updated_at) : 'not sent yet';
    $('#invKpis').innerHTML = `
      <div class="card kpi"><div class="l">Products</div><div class="v">${qty(sm.products)}</div><div class="s">${qty(sm.instock)} in stock</div></div>
      <a class="card kpi kpi-link" data-go="low"><div class="l">Low stock</div><div class="v ${sm.low ? 'warn-t' : ''}">${qty(sm.low)}</div><div class="s">at or below reorder point</div></a>
      <a class="card kpi kpi-link" data-go="out"><div class="l">Out of stock</div><div class="v ${sm.out ? 'neg' : ''}">${qty(sm.out)}</div><div class="s">${qty(sm.negative)} below zero</div></a>
      ${sm.value != null ? `<div class="card kpi"><div class="l">Stock value (cost)</div><div class="v">${peso(sm.value)}</div><div class="s">at selling price: ${peso(sm.retail)}</div></div>` : ''}`;
    $$('#invKpis [data-go]').forEach((k) => { k.onclick = () => { inv.status = k.dataset.go; drawInvSeg(); loadInv(); }; });
    $('#invInfo').textContent = `${qty(inv.total)} item(s)${inv.search ? ` matching “${inv.search}”` : ''}${inv.cat ? ' · ' + inv.cat : ''}`;
    if (!inv.rows.length) {
      list.innerHTML = `<div class="card empty">${r.updated_at ? 'No items found.' : 'No inventory online yet.<br><span class="small">EMEEG Sync 1.5 on the store PC sends it.</span>'}</div>`;
    } else {
      list.innerHTML = `<div class="card inv-card">${inv.rows.map((it) => {
        const [cls, label] = STATUS[it.status] || STATUS.ok;
        return `<div class="inv-row">
          <div class="inv-main"><div class="inv-name">${esc(it.name)}</div>
            <div class="inv-meta"><span class="chip">${esc(it.category)}</span> <span class="st st-${cls}">${label}</span>
              ${Number(it.sold30) ? ` · sold ${qty(it.sold30)} in 30 days` : ' · no sales in 30 days'}${Number(it.reorder) ? ` · reorder at ${qty(it.reorder)}` : ''}</div></div>
          <div class="inv-nums"><b class="${it.qty < 0 ? 'neg' : ''}">${qty(it.qty)}</b><span>on hand</span>
            <span>₱${qty(it.price)}${it.cost != null ? ` · cost ₱${qty(it.cost)}` : ''}</span></div>
        </div>`;
      }).join('')}</div>`;
    }
    $('#invMore').hidden = inv.rows.length >= inv.total;
    if (!$('#invMore').hidden) $('#invMore').textContent = `Show more (${qty(inv.total - inv.rows.length)} left)`;
  }

  // ---------------------------------------------------------------- Stock In log (view only)
  // From Aronium: every Quick inventory change (before → after) and every Purchase
  const sl = { period: '7', from: null, to: null, kind: 'in', search: '', cat: '' };
  function slRange() {
    const t = today();
    if (sl.period === 'today') return [t, t];
    if (sl.period === '7') return [addDays(t, -6), t];
    if (sl.period === '30') return [addDays(t, -29), t];
    if (sl.period === 'month') return [t.slice(0, 8) + '01', t];
    return [sl.from || addDays(t, -6), sl.to || t];
  }
  pages.stocklog = (main) => {
    const cats = (me.store && me.store.categories) || [];
    main.innerHTML = `
      <div class="head">
        <div><h1>Inventory</h1><div class="sub">Stock In log from Aronium (Quick inventory and Purchases)</div></div>
        <div class="seg"><a href="#stock">On hand</a><a class="on" href="#stocklog">Stock In log</a></div>
      </div>
      <div class="fm-controls">
        <div class="seg fm-seg" id="slPeriod">
          <button data-p="today">Today</button><button data-p="7">7 days</button><button data-p="30">30 days</button><button data-p="month">This month</button><button data-p="custom">Pick dates</button>
        </div>
        <div class="row" id="slCustom" hidden>
          <label class="field">From<input class="input" type="date" id="slFrom"></label>
          <label class="field">To<input class="input" type="date" id="slTo" max="${today()}"></label>
        </div>
        <div class="seg" id="slKind"><button data-k="in">Stock in (+)</button><button data-k="out">Stock out (−)</button><button data-k="">All changes</button></div>
        <input class="input inv-search" id="slSearch" type="search" placeholder="Search an item…" value="${esc(sl.search)}">
        <select class="input inv-sel" id="slCat"><option value="">All categories</option>${cats.concat(['Others']).map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      </div>
      <div class="grid kpis mt" id="slKpis"></div>
      <div id="slList" class="mt"><div class="card empty">Loading…</div></div>
      <p class="small muted mt"><b>Stock in</b> = Quick inventory where the new count is higher than before, and Purchases.
        <b>Stock out</b> = Quick inventory where the count went down (corrections). Sales are not listed here.
        A barcode typed into the quantity box by mistake is marked ⚠ and left out of the totals.</p>`;
    $$('#slPeriod button').forEach((b) => { b.onclick = () => { sl.period = b.dataset.p; drawSl(); loadSl(); }; });
    $$('#slKind button').forEach((b) => { b.onclick = () => { sl.kind = b.dataset.k; drawSl(); loadSl(); }; });
    let timer = null;
    $('#slSearch').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { sl.search = e.target.value.trim(); loadSl(); }, 350); };
    $('#slCat').value = sl.cat;
    $('#slCat').onchange = (e) => { sl.cat = e.target.value; loadSl(); };
    const [f, t] = slRange();
    $('#slFrom').value = sl.from || f; $('#slTo').value = sl.to || t;
    $('#slFrom').onchange = (e) => { sl.from = e.target.value; loadSl(); };
    $('#slTo').onchange = (e) => { sl.to = e.target.value; loadSl(); };
    drawSl();
    loadSl();
    every(120000, () => loadSl(true));
  };
  function drawSl() {
    $$('#slPeriod button').forEach((b) => b.classList.toggle('on', b.dataset.p === sl.period));
    $$('#slKind button').forEach((b) => b.classList.toggle('on', b.dataset.k === sl.kind));
    $('#slCustom').hidden = sl.period !== 'custom';
  }
  async function loadSl(quiet) {
    const list = $('#slList');
    if (!list) return;
    let [from, to] = slRange();
    if (from > to) [from, to] = [to, from];
    if (!quiet) list.innerHTML = '<div class="card empty">Loading…</div>';
    const r = await attempt(() => call('eo_stock_log', { p_from: from, p_to: to, p_kind: sl.kind, p_search: sl.search, p_category: sl.cat }));
    if (!r || current !== 'stocklog') return;
    const sm = r.summary || {};
    const q = (n) => (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });
    $('#slKpis').innerHTML = `
      <div class="card kpi"><div class="l">Stock in</div><div class="v">${q(sm.in_entries)}</div><div class="s">time(s) items were added</div></div>
      <div class="card kpi"><div class="l">Stock out (corrections)</div><div class="v">${q(sm.out_entries)}</div><div class="s">count went down</div></div>
      <div class="card kpi"><div class="l">Different items</div><div class="v">${q(sm.items)}</div><div class="s">${from === to ? esc(niceDate(from)) : esc(shortDate(from) + ' – ' + shortDate(to))}</div></div>
      ${sm.in_value != null ? `<div class="card kpi"><div class="l">Value added (cost)</div><div class="v">${peso(sm.in_value)}</div><div class="s">${Number(sm.out_value) ? 'taken away: ' + peso(sm.out_value) : 'cost × quantity added'}</div></div>` : ''}`;
    const rows = r.rows || [];
    if (!rows.length) {
      list.innerHTML = `<div class="card empty">Nothing in this period.${r.first_day ? '' : '<br><span class="small">EMEEG Sync 1.5 on the store PC sends the log.</span>'}</div>`;
      return;
    }
    const byDay = [];
    for (const e of rows) { let g = byDay[byDay.length - 1]; if (!g || g.day !== e.day) { g = { day: e.day, rows: [] }; byDay.push(g); } g.rows.push(e); }
    list.innerHTML = byDay.map((g) => `
      <div class="sl-day">${esc(niceDate(g.day))}</div>
      <div class="card inv-card">${g.rows.map((e) => {
        const typo = e.source === 'E';
        const sign = e.change > 0 ? '+' : '';
        return `<div class="inv-row${typo ? ' sl-typo' : ''}">
          <div class="sl-time">${esc(e.time || '')}</div>
          <div class="inv-main"><div class="inv-name">${esc(e.name)}</div>
            <div class="inv-meta"><span class="chip">${esc(e.category)}</span>
              ${typo ? '<span class="st st-low">⚠ barcode typed as quantity</span>' : e.source === 'P' ? '<span class="st st-ok">Purchase</span>' : ''}
              ${e.before != null ? ` · ${q(e.before)} → <b>${q(e.after)}</b>` : ''} · ${esc(e.user || '')}</div></div>
          <div class="inv-nums"><b class="${e.change < 0 ? 'neg' : 'pos'}">${sign}${q(e.change)}</b>
            ${e.cost != null && !typo ? `<span>${peso(Math.abs(e.change) * e.cost)}</span>` : ''}</div>
        </div>`;
      }).join('')}</div>`).join('') + (rows.length >= 1000 ? '<p class="small muted">Showing the latest 1,000. Pick fewer days to see the rest.</p>' : '');
  }

  // ---------------------------------------------------------------- Accounts (admin)
  let accounts = [];
  pages.accounts = async (main) => {
    main.innerHTML = `
      <div class="head"><div><h1>Accounts</h1><div class="sub">Who can log in, and what they can see</div></div>
        <button class="btn primary" id="aNew">+ New account</button></div>
      <div class="card" id="aList"><div class="empty">Loading…</div></div>
      <p class="small muted">Staff only see what is ticked for them. Admins see everything.</p>`;
    $('#aNew').onclick = () => editAccount(null);
    const r = await attempt(() => call('eo_accounts_list'));
    if (r) drawAccounts(r);
  };
  function drawAccounts(list) {
    accounts = list;
    const el = $('#aList');
    if (!el) return;
    el.innerHTML = `<table class="t"><thead><tr><th>Name</th><th>Username</th><th>Can use</th><th></th></tr></thead><tbody>
      ${list.map((a) => `<tr>
        <td><b>${esc(a.full_name || '—')}</b>${a.id === me.account.id ? ' <span class="small muted">(you)</span>' : ''}</td>
        <td>${esc(a.username)}</td>
        <td>${a.role === 'admin' ? '<span class="chip admin">Admin · everything</span>' : [a.can_eos ? '<span class="chip ok">End of Sales</span>' : '', a.can_profit ? '<span class="chip ok">Profit</span>' : ''].join(' ') || '<span class="chip">nothing</span>'}
          ${a.active ? '' : ' <span class="chip off">turned off</span>'}</td>
        <td class="n"><button class="btn" data-edit="${a.id}">Edit</button></td></tr>`).join('')}</tbody></table>`;
    $$('[data-edit]', el).forEach((b) => { b.onclick = () => editAccount(accounts.find((a) => a.id === Number(b.dataset.edit))); });
  }
  function editAccount(a) {
    const isNew = !a;
    a = a || { username: '', full_name: '', role: 'staff', raw_can_eos: true, raw_can_profit: false, active: true };
    const dlg = $('#dlg');
    dlg.innerHTML = `<form method="dialog" id="accForm">
      <h2>${isNew ? 'New account' : 'Edit ' + esc(a.username)}</h2>
      <label class="field">Full name<input class="input" name="full_name" value="${esc(a.full_name)}" placeholder="e.g. Gail"></label>
      <label class="field">Username<input class="input" name="username" value="${esc(a.username)}" autocapitalize="none" required></label>
      <label class="field">${isNew ? 'Password (6+ characters)' : 'New password (leave empty to keep)'}<input class="input" name="password" type="text" autocomplete="off" ${isNew ? 'required minlength="6"' : ''}></label>
      <label class="field">Role<select class="input" name="role"><option value="staff">Staff</option><option value="admin">Admin (everything, incl. accounts)</option></select></label>
      <div id="perm">
        <label class="check"><input type="checkbox" name="can_eos" ${a.raw_can_eos ? 'checked' : ''}> End of the Sales</label>
        <label class="check mt"><input type="checkbox" name="can_profit" ${a.raw_can_profit ? 'checked' : ''}> Sales Profit &amp; Margin</label>
      </div>
      <label class="check"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> Can log in</label>
      <div class="err" id="accErr" hidden></div>
      <div class="row" style="justify-content:space-between">
        ${isNew || a.id === me.account.id ? '<span></span>' : '<button class="btn danger" type="button" id="accDel">Delete</button>'}
        <div class="row"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" type="submit" id="accSave">Save</button></div>
      </div></form>`;
    const f = $('#accForm');
    f.role.value = a.role;
    const perm = () => { $('#perm').style.opacity = f.role.value === 'admin' ? 0.4 : 1; };
    f.role.onchange = perm; perm();
    $('#accSave').onclick = async (e) => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      const p = { id: isNew ? null : a.id, username: f.username.value.trim(), full_name: f.full_name.value.trim(), password: f.password.value,
        role: f.role.value, can_kumpra: false, can_eos: f.can_eos.checked, can_profit: f.can_profit.checked, active: f.active.checked };
      try { drawAccounts(await call('eo_account_save', { p })); dlg.close(); toast('Saved'); } catch (ex) { $('#accErr').textContent = ex.message; $('#accErr').hidden = false; }
    };
    const del = $('#accDel');
    if (del) del.onclick = async () => {
      if (!confirm(`Delete the account “${a.username}”? This cannot be undone.`)) return;
      try { drawAccounts(await call('eo_account_delete', { p_id: a.id })); dlg.close(); toast('Deleted'); } catch (ex) { $('#accErr').textContent = ex.message; $('#accErr').hidden = false; }
    };
    dlg.showModal();
  }

  // ---------------------------------------------------------------- Me
  pages.me = (main) => {
    const a = me.account;
    main.innerHTML = `
      <div class="head"><div><h1>${esc(a.full_name || a.username)}</h1><div class="sub">Logged in as ${esc(a.username)} · ${a.role === 'admin' ? 'Admin' : 'Staff'}</div></div>
        <div class="actions">${a.role === 'admin' ? '<a class="btn" href="#accounts">Accounts</a>' : ''}<button class="btn danger" id="mOut">Log out</button></div></div>
      <div class="card" style="max-width:460px">
        <h2>Change my password</h2>
        <form id="pwForm" class="grid">
          <label class="field">Current password<input class="input" type="password" name="old" autocomplete="current-password" required></label>
          <label class="field">New password (6+ characters)<input class="input" type="password" name="n1" autocomplete="new-password" minlength="6" required></label>
          <label class="field">Type it again<input class="input" type="password" name="n2" autocomplete="new-password" required></label>
          <button class="btn primary" type="submit">Change password</button>
        </form>
      </div>
      <p class="small muted mt">Install on your phone: Android — menu ⋮ › <b>Install app</b> / <b>Add to Home screen</b>. iPhone — Share › <b>Add to Home Screen</b>.</p>`;
    $('#mOut').onclick = () => logout();
    $('#pwForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.n1.value !== f.n2.value) return toast('The two new passwords are not the same', true);
      const ok = await attempt(() => call('eo_change_password', { p_old: f.old.value, p_new: f.n1.value }), f);
      if (ok !== undefined) { f.reset(); toast('Password changed'); }
    };
  };

  // ---------------------------------------------------------------- start
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) refreshMe(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
})();
