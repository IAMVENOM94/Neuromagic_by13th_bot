#!/usr/bin/env bash
set -uo pipefail
result=0
bash ./gradlew :app:connectedDebugAndroidTest --no-daemon --stacktrace || result=$?
if [ "$result" -ne 0 ]; then
  mkdir -p device-diagnostics
  adb pull /sdcard/Download/13th-qa device-diagnostics || true
fi
exit "$result"
