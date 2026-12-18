import { describe, expect, it } from "vitest";
import {
  isStudyModeLearningDeepLink,
  parseStudyModeDeepLink,
  STUDY_MODE_DEEP_LINK,
  STUDY_MODE_LEARNING_DEEP_LINK,
} from "./studyModeDeepLink";

describe("Study Mode Learning deep link", () => {
  it("accepts only the app's exact Learning destination", () => {
    expect(STUDY_MODE_LEARNING_DEEP_LINK).toBe("mathmaster://learn");
    expect(isStudyModeLearningDeepLink(STUDY_MODE_LEARNING_DEEP_LINK)).toBe(true);
    expect(isStudyModeLearningDeepLink("mathmaster://learn/")).toBe(true);
    expect(isStudyModeLearningDeepLink("mathmaster://learn?floatingClock=1")).toBe(true);
    expect(isStudyModeLearningDeepLink("mathmaster://learn?target_route=home")).toBe(true);
  });

  it.each([
    "https://example.com/learn",
    "mathmaster://practice",
    "mathmaster://learn/topic",
    "mathmaster://learn?target=practice",
    "mathmaster://learn#practice",
    "mathmaster://user@learn",
    "not a url",
    "",
  ])("rejects unrelated or modified destination %s", (value) => {
    expect(isStudyModeLearningDeepLink(value)).toBe(false);
  });
});

describe("Study Mode control deep links", () => {
  it("parses only whitelisted unlock and fix actions", () => {
    expect(STUDY_MODE_DEEP_LINK).toBe("mathmaster://study-mode");
    expect(parseStudyModeDeepLink("mathmaster://study-mode?unlock=1")).toEqual({ type: "unlock" });
    expect(parseStudyModeDeepLink("mathmaster://study-mode/?fix=permissions")).toEqual({
      type: "fix",
      target: "permissions",
    });
    expect(parseStudyModeDeepLink("mathmaster://study-mode?fix=usage")).toEqual({
      type: "fix",
      target: "usage",
    });
    expect(parseStudyModeDeepLink("mathmaster://study-mode?fix=nfc")).toEqual({
      type: "fix",
      target: "nfc",
    });
  });

  it.each([
    "mathmaster://study-mode",
    "mathmaster://study-mode?unlock=0",
    "mathmaster://study-mode?unlock=1&fix=usage",
    "mathmaster://study-mode?fix=unknown",
    "mathmaster://study-mode/extra?unlock=1",
    "mathmaster://study-mode?unlock=1#hash",
    "mathmaster://user@study-mode?unlock=1",
    "https://example.com/study-mode?unlock=1",
    "",
  ])("rejects disallowed Study Mode deep link %s", (value) => {
    expect(parseStudyModeDeepLink(value)).toBeNull();
  });
});
