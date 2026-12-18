// SawerFiber frontend — hash-routed SPA, no framework.
// Two modes:
//   node — real Fiber payments via the local demo server (/api/*) and two testnet FNN nodes.
//   demo — clearly labelled simulation in the browser (no real payment).
const CREATOR = {
  name: "Rani Putri",
  handle: "@raniplays",
  tagline: "Gaming streamer from Bandung — Mobile Legends & cozy games, every night 8 PM WIB.",
  goalCkb: 5000,
  goalLabel: "New streaming mic",
};
const PRESETS = [10, 50, 100, 500];

const $ = (sel) => document.querySelector(sel);
const app = $("#app");
const modeSelect = $("#modeSelect");
const netBadge = $("#netBadge");
const modeNote = $("#modeNote");

let mode = localStorage.getItem("sawerfiber-mode") || ((location.hostname === "127.0.0.1" || location.hostname === "localhost") ? "node" : "demo");
modeSelect.value = mode;

function setMode(m) {
  mode = m;
  localStorage.setItem("sawerfiber-mode", m);
  modeSelect.value = m;
  netBadge.textContent =
    m === "node" ? "● Fiber Testnet" : m === "browser" ? "● Fiber Testnet (browser node)" : "● Demo (simulated)";
  netBadge.classList.toggle("demo", m === "demo");
  modeNote.textContent =
    m === "node"
      ? "Node mode: tips are real Fiber payments between two local testnet nodes (creator node + fan node). Demo mode is clearly labelled simulation — no real payment happens."
      : m === "browser"
        ? "Browser mode: a real Fiber node runs in YOUR browser (WASM). Fund its testnet address from the faucet, open a channel to a public node, then tip. No server involved."
        : "Demo mode: everything here is SIMULATED in your browser. No real Fiber payment happens. Switch to Node mode for a real testnet payment.";
  render();
}
modeSelect.addEventListener("change", (e) => setMode(e.target.value));

// ---------- data layer ----------
async function api(path, opts) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `request failed (${res.status})`);
  return data;
}
const demoKey = "sawerfiber-demo-tips";
function demoTips() {
  const raw = localStorage.getItem(demoKey);
  if (raw) return JSON.parse(raw);
  const seed = [
    { id: "d1", name: "Budi", message: "GG Rani! Clutch banget tadi 🔥", amountCkb: 100, status: "paid", createdAt: new Date(Date.now() - 1000 * 60 * 9).toISOString(), paidAt: new Date(Date.now() - 1000 * 60 * 9).toISOString() },
    { id: "d2", name: "Sari", message: "Buat jajan, semangat streamingnya!", amountCkb: 50, status: "paid", createdAt: new Date(Date.now() - 1000 * 60 * 32).toISOString(), paidAt: new Date(Date.now() - 1000 * 60 * 32).toISOString() },
    { id: "d3", name: "Anonymous", message: "", amountCkb: 10, status: "paid", createdAt: new Date(Date.now() - 1000 * 60 * 64).toISOString(), paidAt: new Date(Date.now() - 1000 * 60 * 64).toISOString() },
  ];
  localStorage.setItem(demoKey, JSON.stringify(seed));
  return seed;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- browser mode (real WASM node) ----------
let browserBundlePromise = null;
function loadBrowserBundle() {
  if (window.SawerFiberBrowser) return Promise.resolve();
  if (!browserBundlePromise) {
    browserBundlePromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "browser.bundle.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("could not load browser.bundle.js (16 MB — check connection)"));
      document.head.appendChild(s);
    });
  }
  return browserBundlePromise;
}
let browserStarting = null;
async function ensureBrowserNode(log) {
  await loadBrowserBundle();
  if (!browserStarting) {
    browserStarting = window.SawerFiberBrowser.start(log).catch((e) => { browserStarting = null; throw e; });
  }
  return browserStarting;
}
const browserTipsKey = "sawerfiber-browser-tips";
function browserTips() {
  try { return JSON.parse(localStorage.getItem(browserTipsKey) || "[]"); } catch { return []; }
}
function saveBrowserTips(tips) { localStorage.setItem(browserTipsKey, JSON.stringify(tips)); }
async function pollBrowserInvoice(tip) {
  for (let i = 0; i < 120; i++) {
    await sleep(3000);
    try {
      const receipt = await window.SawerFiberBrowser.getInvoice(tip.paymentHash);
      if (receipt.status === "Paid") {
        const tips = browserTips();
        const t = tips.find((x) => x.id === tip.id);
        if (t && t.status !== "paid") { t.status = "paid"; t.paidAt = new Date().toISOString(); saveBrowserTips(tips); }
        return true;
      }
    } catch { /* node busy — keep polling */ }
  }
  return false;
}

