#!/usr/bin/env bash

set -euo pipefail

MODE="${1:-quick}"

if [[ "$MODE" != "quick" && "$MODE" != "full" ]]; then
  echo "Unsupported mode: $MODE"
  echo "Usage: $0 [quick|full]"
  exit 1
fi

if [[ -z "${JAVA_HOME:-}" ]] && [[ -d "/usr/lib/jvm/java-17-openjdk-amd64" ]]; then
  export JAVA_HOME="/usr/lib/jvm/java-17-openjdk-amd64"
fi

if [[ -n "${JAVA_HOME:-}" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [[ -z "${ANDROID_HOME:-}" ]] && [[ -d "/opt/android-sdk" ]]; then
  export ANDROID_HOME="/opt/android-sdk"
fi

if [[ -n "${ANDROID_HOME:-}" ]]; then
  export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
  export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
fi

COMMON_TASKS=(
  ":app:compileAppDebugKotlin"
  ":app:compileAppDebugJavaWithJavac"
)

FULL_EXTRA_TASKS=(
  ":modules:material-date-time-picker:testDebugUnitTest"
  ":libs:rapidocr:testDebugUnitTest"
)

if [[ "$MODE" == "full" ]]; then
  ./gradlew "${COMMON_TASKS[@]}" "${FULL_EXTRA_TASKS[@]}"
else
  ./gradlew "${COMMON_TASKS[@]}"
fi
