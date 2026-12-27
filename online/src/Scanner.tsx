// «امسح رمز المضيف» — read the host's QR with the camera, inside the page. (The
// phone's own camera app works too: it opens the link, which lands on the same spot.)
import { useEffect, useRef, useState } from "react";
import { Overlay } from "./ui";
import { buzz } from "./sound";
import { isTouch } from "./device";
import { codeFromScan } from "./invite";
import { refreshIfOld } from "./update";

// browsers expose the camera only on https (or localhost) → otherwise no button
export const canScan = () => isTouch() && !!navigator.mediaDevices?.getUserMedia;

const TEXT = {
  opening: "نفتح الكاميرا…",
  aim: "وجّه الكاميرا على الرمز اللي في شاشة المضيف",
  other: "هذا مو رمز غرفة، دوّر الرمز اللي في شاشة المضيف",
  denied: "الكاميرا مقفلة على الموقع. اسمح لها من إعدادات المتصفح، أو اكتب الكود بيدك.",
  failed: "ما قدرنا نفتح الكاميرا، اكتب الكود بيدك.",
};

export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<keyof typeof TEXT>("opening");

  useEffect(() => {
    let done = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { done = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };

    (async () => {
      const [{ default: readQR }] = await Promise.all([
        // loaded only when someone actually scans; gone from the site = this tab is from before an update
        import("jsqr").catch((e) => { void refreshIfOld(); throw e; }),
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } })
          .then((s) => { stream = s; if (done) stop(); }),
      ]);
      if (done) return;
      const el = video.current!;
      el.srcObject = stream;
      await el.play();
      setStatus("aim");

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        if (done) return;
        // read exactly the centre square the player sees in the frame
        const side = Math.min(el.videoWidth, el.videoHeight);
        if (side) {
          const px = Math.min(side, 640);
          canvas.width = canvas.height = px;
          ctx.drawImage(el, (el.videoWidth - side) / 2, (el.videoHeight - side) / 2, side, side, 0, 0, px, px);
          const hit = readQR(ctx.getImageData(0, 0, px, px).data, px, px, { inversionAttempts: "dontInvert" });
          const code = hit && codeFromScan(hit.data);
          if (code) { stop(); buzz(60); onCode(code); return; }
          if (hit?.data) setStatus("other");
        }
        timer = setTimeout(look, 120);
      };
      look();
    })().catch((e: unknown) => {
      if (!done) setStatus((e as Error)?.name === "NotAllowedError" ? "denied" : "failed");
      stop();
    });
    return stop;
  }, []); // onCode can't change while the overlay is up

  const live = status === "aim" || status === "other";
  return (
    <Overlay title="امسح رمز المضيف" onClose={onClose}>
      {status !== "denied" && status !== "failed" && (
        <div className={`scan-frame ${live ? "live" : ""}`}><video ref={video} playsInline muted /></div>
      )}
      <div className="note center" role="status">{TEXT[status]}</div>
    </Overlay>
  );
}