async function getTips() {
  if (mode === "demo") return demoTips();
  if (mode === "browser") return browserTips();
  const { tips } = await api("/api/tips");
  return tips;
}
async function getHealth() {
  if (mode === "demo") {
    return { mode: "demo", network: "Simulated Fiber network", creator: { pubkey: "demo-creator", peers: 2, channels: 1 }, fan: { pubkey: "demo-fan", peers: 2, channels: 1 }, channels: [{ channelId: "demo-channel", state: "ChannelReady", localBalance: "0xba43b7400", remoteBalance: "0x0" }] };
  }
  if (mode === "browser") {
    const info = await window.SawerFiberBrowser.nodeInfo();
    const channels = await window.SawerFiberBrowser.listChannels();
    return {
      mode: "browser", network: "Fiber testnet (CKB testnet) — in-browser node",
      creator: { pubkey: info.pubkey, peers: info.peersCount, channels: info.channelCount },
      fan: { pubkey: "— (fan runs their own browser node)", peers: "—", channels: "—" },
      channels: (channels.channels || channels || []).map((c) => ({ channelId: c.channelId, state: c.state?.stateName ?? c.state, localBalance: c.localBalance, remoteBalance: c.remoteBalance })),
    };
  }
  return api("/api/health");
}
async function createTip({ amountCkb, name, message }) {
  if (mode === "demo") {
    await sleep(900);
    const tip = { id: "d" + Date.now(), name: name || "Anonymous", message: message || "", amountCkb, invoice: "fibt1demo" + "0".repeat(40) + "simulatedinvoice", paymentHash: "0xdemo" + Date.now().toString(16), status: "pending", createdAt: new Date().toISOString(), paidAt: null };
    const tips = demoTips();
    tips.push(tip);
    localStorage.setItem(demoKey, JSON.stringify(tips));
    return { tip };
  }
  if (mode === "browser") {
    const { invoiceAddress, invoice } = await window.SawerFiberBrowser.newInvoice(
      amountCkb, `SawerFiber tip from ${name || "Anonymous"}${message ? ": " + message : ""}`
    );
    const tip = { id: "b" + Date.now(), name: name || "Anonymous", message: message || "", amountCkb, invoice: invoiceAddress, paymentHash: invoice.data.paymentHash, status: "pending", createdAt: new Date().toISOString(), paidAt: null };
    const tips = browserTips();
    tips.push(tip);
    saveBrowserTips(tips);
    pollBrowserInvoice(tip); // background: flips to paid when the fan pays
    return { tip };
  }
  return api("/api/tips", { method: "POST", body: JSON.stringify({ amountCkb, name, message }) });
}
async function payTip(id) {
  if (mode === "demo") {
    await sleep(1200);
    const tips = demoTips();
    const tip = tips.find((t) => t.id === id);
    tip.status = "paid";
    tip.paidAt = new Date().toISOString();
    tip.fee = "0x0";
    localStorage.setItem(demoKey, JSON.stringify(tips));
    return { tip, payment: { status: "Success", fee: "0x0" } };
  }
  if (mode === "browser") {
    const tips = browserTips();
    const tip = tips.find((t) => t.id === id);
    if (!tip) throw new Error("tip not found (browser mode keeps tips in this browser)");
    const payment = await window.SawerFiberBrowser.sendPayment(tip.invoice);
    if (payment.status === "Success") {
      tip.status = "paid";
      tip.paidAt = new Date().toISOString();
      tip.fee = payment.fee ?? null;
      saveBrowserTips(tips);
      return { tip, payment };
    }
    throw new Error(payment.failedError || "payment failed");
  }
  return api(`/api/tips/${id}/pay`, { method: "POST" });
}

