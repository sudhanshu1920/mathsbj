#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM
javac -source 8 -target 8 -d "$TMP" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageEventTimeline.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageStatsDayBucket.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/WidgetScreenTimeCachePolicy.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageMetrics.java" \
  "$ROOT/tools/usage-event-timeline/UsageEventTimelineTest.java" \
  "$ROOT/tools/usage-event-timeline/UsageStatsDayBucketTest.java" \
  "$ROOT/tools/usage-event-timeline/WidgetScreenTimeCachePolicyTest.java"
java -cp "$TMP" com.sudhanshu.mathsbj.UsageEventTimelineTest
java -cp "$TMP" com.sudhanshu.mathsbj.UsageStatsDayBucketTest
java -cp "$TMP" com.sudhanshu.mathsbj.WidgetScreenTimeCachePolicyTest
