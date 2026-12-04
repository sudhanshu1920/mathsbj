import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import { useAuth } from "@/contexts/AuthContext";

const MAX_NATIVE_SPLASH_WAIT_MS = 2200;

/**
 * Hide the native launch surface after the first usable app paint. Auth and
 * font readiness improve the preferred path, but neither may hold the native
 * splash indefinitely on slow storage, an expired session, or a font stall.
 */
const StartupSplashRelease = () => {
  const { loading } = useAuth();
  const released = useRef(false);
  const releaseRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let releaseScheduled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    const releaseAfterPaint = () => {
      if (cancelled || released.current || releaseScheduled) return;
      releaseScheduled = true;
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          if (cancelled || released.current) return;
          released.current = true;
          void SplashScreen.hide().catch(() => undefined);
        });
      });
    };
    releaseRef.current = releaseAfterPaint;

    // Absolute timeout from mount: auth/font readiness can never extend it.
    const timeoutId = window.setTimeout(releaseAfterPaint, MAX_NATIVE_SPLASH_WAIT_MS);
    return () => {
      cancelled = true;
      releaseRef.current = () => undefined;
      window.clearTimeout(timeoutId);
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  useEffect(() => {
    if (loading || !Capacitor.isNativePlatform()) return;
    void document.fonts.ready.catch(() => undefined).then(() => releaseRef.current());
  }, [loading]);

  return null;
};

export default StartupSplashRelease;
