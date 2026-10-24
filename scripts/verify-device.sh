#!/usr/bin/env bash
set -uo pipefail
result=0
bash ./gradlew :app:connectedDebugAndroidTest --no-daemon --stacktrace || result=$?
if [ "$result" -ne 0 ]; then
  mkdir -p device-diagnostics
  adb pull /sdcard/Android/data/com.thirteenth.codedating/files/qa device-diagnostics || true
fi
exit "$result"
