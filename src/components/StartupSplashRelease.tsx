import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Releases the Android launch splash only after auth has settled and the
 * committed app screen has survived two browser paint opportunities.
 * This component remains mounted across route changes, so warm foreground
 * transitions never replay the launch splash.
 */
const StartupSplashRelease = () => {
  const { loading } = useAuth();
  const released = useRef(false);

  useEffect(() => {
    if (loading || released.current || !Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let firstFrame = 0;
    let secondFrame = 0;

    void document.fonts.ready.catch(() => undefined).then(() => {
      if (cancelled) return;

      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          if (cancelled || released.current) return;
          released.current = true;
          void SplashScreen.hide().catch(() => undefined);
        });
      });
    });

    return () => {
      cancelled = true;
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [loading]);

  return null;
};

export default StartupSplashRelease;
