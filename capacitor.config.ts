import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.sudhanshu.mathsbj",
  appName: "Math Master",
  webDir: "dist",
  server: {
    androidScheme: "https",
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      // Keep the native launch surface until React has mounted the first usable screen.
      launchAutoHide: false,
      launchFadeOutDuration: 180,
      showSpinner: false,
    },
  },
};

export default config;