const fmtTime = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hexToCkb = (hex) => (hex ? (BigInt(hex) / 100_000_000n).toString() : "0");

// ---------- shared bits ----------
function modeBanner() {
  if (mode === "demo") {
    return `<div class="demo-banner">DEMO MODE — simulated tips. No real Fiber payment happens here. Switch to “Node (real)” in the top bar for a real testnet payment.</div>`;
  }
  if (mode === "browser") {
    return `<div class="node-note">BROWSER NODE MODE — a real Fiber node runs in your browser (WASM, testnet). First start the node below, fund its testnet address from the <a href="https://faucet.nervos.org" target="_blank" rel="noopener">Nervos faucet</a>, and open a channel to a public node (bottle/bracer) before tipping. Keys stay in your browser only.</div>
    <div class="card"><h3>Your browser node</h3><div id="browserNodeBox"><button id="startNodeBtn">Start my Fiber node ⚡</button><p class="hint">First start takes ~10–20s (16 MB WASM). Needs cross-origin isolation — this page sends COOP/COEP headers.</p></div></div>`;
  }
  return `<div class="node-note">NODE MODE — real Fiber payment on CKB testnet. Your tip travels creator-node → fan-node over a payment channel. Testnet CKB only, no real money.</div>`;
}
function tipListHtml(tips) {
  if (!tips.length) return `<p class="empty">No tips yet — be the first to sawer ${esc(CREATOR.name)}!</p>`;
  return tips.slice(0, 10).map((t) => `
    <div class="tip">
      <span class="who">${esc(t.name)}</span> tipped <span class="amt">${esc(t.amountCkb)} CKB</span>
      <span class="pill ${t.status}">${esc(t.status)}</span><br>
      ${t.message ? `<span class="msg">“${esc(t.message)}”</span><br>` : ""}
      <span class="when">${fmtTime(t.paidAt || t.createdAt)} · testnet</span>
    </div>`).join("");
}
function goalHtml(paidTotal) {
  const pct = Math.min(100, Math.round((paidTotal / CREATOR.goalCkb) * 100));
  return `
    <div class="goal-bar"><div class="goal-fill" style="width:${pct}%"></div></div>
    <div class="goal-text"><strong>${paidTotal.toLocaleString()} / ${CREATOR.goalCkb.toLocaleString()} CKB</strong> — ${pct}% of goal: ${esc(CREATOR.goalLabel)}</div>`;
}

