export const STUDY_MODE_LEARNING_DEEP_LINK = "mathmaster://learn";
export const STUDY_MODE_DEEP_LINK = "mathmaster://study-mode";

export const ALLOWED_STUDY_MODE_FIX_TARGETS = [
  "permissions",
  "usage",
  "overlay",
  "battery",
  "exactAlarm",
  "notifications",
  "dnd",
  "nfc",
] as const;

export type StudyModeFixTarget = (typeof ALLOWED_STUDY_MODE_FIX_TARGETS)[number];

export type StudyModeDeepLinkAction =
  | { type: "unlock" }
  | { type: "fix"; target: StudyModeFixTarget };

export function isStudyModeLearningDeepLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "mathmaster:"
      && url.hostname === "learn"
      && (url.pathname === "" || url.pathname === "/")
      && url.username === ""
      && url.password === ""
      && url.port === ""
      && (url.search === "" || url.search === "?floatingClock=1" || url.search === "?target_route=home")
      && url.hash === "";
  } catch {
    return false;
  }
}

export function parseStudyModeDeepLink(value: string): StudyModeDeepLinkAction | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "mathmaster:"
      || url.hostname !== "study-mode"
      || (url.pathname !== "" && url.pathname !== "/")
      || url.username !== ""
      || url.password !== ""
      || url.port !== ""
      || url.hash !== ""
    ) {
      return null;
    }
    const entries = [...url.searchParams.entries()];
    if (entries.length !== 1) return null;
    const [key, paramValue] = entries[0];
    if (key === "unlock" && paramValue === "1") {
      return { type: "unlock" };
    }
    if (key === "fix" && (ALLOWED_STUDY_MODE_FIX_TARGETS as readonly string[]).includes(paramValue)) {
      return { type: "fix", target: paramValue as StudyModeFixTarget };
    }
    return null;
  } catch {
    return null;
  }
}
