#!/usr/bin/env bash
# Captures de chaque ecran sur le telephone simule (lance par GitHub).
D=app-android/captures; rm -rf $D; mkdir -p $D
A=net.tandemtv.app; M=$A/.MainActivity
adb install -r apk/debug/app-debug.apk || exit 1
adb shell settings put global sysui_demo_allowed 1
adb logcat -c
photo() { adb exec-out screencap -p > /tmp/x.png; convert /tmp/x.png -resize 540x -quality 78 "$D/$1.jpg" 2>/dev/null || cp /tmp/x.png "$D/$1.png"; }
ecran() { # nom, attente, arguments
  local n=$1 s=$2; shift 2
  adb shell am force-stop $A; adb shell am start -W -n $M "$@" > /dev/null; sleep "$s"; photo "$n"
  adb shell pidof $A > /dev/null || echo "!! ARRET sur $n"
}
haut() { adb shell input swipe 540 2050 540 850 900; sleep 3; }
which convert > /dev/null || (sudo apt-get install -y -q imagemagick > /dev/null 2>&1)
ecran 00-bienvenue 9 --ez bienvenue true
adb shell pm grant $A android.permission.POST_NOTIFICATIONS
ecran 01-accueil 22 --es onglet accueil
for i in 2 3 4 5 6 7 8 9; do haut; photo "01-accueil-$i"; done
ecran 02-antenne-tv 14 --es onglet radio --es direct tv
adb shell input keyevent KEYCODE_HOME; sleep 4; photo 02-image-dans-image
ecran 02-antenne-tv-b 12 --es onglet radio --es direct tv
adb shell input tap 540 650; sleep 1; photo 02-commandes-tv
adb shell uiautomator dump /sdcard/u.xml > /dev/null; B=$(adb shell cat /sdcard/u.xml | grep -oE 'exo_fullscreen"[^>]*bounds="[^"]*"' | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')
echo "bouton plein ecran : $B"; set -- $B; [ $# = 4 ] && { adb shell input tap 540 650; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 5; photo 02-plein-ecran; adb shell input keyevent KEYCODE_BACK; sleep 3; photo 02-retour; }
ecran 03-antenne-radio 14 --es onglet radio --es direct radio --es lecture direct
adb shell dumpsys media_session | grep -A12 "$A" | grep -E "state=|description" | head -5
adb shell cmd statusbar expand-notifications; sleep 3; photo 03-commandes-radio; adb shell cmd statusbar collapse
adb shell input keyevent KEYCODE_HOME; sleep 20
echo "Radio en arriere-plan :"; adb shell dumpsys media_session | grep -E "state=PlaybackState" | head -2
ecran 04-videos 10 --es onglet emissions
ecran 05-flash 14 --es onglet flash
ecran 06-plus 6 --es onglet plus
for o in video emission invites sujets; do ecran "10-$o" 9 --es ouvrir $o; done
ecran 11-personne 9 --es ouvrir personne --es cle rony-akrich
ecran 11-flash 7 --es ouvrir flash
adb shell am force-stop $A
adb shell am start -W -a android.intent.action.VIEW -d tandemtv://radio $A > /dev/null; sleep 9; photo 12-lien-radio
adb install -r apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w $A.test/androidx.test.runner.AndroidJUnitRunner | tail -30
adb logcat -d -s VOITURE:I | cut -c40-
for w in petit moyen; do adb pull /sdcard/Android/data/$A/files/widget-$w.png /tmp/w.png > /dev/null && convert /tmp/w.png $D/20-widget-$w.png; done
echo "== Erreurs"; adb logcat -d | grep -E "FATAL|AndroidRuntime|ANR in $A" -A25 | head -120
adb logcat -d | grep -iE "ExoPlaybackException|MoteurHero|GLES.*error" | head -20
ls $D | wc -l; exit 0
