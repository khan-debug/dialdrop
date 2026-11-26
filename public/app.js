const WORDS = ("amber apple arrow beach berry birch brave bread brick brook candy cedar chalk cherry cloud clover " +
  "coral crane daisy delta eagle ember falcon fern field flame forest frost garden ginger globe grape " +
  "harbor hazel honey island ivory jade jungle kite lemon lily lotus mango maple meadow melon mint " +
  "moon olive orange otter panda pearl pepper river robin rocket silver stone sunny tiger tulip violet").split(" ");
const CODE = /^[a-z]{3,8}-[a-z]{3,8}-[a-z]{3,8}-\d{4}$/;
const $ = (id) => document.getElementById(id);

// storage can throw in private mode
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

let role, code, ws, retry, beat, items = [], lastPong = 0;

function rand(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
const newCode = () => [0, 1, 2].map(() => WORDS[rand(WORDS.length)]).join("-") + "-" + (1000 + rand(9000));

function show(id) {
  for (const s of ["home", "join", "room"]) $(s).hidden = s !== id;
  $("leave").hidden = id !== "room";
}

function choose(r) {
  role = r;
  const saved = store.get("code-" + r);
  if (saved) return enter(saved);
  if (r === "laptop") return enter(newCode());
  show("join");
}

function enter(c) {
  code = c;
  store.set("code-" + role, c);
  store.set("role", role);
  show("room");
  const laptop = role === "laptop";
  $("pair").hidden = !laptop;
  $("entry").hidden = !laptop;
  $("clear").hidden = !laptop;
  if (laptop) {
    $("code").textContent = code;
    const qr = qrcode(0, "M");
    qr.addData(phoneLink());
    qr.make();
    $("qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  }
  items = [];
  render();
  connect();
}

// code lives in the # part, which is not sent in the page request
const phoneLink = () => location.origin + location.pathname + "#pair=" + code;

function connect() {
  disconnect();
  $("status").textContent = "Connecting…";
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const sock = (ws = new WebSocket(`${proto}//${location.host}/ws?code=${code}&role=${role}`));
  sock.onopen = () => {
    lastPong = Date.now();
    beat = setInterval(() => {
      if (Date.now() - lastPong > 45000) return connect();
      if (sock.readyState === 1) sock.send("ping");
    }, 20000);
  };
  sock.onmessage = (e) => {
    lastPong = Date.now();
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.type === "items") { items = m.items; render(); }
    if (m.type === "presence") {
      const other = role === "laptop" ? "phone" : "laptop";
      $("status").textContent = m[other] ? `🟢 ${other} connected` : `🟡 Waiting for ${other}`;
    }
  };
  sock.onclose = () => {
    clearInterval(beat);
    $("status").textContent = "🔴 Disconnected. Reconnecting…";
    retry = setTimeout(connect, 2000);
  };
}

function disconnect() {
  clearTimeout(retry);
  clearInterval(beat);
  if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); ws = null; }
}

function send(msg) {
  if (ws?.readyState !== 1) return false;
  ws.send(JSON.stringify(msg));
  return true;
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function render() {
  // phone: uncalled first
  const view = role === "phone" ? [...items].sort((a, b) => a.called - b.called) : items;
  $("list").replaceChildren(...view.map((i) => {
    const li = el("li", "", i.called ? "called" : "");
    const entry = el(role === "phone" ? "a" : "div", "", "entry");
    entry.append(el("b", i.name || "Unknown"), el("span", i.number));
    if (role === "phone") {
      entry.href = "tel:" + i.number.replace(/#/g, "%23");
      entry.onclick = () => send({ type: "called", id: i.id, called: true });
    }
    const side = el("button", role === "laptop" ? "✕" : i.called ? "↺" : "✓", "ghost");
    side.setAttribute("aria-label", role === "laptop" ? "Delete" : i.called ? "Mark not called" : "Mark called");
    side.onclick = () => send(role === "laptop" ? { type: "delete", id: i.id } : { type: "called", id: i.id, called: !i.called });
    li.append(entry, side);
    return li;
  }));
  $("empty").hidden = items.length > 0;
}

const clean = (n) => n.replace(/[^\d+*#]/g, "");
const valid = (n) => /\d{3,}/.test(clean(n));

function addEntries(entries) {
  const ok = send({ type: "add", entries });
  $("addError").textContent = ok ? "" : "Not connected yet. Try again.";
  return ok;
}

$("addForm").onsubmit = (e) => {
  e.preventDefault();
  const number = $("number").value;
  if (!valid(number)) return ($("addError").textContent = "Enter a valid number.");
  if (addEntries([{ number, name: $("name").value }])) {
    e.target.reset();
    $("number").focus();
  }
};

// accepts "number, name", "name, number" or tab-separated (spreadsheet paste)
function parseLine(line) {
  const parts = line.split(/[,\t;]/).map((s) => s.trim()).filter(Boolean);
  const at = parts.findIndex((p) => /^[+\d\s().*#-]+$/.test(p) && valid(p));
  if (at < 0) return null;
  const [number] = parts.splice(at, 1);
  return { number, name: parts.join(", ") };
}

$("bulkAdd").onclick = () => {
  const lines = $("bulk").value.split("\n").filter((l) => l.trim());
  const entries = [], bad = [];
  for (const l of lines) {
    const p = parseLine(l);
    p ? entries.push(p) : bad.push(l);
  }
  if (entries.length && !addEntries(entries)) return;
  $("bulk").value = bad.join("\n");
  $("addError").textContent = bad.length ? `${bad.length} line(s) had no valid number and were left in the box.` : "";
};

document.querySelectorAll("[data-role]").forEach((b) => (b.onclick = () => choose(b.dataset.role)));
$("joinForm").onsubmit = (e) => {
  e.preventDefault();
  const c = $("codeInput").value.trim().toLowerCase().replace(/\s+/g, "-");
  if (!CODE.test(c)) return ($("joinError").textContent = "Format: word-word-word-1234");
  $("joinError").textContent = "";
  enter(c);
};
$("back").onclick = () => show("home");
$("leave").onclick = () => {
  if (!confirm("Unpair this device?")) return;
  disconnect();
  store.del("code-" + role);
  store.del("role");
  show("home");
};
$("clear").onclick = () => confirm("Delete all numbers?") && send({ type: "clear" });
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(phoneLink()); $("copy").textContent = "Copied"; }
  catch { prompt("Copy this link:", phoneLink()); }
};

// phones drop the socket while the dialer is open
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("room").hidden) connect();
});

function start() {
  const m = location.hash.match(/^#pair=(.+)$/);
  if (m && CODE.test(m[1])) {
    history.replaceState(null, "", location.pathname);
    role = "phone";
    return enter(m[1]);
  }
  // first visit shows the chooser; reload resumes the pairing
  const r = store.get("role");
  if (r && store.get("code-" + r)) choose(r);
}
addEventListener("hashchange", start);
start();
