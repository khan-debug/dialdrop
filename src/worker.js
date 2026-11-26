import { DurableObject } from "cloudflare:workers";

const CODE = /^[a-z]{3,8}-[a-z]{3,8}-[a-z]{3,8}-\d{4}$/;
const TTL = 24 * 60 * 60 * 1000; // room wiped after 24h without changes
const MAX = 500;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(req);
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 });
    const origin = req.headers.get("Origin");
    if (origin && new URL(origin).host !== url.host) return new Response("Forbidden", { status: 403 });
    const code = url.searchParams.get("code") || "";
    if (!CODE.test(code)) return new Response("Bad code", { status: 400 });
    // one isolated room per pairing code
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req) {
    const role = new URL(req.url).searchParams.get("role") === "phone" ? "phone" : "laptop";
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [role]);
    server.send(JSON.stringify({ type: "items", items: await this.items() }));
    this.presence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async items() {
    return (await this.ctx.storage.get("items")) || [];
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    let items = await this.items();
    if (m.type === "add" && Array.isArray(m.entries)) {
      for (const e of m.entries.slice(0, MAX)) {
        const number = String(e?.number ?? "").replace(/[^\d+*#]/g, "").slice(0, 25);
        const name = String(e?.name ?? "").trim().slice(0, 100);
        if (number && items.length < MAX) items.push({ id: crypto.randomUUID(), number, name, called: false });
      }
    } else if (m.type === "called") {
      items = items.map((i) => (i.id === m.id ? { ...i, called: !!m.called } : i));
    } else if (m.type === "delete") {
      items = items.filter((i) => i.id !== m.id);
    } else if (m.type === "clear") {
      items = [];
    } else return;
    await this.ctx.storage.put("items", items);
    await this.ctx.storage.setAlarm(Date.now() + TTL);
    this.broadcast({ type: "items", items });
  }

  webSocketClose(ws) { this.presence(ws); }
  webSocketError(ws) { this.presence(ws); }

  presence(leaving) {
    const count = (r) => this.ctx.getWebSockets(r).filter((s) => s !== leaving && s.readyState === 1).length;
    this.broadcast({ type: "presence", laptop: count("laptop"), phone: count("phone") }, leaving);
  }

  broadcast(msg, skip) {
    const data = JSON.stringify(msg);
    for (const s of this.ctx.getWebSockets()) {
      if (s === skip) continue;
      try { s.send(data); } catch {}
    }
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
    this.broadcast({ type: "items", items: [] });
  }
}