// ---------- pages ----------
async function renderHome() {
  app.innerHTML = `
    <section class="hero">
      <h1>Tip Indonesian creators in seconds.<br>No banks. No big fees.</h1>
      <p class="lead">SawerFiber is a tip jar that runs on <strong>Fiber Network</strong> — fast, low-cost micropayments on CKB. A 10-CKB tip that would be eaten by fees anywhere else just… arrives.</p>
      <div class="cta-row">
        <a href="#/creator"><button>Tip Rani — 10 CKB</button></a>
        <a href="#/dashboard"><button class="ghost">Creator dashboard</button></a>
      </div>
    </section>
    ${modeBanner()}
    <div class="card"><h2>How it works</h2>
      <div class="steps">
        <div class="step"><b>1 · Pick a creator</b><span>Open a creator page. Every creator runs a Fiber node — that is their wallet and their tip jar in one.</span></div>
        <div class="step"><b>2 · Send a tiny tip</b><span>Enter an amount, a name and a message. The app creates a Fiber invoice; your node pays it in seconds.</span></div>
        <div class="step"><b>3 · It shows up live</b><span>The creator's overlay and feed update the moment the payment settles. No waiting for banks, no 30% cut.</span></div>
      </div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Why Fiber?</h2>
        <p>Indonesian fans already love to <em>sawer</em> (tip) their favourite creators — but on-chain tips on L1 are uneconomic: the fee can cost more than a small tip. Fiber moves tiny payments off-chain through payment channels, so a tip of a few thousand rupiah-equivalent settles instantly for almost nothing.</p>
        <p>Channels are multi-asset (CKB, stablecoins, RGB++ assets), private by default, and work across networks — so the same tip jar can later accept Lightning too.</p>
      </div>
      <div class="card"><h2>Featured creator</h2>
        <div class="creator-head"><div class="avatar">R</div><div><h2>${esc(CREATOR.name)}</h2><p>${esc(CREATOR.handle)} · ${esc(CREATOR.tagline)}</p></div></div>
        <div id="homeGoal"></div>
        <p><a href="#/creator"><button>Open tip page →</button></a></p>
      </div>
    </div>
    <div class="card"><h2>Live tips</h2><div id="homeTips"><p class="empty">Loading tips…</p></div></div>`;
  try {
    const tips = await getTips();
    const paid = tips.filter((t) => t.status === "paid");
    const total = paid.reduce((s, t) => s + Number(t.amountCkb || 0), 0);
    $("#homeGoal").innerHTML = goalHtml(total);
    $("#homeTips").innerHTML = tipListHtml(paid);
  } catch (e) {
    $("#homeTips").innerHTML = `<p class="empty">Could not load tips (${esc(e.message)}). Is the demo server running?</p>`;
  }
}

