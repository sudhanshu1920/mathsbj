import { describe, expect, it } from "vitest";
import {
  getStudyModeStatus,
  setStudyModeNfcConfig,
  setStudyModeScreenTimeIsland,
  setStudyModeUsageLimit,
} from "./studyMode";

describe("Screen Time Island settings bridge", () => {
  it("defaults to enabled at five minutes without native Android", async () => {
    const status = await getStudyModeStatus();
    expect(status.screenTimeIslandEnabled).toBe(true);
    expect(status.screenTimeIslandIntervalMinutes).toBe(5);
  });

  it.each([0, -1, 11, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid interval before invoking the native bridge (%s)",
    async (minutes) => {
      await expect(setStudyModeScreenTimeIsland(true, minutes))
        .rejects.toThrow("integer from 1 to 10 minutes");
    },
  );

  it("rejects a non-boolean enabled value", async () => {
    await expect(setStudyModeScreenTimeIsland(1 as unknown as boolean, 5))
      .rejects.toThrow("enabled state must be a boolean");
  });

  it("requires Android for valid setting writes", async () => {
    await expect(setStudyModeScreenTimeIsland(false, 5))
      .rejects.toThrow("requires the Android app");
  });
});

describe("Daily Limit and NFC bridge validation", () => {
  it("exposes Daily Limit and NFC defaults without native Android", async () => {
    const status = await getStudyModeStatus();
    expect(status.usageLimit?.enabled).toBe(false);
    expect(status.usageLimit?.dailyMinutes).toBe(60);
    expect(status.usageLimit?.pauseBeforeOpenEnabled).toBe(true);
    expect(status.usageLimit?.unlockWindowMinutes).toBe(10);
    expect(status.nfc?.tagMode).toBe("registered");
    expect(status.nfc?.enabled).toBe(false);
  });

  it("rejects invalid daily limit minutes and unlock windows before invoking native code", async () => {
    await expect(setStudyModeUsageLimit({
      enabled: true, dailyMinutes: 10, pauseBeforeOpenEnabled: true, unlockWindowMinutes: 10,
    })).rejects.toThrow("15 and 720");

    await expect(setStudyModeUsageLimit({
      enabled: true, dailyMinutes: 62, pauseBeforeOpenEnabled: true, unlockWindowMinutes: 10,
    })).rejects.toThrow("5-minute steps");

    await expect(setStudyModeUsageLimit({
      enabled: true, dailyMinutes: 60, pauseBeforeOpenEnabled: true, unlockWindowMinutes: 7,
    })).rejects.toThrow("unlock window");
  });

  it("rejects invalid NFC tag modes before invoking native code", async () => {
    await expect(setStudyModeNfcConfig({
      enabled: true,
      tagMode: "wildcard" as "registered",
    })).rejects.toThrow("registered");
  });
});
