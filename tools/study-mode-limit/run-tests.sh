#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM
javac -source 8 -target 8 -nowarn -d "$TMP" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeDayUsage.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeLimitPolicy.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeReelPolicy.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeReelCounter.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeUsageQuota.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/StudyModeNfcTag.java" \
  "$ROOT/tools/study-mode-limit/StudyModeLimitPolicyTest.java" \
  "$ROOT/tools/study-mode-limit/StudyModeReelPolicyTest.java" \
  "$ROOT/tools/study-mode-limit/StudyModeReelCounterTest.java" \
  "$ROOT/tools/study-mode-limit/StudyModeUsageQuotaTest.java" \
  "$ROOT/tools/study-mode-limit/StudyModeNfcTagTest.java"
java -cp "$TMP" com.sudhanshu.mathsbj.StudyModeLimitPolicyTest
java -cp "$TMP" com.sudhanshu.mathsbj.StudyModeReelPolicyTest
java -cp "$TMP" com.sudhanshu.mathsbj.StudyModeReelCounterTest
java -cp "$TMP" com.sudhanshu.mathsbj.StudyModeUsageQuotaTest
java -cp "$TMP" com.sudhanshu.mathsbj.StudyModeNfcTagTest