async function renderCreator() {
  app.innerHTML = `
    <div class="card">
      <div class="creator-head"><div class="avatar">R</div><div><h2>${esc(CREATOR.name)}</h2><p>${esc(CREATOR.handle)} · ${esc(CREATOR.tagline)}</p></div></div>
      <div id="creatorGoal"></div>
    </div>
    ${modeBanner()}
    <div class="card">
      <h2>Send a tip 💸</h2>
      <div class="field"><label>Amount (testnet CKB)</label>
        <div class="presets" id="presets">${PRESETS.map((p, i) => `<button type="button" class="preset${i === 1 ? " active" : ""}" data-amt="${p}">${p} CKB</button>`).join("")}</div>
        <input id="amountInput" type="number" min="1" max="10000" value="50">
        <div class="hint">Testnet CKB — no real money. 1 CKB ≈ a tiny tip; 500 CKB is a big sawer.</div>
      </div>
      <div class="field"><label>Your name</label><input id="nameInput" maxlength="30" placeholder="e.g. Budi"></div>
      <div class="field"><label>Message (optional)</label><textarea id="msgInput" maxlength="140" rows="2" placeholder="Say something nice…"></textarea></div>
      <button id="tipBtn">Create tip invoice ⚡</button>
      <div id="payArea"></div>
    </div>
    <div class="card"><h2>Recent tips</h2><div id="creatorTips"><p class="empty">Loading…</p></div></div>`;

  let amount = 50;
  $("#presets").addEventListener("click", (e) => {
    const b = e.target.closest(".preset");
    if (!b) return;
    document.querySelectorAll(".preset").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    amount = Number(b.dataset.amt);
    $("#amountInput").value = amount;
  });
  $("#amountInput").addEventListener("input", (e) => { amount = Number(e.target.value); });

  const load = async () => {
    try {
      const tips = await getTips();
      const paid = tips.filter((t) => t.status === "paid");
      const total = paid.reduce((s, t) => s + Number(t.amountCkb || 0), 0);
      $("#creatorGoal").innerHTML = goalHtml(total);
      $("#creatorTips").innerHTML = tipListHtml(paid);
    } catch (e) { $("#creatorTips").innerHTML = `<p class="empty">Could not load tips (${esc(e.message)}).</p>`; }
  };
  await load();

  $("#tipBtn").addEventListener("click", async () => {
    const btn = $("#tipBtn");
    const area = $("#payArea");
    const name = $("#nameInput").value.trim();
    const message = $("#msgInput").value.trim();
    if (!amount || amount < 1 || amount > 10000) { area.innerHTML = `<p class="status-line bad">Amount must be 1–10000 CKB.</p>`; return; }
    btn.disabled = true;
    area.innerHTML = `<p class="status-line wait">Creating a Fiber invoice on Rani's node…</p>`;
    try {
      if (mode === "browser") {
        area.innerHTML = `<p class="status-line wait">Starting your browser node first…</p>`;
        await ensureBrowserNode((m) => { area.innerHTML = `<p class="status-line wait">${esc(m)}</p>`; });
        area.innerHTML = `<p class="status-line wait">Creating a Fiber invoice on your browser node…</p>`;
      }
      const { tip } = await createTip({ amountCkb: amount, name, message });
      const shareLink = `${location.origin}${location.pathname}#/pay?invoice=${encodeURIComponent(tip.invoice)}&amount=${encodeURIComponent(tip.amountCkb)}`;
      const payControls = mode === "browser"
        ? `<p>Share this link with the fan — they open it, their browser node pays, and your feed updates when the invoice shows Paid:</p>
           <div class="invoice-box">${esc(shareLink)}</div>
           <p><button id="copyLinkBtn" class="ghost">Copy tip link</button> <span id="copyMsg"></span></p>
           <p class="hint">Waiting for payment… this page polls the invoice every 3s and flips the tip to Paid automatically.</p>`
        : `<p><button id="payBtn" class="warn">Pay ${esc(tip.amountCkb)} CKB now ⚡</button></p>
           <p class="hint">In the real product, this invoice is paid by the fan's own Fiber node (or wallet). In this demo the fan node runs on the demo server — the payment itself is a real Fiber payment on testnet.</p>`;
      area.innerHTML = `
        <p class="status-line wait">Invoice created — pay it from the fan node to complete the tip.</p>
        <div class="invoice-box">${esc(tip.invoice)}</div>
        <p class="hint">Payment hash: <span class="mono">${esc(tip.paymentHash)}</span> · expires in 1 hour</p>
        ${payControls}
        <div id="payStatus"></div>`;
      const copyBtn = $("#copyLinkBtn");
      if (copyBtn) copyBtn.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(shareLink); $("#copyMsg").textContent = "Copied!"; }
        catch { $("#copyMsg").textContent = "Copy failed — select the link manually."; }
      });
      const payBtn = $("#payBtn");
      if (payBtn) payBtn.addEventListener("click", async () => {
        $("#payBtn").disabled = true;
        $("#payStatus").innerHTML = `<p class="status-line wait">Paying… routing through the Fiber channel (Created → Inflight → Success).</p>`;
        try {
          const { tip: paid, payment } = await payTip(tip.id);
          $("#payStatus").innerHTML = `<p class="status-line ok">✅ Paid! ${esc(paid.amountCkb)} CKB settled in seconds${payment?.fee ? ` · routing fee: ${esc(payment.fee)} shannon` : ""}. It is now live on Rani's feed and overlay. 🎉</p>`;
          await load();
        } catch (e) {
          $("#payStatus").innerHTML = `<p class="status-line bad">Payment failed: ${esc(e.message)}</p>`;
          $("#payBtn").disabled = false;
        }
      });
    } catch (e) {
      area.innerHTML = `<p class="status-line bad">Could not create invoice: ${esc(e.message)}${mode === "node" ? " — is the demo server + both Fiber nodes running?" : ""}</p>`;
    } finally {
      btn.disabled = false;
    }
  });
}

