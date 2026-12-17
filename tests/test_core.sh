#!/usr/bin/env bash
# tests/test_core.sh - Automated tests for the compiled ./primecore binary
# Uses LF line endings so it runs cleanly in Linux, WSL2, and Docker.

set -u

BIN="${1:-./primecore}"
PASS=0
FAIL=0

if [ ! -x "$BIN" ]; then
  echo "FAIL: binary '$BIN' not found or not executable. Run 'make' first."
  exit 1
fi

assert_check() {
  local input="$1"
  local expected="$2"
  local actual
  actual=$("$BIN" check "$input" 2>&1)
  local status=$?

  if [ "$status" -eq 0 ] && [ "$actual" = "$expected" ]; then
    echo "PASS: check $input -> $actual"
    PASS=$((PASS + 1))
  else
    echo "FAIL: check $input -> expected '$expected' (exit 0), got '$actual' (exit $status)"
    FAIL=$((FAIL + 1))
  fi
}

assert_generate() {
  local limit="$1"
  local expected="$2"
  local actual
  actual=$("$BIN" generate "$limit" 2>&1)
  local status=$?

  if [ "$status" -eq 0 ] && [ "$actual" = "$expected" ]; then
    echo "PASS: generate $limit -> '$actual'"
    PASS=$((PASS + 1))
  else
    echo "FAIL: generate $limit -> expected '$expected' (exit 0), got '$actual' (exit $status)"
    FAIL=$((FAIL + 1))
  fi
}

assert_invalid() {
  local cmd="$1"
  local input="$2"
  local label="$3"
  local output
  output=$("$BIN" "$cmd" "$input" 2>&1)
  local status=$?

  if [ "$status" -ne 0 ] && [ -n "$output" ]; then
    echo "PASS: rejected invalid input ($label) with exit $status"
    PASS=$((PASS + 1))
  else
    echo "FAIL: expected non-zero exit + error message for ($label), got exit $status output '$output'"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Running primecore CLI tests ==="

# Required primality test cases
assert_check "0" "NOT_PRIME"
assert_check "1" "NOT_PRIME"
assert_check "2" "PRIME"
assert_check "3" "PRIME"
assert_check "4" "NOT_PRIME"
assert_check "9" "NOT_PRIME"
assert_check "97" "PRIME"
assert_check "7919" "PRIME"
assert_check "4294967291" "PRIME"
assert_check "4294967295" "NOT_PRIME"

# Generator test cases
assert_generate "0" ""
assert_generate "1" ""
assert_generate "2" "2"
assert_generate "10" "2 3 5 7"
assert_generate "30" "2 3 5 7 11 13 17 19 23 29"

# Required invalid inputs (must fail with non-zero exit code and error message)
assert_invalid "check" "1.2" "decimal 1.2"
assert_invalid "check" "-5" "negative -5"
assert_invalid "check" "abc" "letters abc"
assert_invalid "check" "" "empty string"
assert_invalid "check" "4294967296" "uint32 overflow"
assert_invalid "check" " 7" "leading space"
assert_invalid "check" "7 " "trailing space"
assert_invalid "generate" "-10" "negative limit"
assert_invalid "unknown" "7" "unknown command"

echo "=== Results: $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ]
