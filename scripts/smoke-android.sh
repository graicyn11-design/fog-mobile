#!/usr/bin/env bash
# Installs the APK on the running emulator, opens it, taps "Try the demo", and checks the app is
# still running. Saves screenshots, the UI tree and the full log to the output folder.
# Usage: smoke-android.sh <apk> <package> <out-dir>
set -u
APK="$1"; PKG="$2"; OUT="$3"
mkdir -p "$OUT"

alive() { [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]; }
report() {
  adb logcat -d > "$OUT/logcat.txt"
  adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null || true
  echo "----- crash buffer -----"; tail -n 80 "$OUT/crash.txt" || true
  echo "----- app errors -----"
  grep -E "AndroidRuntime|ReactNativeJS|ReactNative|SoLoader|libc   |DEBUG   |$PKG" "$OUT/logcat.txt" | grep -vE " V | D " | tail -n 120 || true
}
tap_text() {
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/ui.xml" > /dev/null 2>&1
  local b
  b=$(grep -o "text=\"$1\"[^>]*bounds=\"\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]\"" "$OUT/ui.xml" | grep -o 'bounds="[^"]*"' | head -1 | grep -o '[0-9]\+')
  [ -z "$b" ] && return 1
  set -- $b
  adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
}

adb wait-for-device
adb install -r -g "$APK" || { echo "::error::Install failed"; exit 1; }
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null
sleep 25
adb exec-out screencap -p > "$OUT/1-launch.png"
if ! alive; then
  echo "::error::The app closed right after launch"
  report
  exit 1
fi
echo "App is running after launch."

if tap_text "Try the demo"; then
  sleep 10
  adb exec-out screencap -p > "$OUT/2-demo.png"
  if ! alive; then
    echo "::error::The app closed after opening the demo"
    report
    exit 1
  fi
  echo "Demo opened and the app is still running."
else
  echo "::warning::Couldn't find the 'Try the demo' button on screen (see 1-launch.png and ui.xml)."
fi
report > /dev/null
exit 0
