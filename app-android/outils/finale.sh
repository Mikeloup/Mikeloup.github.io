#!/usr/bin/env bash
# La version finale (reduite) sur Android 9 : elle demarre, lit la radio et ouvre les liens.
A=net.tandemtv.app; adb install -r apk/app-release.apk || exit 1
adb logcat -c; r=0
lien() { adb shell am start -W -a android.intent.action.VIEW -d "$1" $A | grep -E "Status|Activity"; sleep "$2"; adb shell pidof $A > /dev/null && echo "OK $1" || { echo "ARRET $1"; r=1; }; }
adb shell am start -W -n $A/.MainActivity | grep Status; sleep 20
adb shell pidof $A > /dev/null || r=1
adb shell uiautomator dump /sdcard/u.xml > /dev/null; adb shell cat /sdcard/u.xml | grep -oE 'text="[^"]+"' | head -12
lien tandemtv://flash 10
adb shell uiautomator dump /sdcard/u.xml > /dev/null; adb shell cat /sdcard/u.xml | grep -oE 'text="[^"]+"' | head -12
lien tandemtv://radio 15
adb shell dumpsys media_session | grep -E "state=PlaybackState|description=" | head -3
lien https://www.tandemtv.net/video/$(curl -s https://www.tandemtv.net/search.json | grep -oE '"id": ?"[A-Za-z0-9_-]{11}"' | head -1 | grep -oE '[A-Za-z0-9_-]{11}')/ 12
adb logcat -d | grep -E "FATAL EXCEPTION|ClassNotFound|NoSuchMethod" -A14 | head -80
adb logcat -d | grep -q "FATAL EXCEPTION" && r=1; exit $r
