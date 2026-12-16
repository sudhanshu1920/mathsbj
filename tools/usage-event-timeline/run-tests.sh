#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM
# javac -source 8 rejects the Android typing but not the logic: the stubs under stubs/ only provide
# the android.* surface the real data source compiles against.
javac -source 8 -target 8 -nowarn -d "$TMP" \
  $(find "$ROOT/tools/usage-event-timeline/stubs" -name '*.java') \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageEventTimeline.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageStatsDayBucket.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageDayAttribution.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageDataSource.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/WidgetScreenTimeCachePolicy.java" \
  "$ROOT/android-native/com/sudhanshu/mathsbj/UsageMetrics.java" \
  "$ROOT/tools/usage-event-timeline/UsageEventTimelineTest.java" \
  "$ROOT/tools/usage-event-timeline/UsageStatsDayBucketTest.java" \
  "$ROOT/tools/usage-event-timeline/UsageDayAttributionTest.java" \
  "$ROOT/tools/usage-event-timeline/UsageDataSourceTest.java" \
  "$ROOT/tools/usage-event-timeline/WidgetScreenTimeCachePolicyTest.java"
java -cp "$TMP" com.sudhanshu.mathsbj.UsageEventTimelineTest
java -cp "$TMP" com.sudhanshu.mathsbj.UsageStatsDayBucketTest
java -cp "$TMP" com.sudhanshu.mathsbj.UsageDayAttributionTest
java -cp "$TMP" com.sudhanshu.mathsbj.UsageDataSourceTest
java -cp "$TMP" com.sudhanshu.mathsbj.WidgetScreenTimeCachePolicyTest
