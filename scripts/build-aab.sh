#!/usr/bin/env bash
# Play 업로드용 AAB 빌드. 결과는 Downloads/naechimban-<versionName>-<versionCode>.aab 한 곳에만 남긴다.
# (빌드 중간 파일은 OneDrive 동기화 충돌을 피하려고 AppData/Local/naechimban-build 에 만들고, 완성본은 옮긴다)
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=$(grep -oP 'versionName "\K[^"]+' android/app/build.gradle)
CODE=$(grep -oP 'versionCode \K[0-9]+' android/app/build.gradle)
OUT_DIR="$USERPROFILE/Downloads"
BUILD_DIR="C:/Users/$USERNAME/AppData/Local/naechimban-build"
npm run build
rm -rf android/app/src/main/assets/public
npx cap sync android
(cd android && ./gradlew :app:bundleRelease --init-script outside-onedrive.gradle --console=plain)
rm -f "$OUT_DIR"/naechimban-*.aab
mv "$BUILD_DIR/app/outputs/bundle/release/app-release.aab" "$OUT_DIR/naechimban-$NAME-$CODE.aab"
ls -l "$OUT_DIR/naechimban-$NAME-$CODE.aab"
