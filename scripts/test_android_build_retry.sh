#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cat > "$TMP/gradlew-retry" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
counter_file="$GRADLE_RETRY_TEST_COUNTER"
count="$(cat "$counter_file")"
count=$((count + 1))
printf '%s' "$count" > "$counter_file"
if [[ "$count" -lt 3 ]]; then
  echo "Could not GET Maven dependency: Received status code 429 from server: Too Many Requests" >&2
  exit 1
fi
echo "BUILD SUCCESSFUL"
FAKE

cat > "$TMP/gradlew-permanent" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
counter_file="$GRADLE_RETRY_TEST_COUNTER"
count="$(cat "$counter_file")"
count=$((count + 1))
printf '%s' "$count" > "$counter_file"
echo "Compilation failed: unresolved reference in application source" >&2
exit 23
FAKE

cat > "$TMP/gradlew-exhaust" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
counter_file="$GRADLE_RETRY_TEST_COUNTER"
count="$(cat "$counter_file")"
count=$((count + 1))
printf '%s' "$count" > "$counter_file"
echo "Could not GET Maven dependency: Received status code 429 from server: Too Many Requests" >&2
exit 7
FAKE

chmod +x "$TMP"/gradlew-*
HELPER="$ROOT/scripts/build_android_with_retry.sh"

# Transient 429: retry twice, then succeed on the third attempt.
printf '0' > "$TMP/retry-count"
GRADLEW_BIN="$TMP/gradlew-retry" \
GRADLE_RETRY_TEST_COUNTER="$TMP/retry-count" \
GRADLE_RETRY_MAX_ATTEMPTS=4 \
GRADLE_RETRY_INITIAL_DELAY_SECONDS=0 \
GRADLE_RETRY_LOG_DIR="$TMP/retry-logs" \
  bash "$HELPER"
[[ "$(cat "$TMP/retry-count")" == "3" ]]

# A source/compilation failure is deterministic and must not be retried.
printf '0' > "$TMP/permanent-count"
set +e
GRADLEW_BIN="$TMP/gradlew-permanent" \
GRADLE_RETRY_TEST_COUNTER="$TMP/permanent-count" \
GRADLE_RETRY_MAX_ATTEMPTS=4 \
GRADLE_RETRY_INITIAL_DELAY_SECONDS=0 \
GRADLE_RETRY_LOG_DIR="$TMP/permanent-logs" \
  bash "$HELPER"
status=$?
set -e
[[ "$status" -eq 23 ]]
[[ "$(cat "$TMP/permanent-count")" == "1" ]]

# A persistent 429 is bounded by the configured attempt limit.
printf '0' > "$TMP/exhaust-count"
set +e
GRADLEW_BIN="$TMP/gradlew-exhaust" \
GRADLE_RETRY_TEST_COUNTER="$TMP/exhaust-count" \
GRADLE_RETRY_MAX_ATTEMPTS=2 \
GRADLE_RETRY_INITIAL_DELAY_SECONDS=0 \
GRADLE_RETRY_LOG_DIR="$TMP/exhaust-logs" \
  bash "$HELPER"
status=$?
set -e
[[ "$status" -eq 7 ]]
[[ "$(cat "$TMP/exhaust-count")" == "2" ]]

echo "Android Gradle retry tests passed."
