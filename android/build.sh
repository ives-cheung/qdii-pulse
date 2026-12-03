#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/assets/web" build
cp -R ../dist/. "$work/assets/web/"
"$tools/aapt2" compile --dir res -o "$work/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$work/assets" -o "$work/resources.apk" "$work/resources.zip"
javac --release 8 -classpath "$platform" -d "$work/classes" MainActivity.java
"$tools/d8" --min-api 26 --lib "$platform" --output "$work/dex" "$work"/classes/com/qdiipulse/app/*.class
(cd "$work/dex" && zip -q "$work/resources.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/resources.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "${QDII_ANDROID_KEYSTORE:-$HOME/.android/debug.keystore}" \
  --ks-pass pass:android --key-pass pass:android --out build/qdii-pulse-debug.apk "$work/aligned.apk"
"$tools/apksigner" verify build/qdii-pulse-debug.apk