async function renderLive() {
  app.innerHTML = `
    <div class="overlay card">
      <h2>🔴 LIVE — ${esc(CREATOR.name)}'s stream overlay</h2>
      <p class="hint">Add this page as a browser source in OBS. It updates automatically.</p>
      ${modeBanner()}
      <div id="liveGoal"></div>
      <div id="liveLatest"><p class="empty">Waiting for the next tip…</p></div>
      <h3>Recent tips</h3>
      <div id="liveTips"></div>
    </div>`;
  const tick = async () => {
    try {
      const tips = await getTips();
      const paid = tips.filter((t) => t.status === "paid");
      const total = paid.reduce((s, t) => s + Number(t.amountCkb || 0), 0);
      $("#liveGoal").innerHTML = goalHtml(total);
      const latest = paid[0];
      if (latest) {
        $("#liveLatest").innerHTML = `
          <div class="big-tip">💸 ${esc(latest.name)} just tipped</div>
          <div class="big-amt">${esc(latest.amountCkb)} CKB</div>
          ${latest.message ? `<div>“${esc(latest.message)}”</div>` : ""}`;
      }
      $("#liveTips").innerHTML = tipListHtml(paid);
    } catch (e) { /* keep old content on transient errors */ }
  };
  await tick();
  const iv = setInterval(() => { if (location.hash !== "#/live") return clearInterval(iv); tick(); }, 5000);
}

