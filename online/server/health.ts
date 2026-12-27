// Is anyone playing, and has anything broken? Numbers only: no names, no room codes.
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { Room } from "./room.ts";

const BUILD = process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? "local";
const KEEP = 20, PER_MINUTE = 30;
interface Crash { last: string; times: number; build: string; phone: string; text: string }
const crashes: Crash[] = [];
let total = 0, minute = 0, inMinute = 0;

export function noteCrash(c: { build?: unknown; phone?: unknown; text?: unknown }) {
  const now = Date.now();
  if (now - minute > 60_000) { minute = now; inMinute = 0; }
  if (++inMinute > PER_MINUTE) return; // someone is making them up
  total++;
  const short = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "?");
  const crash = { build: short(c.build, 20), phone: short(c.phone, 20), text: short(c.text, 400) };
  const same = crashes.find((x) => x.text === crash.text && x.build === crash.build);
  if (same) { same.times++; same.last = new Date(now).toISOString(); return; }
  crashes.unshift({ last: new Date(now).toISOString(), times: 1, ...crash });
  crashes.length = Math.min(crashes.length, KEEP);
  console.error("[crash]", JSON.stringify(crash));
}

export function serveHealth(app: Express, rooms: Map<string, Room>) {
  app.get("/healthz", (_req, res) => { res.send("ok"); });
  app.get("/status", (_req, res) => {
    const all = [...rooms.values()], here = (r: Room) => r.seats.filter((s) => s.connected).length;
    res.set("cache-control", "no-store").json({
      build: BUILD, upMinutes: Math.round(process.uptime() / 60),
      rooms: all.length, playing: all.filter((r) => r.phase !== "lobby" && here(r) > 0).length, players: all.reduce((n, r) => n + here(r), 0),
      crashes: total, recent: crashes,
    });
  });
  app.post("/crash", express.text({ type: () => true, limit: "4kb" }), (req, res) => {
    try { noteCrash(JSON.parse(req.body as string) as object); } catch { /* not ours */ }
    res.sendStatus(204);
  });
  app.use("/crash", (_e: unknown, _req: Request, res: Response, _next: NextFunction) => { res.sendStatus(413); }); // too long to be ours
}
