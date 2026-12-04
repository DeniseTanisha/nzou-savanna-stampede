// Shared leaderboard for Nzou's Savanna Stampede.
// GET  /api/scores  -> { top: [{ n, s, lv }] }        (top 10)
// POST /api/scores  -> { ok, rank, top }               body: { n, s, lv }
// Each score is its own key in Netlify Blobs, so two players saving at the
// same moment never overwrite each other. The key holds everything we need:
//   <999999999 - score, 9 digits>~<level>~<time>~<random>~<name, URL-encoded>
import { getStore } from "@netlify/blobs";

const MAX_SCORE = 60000;
const KEEP = 300;
const BLOCKED = ["fuck", "shit", "bitch", "cunt", "dick", "pussy", "nigg", "fag", "kaffir", "poes", "naai", "doos", "bastard", "whore", "slut", "asshole", "rape", "penis", "vagina", "sex", "nazi", "hitler"];

export function cleanName(raw) {
  let n = String(raw ?? "").replace(/[\u0000-\u001f\u007f<>"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 14);
  const squashed = n.toLowerCase().replace(/0/g, "o").replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[4@]/g, "a").replace(/[5$]/g, "s").replace(/7/g, "t").replace(/[^a-z]/g, "");
  if (!n || BLOCKED.some((w) => squashed.includes(w))) n = "Nzou fan";
  return n;
}

export function makeKey(name, score, level, now = Date.now()) {
  const inv = String(999999999 - score).padStart(9, "0");
  const rand = Math.random().toString(36).slice(2, 8);
  return `${inv}~${level}~${now}~${rand}~${encodeURIComponent(name)}`;
}

export function parseKey(key) {
  const p = key.split("~");
  if (p.length < 5) return null;
  const s = 999999999 - Number(p[0]);
  const lv = Number(p[1]);
  let n;
  try { n = decodeURIComponent(p.slice(4).join("~")); } catch { return null; }
  if (!Number.isFinite(s) || !Number.isFinite(lv)) return null;
  return { n, s, lv };
}

async function sortedKeys(store) {
  const { blobs } = await store.list();
  return blobs.map((b) => b.key).filter((k) => parseKey(k)).sort();
}

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default async (req) => {
  const store = getStore({ name: "leaderboard", consistency: "strong" });

  if (req.method === "GET") {
    const keys = await sortedKeys(store);
    return json({ top: keys.slice(0, 10).map(parseKey) });
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
    const s = Math.floor(Number(body?.s));
    const lv = Math.floor(Number(body?.lv));
    if (!Number.isFinite(s) || s <= 0 || s > MAX_SCORE) return json({ error: "That score does not look right" }, 400);
    if (!Number.isFinite(lv) || lv < 1 || lv > 6) return json({ error: "That level does not look right" }, 400);
    const n = cleanName(body?.n);
    const key = makeKey(n, s, lv);
    await store.set(key, "");
    const keys = await sortedKeys(store);
    if (keys.length > KEEP) await Promise.all(keys.slice(KEEP).map((k) => store.delete(k)));
    const rank = keys.indexOf(key) + 1;
    return json({ ok: true, rank: rank || null, top: keys.slice(0, 10).map(parseKey) });
  }

  return json({ error: "Method not allowed" }, 405);
};

export const config = {
  path: "/api/scores",
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
