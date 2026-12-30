"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
/** Uses the phone's built-in barcode reader when there is one, and jsQR everywhere else (including iPhone). */
export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stopped = false, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
      } catch (e) {
        return setError(e instanceof DOMException && e.name === "NotAllowedError" ? "Camera access is blocked. Allow it in your browser settings, or type the code below." : "No camera is available. Type the code below.");
      }
      const el = video.current;
      if (stopped || !el) return stream.getTracks().forEach((t) => t.stop());
      el.srcObject = stream;
      await el.play().catch(() => {});
      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      let native: Detector | null = null;
      try { native = Native ? new Native({ formats: ["qr_code"] }) : null; } catch { /* unsupported format list: fall through to jsQR */ }
      const jsQR = native ? null : (await import("jsqr")).default;
      const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true })!;
      const tick = async () => {
        if (stopped) return;
        let code: string | undefined;
        if (el.readyState >= 2) {
          if (native) code = (await native.detect(el).catch(() => []))[0]?.rawValue;
          else if (jsQR) {
            const scale = Math.min(1, 720 / el.videoWidth);
            canvas.width = el.videoWidth * scale; canvas.height = el.videoHeight * scale;
            g.drawImage(el, 0, 0, canvas.width, canvas.height);
            code = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data;
          }
        }
        if (code && !stopped) { stopped = true; return onCode(code); }
        timer = setTimeout(() => void tick(), 160);
      };
      void tick();
    })();
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  if (error) return <div className="rounded-panel bg-mango-tint p-4 text-mango-ink"><p className="font-medium">{error}</p><Button variant="outline" size="sm" className="mt-3" onClick={onClose}>Close scanner</Button></div>;
  return <div className="relative overflow-hidden rounded-2xl bg-ink"><video ref={video} muted playsInline className="aspect-[4/3] w-full object-cover" aria-label="Camera view" /><div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center"><div className="aspect-square h-3/5 rounded-3xl border-4 border-mango" /></div><Button variant="outline" size="sm" className="absolute right-3 bottom-3" onClick={onClose}>Cancel</Button></div>;
}
