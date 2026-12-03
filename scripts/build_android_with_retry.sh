#!/usr/bin/env bash
set -uo pipefail

# Gradle dependency downloads can fail transiently when Maven Central rate-limits
# shared GitHub Actions runners. Retry only known transport/rate-limit failures;
# compilation errors and other deterministic failures stop immediately.
GRADLEW_BIN="${GRADLEW_BIN:-./gradlew}"
MAX_ATTEMPTS="${GRADLE_RETRY_MAX_ATTEMPTS:-4}"
INITIAL_DELAY="${GRADLE_RETRY_INITIAL_DELAY_SECONDS:-15}"
LOG_DIR="${GRADLE_RETRY_LOG_DIR:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}}"

if [[ ! "$MAX_ATTEMPTS" =~ [1-6]+$ ]]; then
  echo "GRADLE_RETRY_MAX_ATTEMPTS must be an integer from 1 to 6." >&2
  exit 2
fi
if [[ ! "$INITIAL_DELAY" =~ ^[0-9]+$ ]]; then
  echo "GRADLE_RETRY_INITIAL_DELAY_SECONDS must be a non-negative integer." >&2
  exit 2
fi
if [[ ! -x "$GRADLEW_BIN" ]]; then
  echo "Gradle wrapper is missing or not executable: $GRADLEW_BIN" >&2
  exit 2
fi

mkdir -p "$LOG_DIR"
build_status=1

for ((attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1)); do
  log_file="$LOG_DIR/grind-gradle-assemble-attempt-${attempt}.log"
  echo "::group::Gradle assembleDebug â attempt $attempt/$MAX_ATTEMPTS"

  "$GRADLEW_BIN" assembleDebug --no-daemon --console=plain 2>&1 | tee "$log_file"
  build_status=${PIPESTATUS[0]}

  echo "::endgroup::"
  if [[ "$build_status" -eq 0 ]]; then
    echo "Gradle assembleDebug succeeded on attempt $attempt."
    exit 0
  fi

  if ! grep -Eiq \
    'status code (429|502|503|504)|HTTP/[0-9.]+ (429|502|503|504)|Too Many Requests|Connection reset|timed out|Temporary failure in name resolution|UnknownHostException' \
    "$log_file"; then
    echo "Gradle failed with a non-transient error (exit $build_status); no retry will be attempted." >&2
    exit "$build_status"
  fi

  if [[ "$attempt" -eq "$MAX_ATTEMPTS" ]]; then
    echo "Gradle still encounters transient repository/network errors after $MAX_ATTEMPTS attempts." >&2
    exit "$build_status"
  fi

  delay=$((INITIAL_DELAY * (2 ** (attempt - 1))))
  echo "::warning::Gradle encountered a transient repository/network error. Retry $((attempt + 1))/$MAX_ATTEMPTS in $delay seconds."
  sleep "$delay"
done

exit "$build_status"
