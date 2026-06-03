import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { Box, Button } from "@buschschwick/uac-ui";

/**
 * Live camera barcode scanner. Uses the browser-native `BarcodeDetector` when
 * available (fast, battery-friendly on Android/Chrome) and falls back to ZXing
 * everywhere else (notably iOS Safari). Restricted to the 1D product symbologies
 * printed on records — EAN-13 and UPC-A.
 */
type NativeBarcodeDetector = {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
};

export function BarcodeScanner({
  onDetected,
  onError,
}: {
  onDetected: (code: string) => void;
  onError?: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(true);
  const detectedRef = useRef(false);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let zxingControls: { stop: () => void } | null = null;
    let rafId = 0;

    const finish = (code: string) => {
      if (detectedRef.current) return;
      detectedRef.current = true;
      onDetected(code);
    };

    async function start() {
      try {
        const NativeDetector = (
          window as unknown as {
            BarcodeDetector?: new (opts: {
              formats: string[];
            }) => NativeBarcodeDetector;
          }
        ).BarcodeDetector;

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        if (NativeDetector) {
          const detector = new NativeDetector({
            formats: ["ean_13", "upc_a", "ean_8", "upc_e"],
          });
          const tick = async () => {
            if (stopped || detectedRef.current) return;
            try {
              const codes = await detector.detect(video);
              if (codes[0]?.rawValue) {
                finish(codes[0].rawValue);
                return;
              }
            } catch {
              /* transient detect error, keep scanning */
            }
            rafId = requestAnimationFrame(() => void tick());
          };
          void tick();
        } else {
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.UPC_A,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_E,
          ]);
          const reader = new BrowserMultiFormatReader(hints);
          zxingControls = await reader.decodeFromVideoElement(
            video,
            (result) => {
              if (result) finish(result.getText());
            },
          );
        }
      } catch (err) {
        const message =
          (err as Error).name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access and try again."
            : `Could not start camera: ${(err as Error).message}`;
        onError?.(message);
      }
    }

    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      zxingControls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, onDetected, onError]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Box
        sx={{
          position: "relative",
          width: "100%",
          aspectRatio: "1 / 1",
          border: "1px solid rgba(255,255,255,0.30)",
          overflow: "hidden",
          bgcolor: "#000",
        }}
      >
        <Box
          component="video"
          ref={videoRef}
          muted
          playsInline
          sx={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        {/* reticle */}
        <Box
          sx={{
            position: "absolute",
            inset: "30% 12%",
            border: "2px solid rgba(255,255,255,0.85)",
            pointerEvents: "none",
          }}
        />
      </Box>
      <Button
        variant="outlined"
        fullWidth
        onClick={() => {
          detectedRef.current = false;
          setActive((a) => !a);
        }}
      >
        {active ? "Stop camera" : "Start camera"}
      </Button>
    </Box>
  );
}
