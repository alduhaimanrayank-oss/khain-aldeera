// The free server forgets every room when it restarts (an update, a crash, a quiet spell). So
// each phone in a room carries a copy of it and hands it back afterwards. The copy holds
// everyone's secret team, so it is locked: a phone can carry it, but not read or change it.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { SavedRoom } from "./room.ts";

// The same key before and after a restart (render.yaml has one made). Without it, as on your
// own computer, every start makes its own, and copies from before are simply refused.
const KEY = createHash("sha256").update(process.env.ROOM_KEY || randomBytes(32)).digest();
const SHAPE = Buffer.from("khain-room-1"); // change it when SavedRoom changes: older copies are then refused
const BLOCK = 2048; // padded to full blocks, or the length would hint at which cards were dealt

export function lock(room: SavedRoom): string {
  const data = deflateRawSync(JSON.stringify(room));
  const size = Buffer.alloc(4); size.writeUInt32LE(data.length);
  const pad = Buffer.alloc((BLOCK - ((size.length + data.length) % BLOCK)) % BLOCK);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", KEY, iv).setAAD(SHAPE);
  return Buffer.concat([iv, c.update(Buffer.concat([size, data, pad])), c.final(), c.getAuthTag()]).toString("base64url");
}

/** null = not made by this server, changed on the way, or from an older version of the game. */
export function unlock(copy: string): SavedRoom | null {
  try {
    const box = Buffer.from(copy, "base64url");
    const d = createDecipheriv("aes-256-gcm", KEY, box.subarray(0, 12), { authTagLength: 16 }).setAAD(SHAPE).setAuthTag(box.subarray(-16));
    const open = Buffer.concat([d.update(box.subarray(12, -16)), d.final()]);
    return JSON.parse(inflateRawSync(open.subarray(4, 4 + open.readUInt32LE(0))).toString()) as SavedRoom;
  } catch { return null; }
}
