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

  useEffect(() => {
    if (released.current || !Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;
    const releaseAfterPaint = () => {
      if (cancelled || released.current) return;
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          if (cancelled || released.current) return;
          released.current = true;
          void SplashScreen.hide().catch(() => undefined);
        });
      });
    };

    // A bounded fallback prevents a slow auth read or document.fonts.ready
    // promise from leaving Android on the launch image for many seconds.
    const timeoutId = window.setTimeout(releaseAfterPaint, MAX_NATIVE_SPLASH_WAIT_MS);
    if (!loading) {
      void document.fonts.ready.catch(() => undefined).then(releaseAfterPaint);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [loading]);

  return null;
};

export default StartupSplashRelease;
