#!/usr/bin/env bash
# Builds the FinZoid Android app (APK) from the current website code.
# Run in Git Bash from this folder:  ./build-apk.sh
# Output: FinZoid.apk in this folder, ready to send to others.
set -e
cd "$(dirname "$0")"

TOOLS="/c/Users/sumuk/AndroidBuild"
export JAVA_HOME="$(ls -d "$TOOLS"/jdk-21* | head -1)"
export ANDROID_HOME="$TOOLS/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

# 1. Build the website and copy it into the Android project
npm run build
npx cap sync android
# The help panel's meaning matcher (34 MB) is not packed into the app; the app loads it from the website when Help is first opened.
rm -rf android/app/src/main/assets/public/helpmodel

# 2. Build the signed release APK
cd android
./gradlew assembleRelease --no-daemon -q
cd ..

cp android/app/build/outputs/apk/release/app-release.apk FinZoid.apk
echo "Done: $(pwd)/FinZoid.apk"