async function renderDashboard() {
  app.innerHTML = `
    <div class="card"><h2>Creator dashboard — ${esc(CREATOR.name)}</h2>
    ${modeBanner()}
    <div class="kpis" id="kpis"><p class="empty">Loading…</p></div></div>
    <div class="card"><h2>All tips</h2><div id="dashTips"><p class="empty">Loading…</p></div></div>
    <div class="card"><h2>Fiber node status</h2><div id="nodeStatus"><p class="empty">Loading…</p></div></div>`;
  try {
    const [tips, health] = await Promise.all([getTips(), getHealth()]);
    const paid = tips.filter((t) => t.status === "paid");
    const total = paid.reduce((s, t) => s + Number(t.amountCkb || 0), 0);
    const avg = paid.length ? (total / paid.length).toFixed(1) : "0";
    $("#kpis").innerHTML = `
      <div class="kpi"><b>${paid.length}</b><span>tips received</span></div>
      <div class="kpi"><b>${total.toLocaleString()}</b><span>total CKB</span></div>
      <div class="kpi"><b>${avg}</b><span>avg tip (CKB)</span></div>
      <div class="kpi"><b>${Math.min(100, Math.round((total / CREATOR.goalCkb) * 100))}%</b><span>of ${CREATOR.goalCkb.toLocaleString()} CKB goal</span></div>`;
    $("#dashTips").innerHTML = tips.length
      ? `<table><tr><th>Fan</th><th>Amount</th><th>Message</th><th>Status</th><th>When</th></tr>${tips.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.amountCkb)} CKB</td><td>${esc(t.message || "—")}</td><td><span class="pill ${t.status}">${esc(t.status)}</span></td><td>${fmtTime(t.paidAt || t.createdAt)}</td></tr>`).join("")}</table>`
      : `<p class="empty">No tips yet.</p>`;
    $("#nodeStatus").innerHTML = `
      <p>Network: <strong>${esc(health.network)}</strong> · mode: <strong>${esc(health.mode)}</strong></p>
      <p>Creator node: <span class="mono">${esc(health.creator.pubkey)}</span> — ${esc(health.creator.peers)} peers, ${esc(health.creator.channels)} channels</p>
      <p>Fan node: <span class="mono">${esc(health.fan.pubkey)}</span> — ${esc(health.fan.peers)} peers, ${esc(health.fan.channels)} channels</p>
      ${health.channels?.map((c) => `<p>Channel <span class="mono">${esc(c.channelId)}</span> — ${esc(c.state)} · local ${hexToCkb(c.localBalance)} CKB / remote ${hexToCkb(c.remoteBalance)} CKB</p>`).join("") || ""}`;
  } catch (e) {
    $("#kpis").innerHTML = `<p class="empty">Could not load dashboard (${esc(e.message)}). ${mode === "node" ? "Is the demo server running?" : ""}</p>`;
  }
}

async function renderPay() {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const invoice = params.get("invoice") || "";
  const amount = params.get("amount") || "";
  app.innerHTML = `
    <div class="card"><h2>Pay a tip ⚡</h2>
      ${mode === "browser" ? "" : `<p class="hint">Paying an invoice needs a Fiber node. Switch the mode to <strong>Browser node (real)</strong> in the top bar — your browser will run its own Fiber node and pay from it.</p>`}
      <div class="field"><label>Fiber invoice</label><textarea id="payInvoice" rows="3">${esc(invoice)}</textarea></div>
      <div class="field"><label>Amount (testnet CKB)</label><input id="payAmount" type="number" value="${esc(amount)}" placeholder="e.g. 50"></div>
      <button id="doPayBtn">Pay invoice ⚡</button>
      <div id="payResult"></div>
    </div>`;
  $("#doPayBtn").addEventListener("click", async () => {
    const btn = $("#doPayBtn");
    const inv = $("#payInvoice").value.trim();
    if (!inv.startsWith("fibt")) { $("#payResult").innerHTML = `<p class="status-line bad">That does not look like a Fiber invoice (should start with “fibt”).</p>`; return; }
    btn.disabled = true;
    $("#payResult").innerHTML = `<p class="status-line wait">Starting your browser node…</p>`;
    try {
      await ensureBrowserNode((m) => { $("#payResult").innerHTML = `<p class="status-line wait">${esc(m)}</p>`; });
      $("#payResult").innerHTML = `<p class="status-line wait">Paying… routing through the Fiber network.</p>`;
      const payment = await window.SawerFiberBrowser.sendPayment(inv);
      if (payment.status === "Success") {
        $("#payResult").innerHTML = `<p class="status-line ok">✅ Paid! Payment hash <span class="mono">${esc(payment.paymentHash)}</span>${payment.fee ? ` · fee ${esc(payment.fee)} shannon` : ""}. The creator sees it the moment their node reports the invoice Paid. 🎉</p>`;
      } else {
        $("#payResult").innerHTML = `<p class="status-line bad">Payment failed: ${esc(payment.failedError || payment.status)}. Do you have a funded channel with a route to the creator?</p>`;
        btn.disabled = false;
      }
    } catch (e) {
      $("#payResult").innerHTML = `<p class="status-line bad">Could not pay: ${esc(e.message)}</p>`;
      btn.disabled = false;
    }
  });
}

// ---------- router ----------
async function render() {
  const route = location.hash || "#/";
  if (route.startsWith("#/creator")) await renderCreator();
  else if (route.startsWith("#/live")) await renderLive();
  else if (route.startsWith("#/dashboard")) await renderDashboard();
  else if (route.startsWith("#/pay")) await renderPay();
  else await renderHome();
  bindBrowserNodeButton();
}

function bindBrowserNodeButton() {
  const btn = $("#startNodeBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    const box = $("#browserNodeBox");
    btn.disabled = true;
    box.insertAdjacentHTML("beforeend", `<p class="status-line wait" id="nodeLog">Loading WASM node…</p>`);
    const log = (m) => { const el = $("#nodeLog"); if (el) el.textContent = m; };
    try {
      await ensureBrowserNode(log);
      const info = await window.SawerFiberBrowser.nodeInfo();
      const peers = await window.SawerFiberBrowser.listPeers();
      box.innerHTML = `
        <p class="status-line ok">✅ Browser node running — pubkey <span class="mono">${esc(info.pubkey)}</span></p>
        <p>Peers: ${esc(peers.peers?.length ?? info.peersCount ?? 0)} · channels: ${esc(info.channelCount)} · version: ${esc(info.version)}</p>
        <p class="hint">To tip: fund this node's CKB address from the <a href="https://faucet.nervos.org" target="_blank" rel="noopener">faucet</a>, then open a channel (e.g. 500 CKB to bottle <span class="mono">02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71</span>) from the dashboard. The node address is derived from its key — see node info in the dashboard.</p>`;
    } catch (e) {
      btn.disabled = false;
      const el = $("#nodeLog");
      if (el) el.outerHTML = `<p class="status-line bad">Node failed to start: ${esc(e.message)} — this browser may block SharedArrayBuffer (needs COOP/COEP) or WSS. Try Node mode instead.</p>`;
    }
  });
}
window.addEventListener("hashchange", render);
setMode(mode);
