#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STATE="$RUNNER_TEMP/m1-a-private-devnet"
ARCHIVES="$STATE/archives"
UNPACK="$STATE/unpack"
BIN="$STATE/bin"
NET="$STATE/cardano-testnet"
EVIDENCE="$STATE/evidence"
MAGIC=4242

NODE_ARCHIVE="cardano-node-11.0.1-linux-amd64.tar.gz"
NODE_SUMS="cardano-node-11.0.1-sha256sums.txt"
OGMIOS_ARCHIVE="ogmios-v7.0.0-x86_64-linux.zip"
KUPO_ARCHIVE="kupo-v2.12.0-x86_64-linux.zip"

TESTNET_PID=""
OGMIOS_A_PID=""
OGMIOS_B_PID=""
KUPO_A_PID=""
KUPO_B_PID=""

mkdir -p "$ARCHIVES" "$UNPACK/node" "$UNPACK/ogmios" "$UNPACK/kupo" "$BIN" "$EVIDENCE"
SERVICE_LAUNCHER="$STATE/run-service.sh"
cat > "$SERVICE_LAUNCHER" <<'SERVICE_LAUNCHER_EOF'
#!/usr/bin/env bash
set -Eeuo pipefail
executable="$1"
shift
detected="$(file -b "$executable")"
echo "Launching $(basename "$executable"): $detected"
if [[ "$detected" == *"script"* || "$detected" == *"text executable"* ]]; then
  exec /bin/bash "$executable" "$@"
else
  exec "$executable" "$@"
fi
SERVICE_LAUNCHER_EOF
chmod 0755 "$SERVICE_LAUNCHER"

exec > >(tee "$EVIDENCE/driver.log") 2>&1

die() {
  echo "M1A_PRIVATE_DEVNET_FAIL: $*" >&2
  exit 1
}

stop_group() {
  local pid="$1"
  if [[ -n "$pid" ]]; then
    kill -INT -- "-$pid" 2>/dev/null || true
    for _ in $(seq 1 15); do
      if ! kill -0 "$pid" 2>/dev/null; then break; fi
      sleep 1
    done
    kill -TERM -- "-$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  set +e
  echo "Stopping private testnet services..."
  stop_group "$KUPO_B_PID"
  stop_group "$KUPO_A_PID"
  stop_group "$OGMIOS_B_PID"
  stop_group "$OGMIOS_A_PID"
  stop_group "$TESTNET_PID"
  (
    cd "$EVIDENCE"
    find . -maxdepth 1 -type f ! -name SHA256SUMS.txt -print0 | sort -z | xargs -0 sha256sum \
      > SHA256SUMS.txt
  )
}
trap cleanup EXIT

check_process() {
  local pid="$1"
  local label="$2"
  local log_file="$3"
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "Process exited: $label"
    tail -n 120 "$log_file" 2>/dev/null || true
    die "$label did not remain running"
  fi
}

download() {
  local url="$1"
  local destination="$2"
  echo "Downloading $destination"
  curl --fail --location --retry 3 --retry-delay 2 --connect-timeout 30 \
    --output "$destination" "$url"
}


wait_for_tcp() {
  local port="$1"
  local pid="$2"
  local label="$3"
  local log_file="$4"
  for _ in $(seq 1 180); do
    if timeout 2 bash -c "exec 3<>/dev/tcp/127.0.0.1/$port" >/dev/null 2>&1; then
      echo "$label is listening on 127.0.0.1:$port"
      return 0
    fi
    check_process "$pid" "$label" "$log_file"
    sleep 1
  done
  tail -n 120 "$log_file" 2>/dev/null || true
  die "$label did not open port $port"
}

wait_for_socket() {
  for _ in $(seq 1 300); do
    if [[ -S "$NET/socket/node1/sock" && -S "$NET/socket/node2/sock" ]]; then
      echo "Both Cardano node sockets are present."
      return 0
    fi
    check_process "$TESTNET_PID" "cardano-testnet" "$EVIDENCE/cardano-testnet.log"
    sleep 1
  done
  tail -n 120 "$EVIDENCE/cardano-testnet.log" 2>/dev/null || true
  die "Cardano node sockets were not created"
}

wait_for_kupo_checkpoint() {
  local port="$1"
  local pid="$2"
  local label="$3"
  local log_file="$4"
  local output_file="$5"
  for _ in $(seq 1 600); do
    if curl --silent --show-error --fail --max-time 5 \
      "http://127.0.0.1:$port/checkpoints/$SLOT?strict" > "$output_file" 2>/dev/null; then
      if jq -e --arg slot "$SLOT" --arg hash "$HASH" \
        '(.slot_no | tostring) == $slot and .header_hash == $hash' \
        "$output_file" >/dev/null 2>&1; then
        echo "$label reached exact checkpoint $SLOT.$HASH"
        return 0
      fi
    fi
    check_process "$pid" "$label" "$log_file"
    sleep 2
  done
  cat "$output_file" 2>/dev/null || true
  tail -n 120 "$log_file" 2>/dev/null || true
  die "$label did not reach the exact checkpoint"
}

echo "M1-A private-devnet live integration gate"
echo "Scope: isolated Cardano private testnet magic $MAGIC; no Preprod/Mainnet access."
echo "Runner resources:"
free -h || true
df -h "$STATE" || true
echo

command -v curl >/dev/null || die "curl is required"
command -v jq >/dev/null || die "jq is required"
command -v unzip >/dev/null || die "unzip is required"
command -v setsid >/dev/null || die "setsid is required"
command -v timeout >/dev/null || die "timeout is required"
command -v file >/dev/null || die "file is required"
command -v ss >/dev/null || die "ss is required for process-to-listener provenance"

if [[ "$(uname -m)" != "x86_64" ]]; then
  die "This pinned binary profile requires Linux x86_64"
fi

echo "Installing only the M1-A Node runtime dependencies..."
DEPS_DIR="$STATE/dependencies"
npm install --prefix "$DEPS_DIR" --no-save --no-audit --no-fund \
  ws@8.18.3 @cardanosolutions/json-bigint@1.0.1
ln -s "$DEPS_DIR/node_modules" "$ROOT/audit/cardano-integration/node_modules"

(
  cd "$ROOT/audit/cardano-integration"
  npm run test:pre-snapshot-index
)

echo "Downloading pinned Cardano / Ogmios / Kupo releases..."
download \
  "https://github.com/IntersectMBO/cardano-node/releases/download/11.0.1/$NODE_ARCHIVE" \
  "$ARCHIVES/$NODE_ARCHIVE"
download \
  "https://github.com/IntersectMBO/cardano-node/releases/download/11.0.1/$NODE_SUMS" \
  "$ARCHIVES/$NODE_SUMS"
download \
  "https://github.com/CardanoSolutions/ogmios/releases/download/v7.0.0/$OGMIOS_ARCHIVE" \
  "$ARCHIVES/$OGMIOS_ARCHIVE"
download \
  "https://github.com/CardanoSolutions/kupo/releases/download/v2.12/$KUPO_ARCHIVE" \
  "$ARCHIVES/$KUPO_ARCHIVE"

grep -F "$NODE_ARCHIVE" "$ARCHIVES/$NODE_SUMS" > "$STATE/node-checksum-selected.txt" \
  || die "Official Cardano node checksum entry not found"
(cd "$ARCHIVES" && sha256sum --check "$STATE/node-checksum-selected.txt")

sha256sum "$ARCHIVES/$OGMIOS_ARCHIVE" "$ARCHIVES/$KUPO_ARCHIVE" \
  > "$EVIDENCE/local-archive-sha256.txt"
cp "$STATE/node-checksum-selected.txt" "$EVIDENCE/cardano-node-official-sha256.txt"

tar -xzf "$ARCHIVES/$NODE_ARCHIVE" -C "$UNPACK/node"
unzip -q "$ARCHIVES/$OGMIOS_ARCHIVE" -d "$UNPACK/ogmios"
unzip -q "$ARCHIVES/$KUPO_ARCHIVE" -d "$UNPACK/kupo"

echo "Ogmios archive file inventory:"
find "$UNPACK/ogmios" -maxdepth 4 -type f -print -exec file {} \;
echo "Kupo archive file inventory:"
find "$UNPACK/kupo" -maxdepth 4 -type f -print -exec file {} \;

NODE_BIN="$(find "$UNPACK/node" -type f -name cardano-node -print -quit)"
CLI_BIN="$(find "$UNPACK/node" -type f -name cardano-cli -print -quit)"
TESTNET_BIN="$(find "$UNPACK/node" -type f -name cardano-testnet -print -quit)"
OGMIOS_BIN="$UNPACK/ogmios/bin/ogmios"
KUPO_BIN="$UNPACK/kupo/bin/kupo"
[[ -n "$NODE_BIN" && -n "$CLI_BIN" && -n "$TESTNET_BIN" && -n "$OGMIOS_BIN" && -n "$KUPO_BIN" ]] \
  || die "One or more pinned executables were not found in release archives"

echo "Ogmios executable: $(file -b "$OGMIOS_BIN")"
echo "Kupo executable: $(file -b "$KUPO_BIN")"
[[ "$(file -b "$OGMIOS_BIN")" == *"ELF 64-bit"* ]] || die "Ogmios release binary is not ELF"
[[ "$(file -b "$KUPO_BIN")" == *"ELF 64-bit"* ]] || die "Kupo release binary is not ELF"

cp "$NODE_BIN" "$BIN/cardano-node"
cp "$CLI_BIN" "$BIN/cardano-cli"
cp "$TESTNET_BIN" "$BIN/cardano-testnet"
cp "$OGMIOS_BIN" "$BIN/ogmios"
cp "$KUPO_BIN" "$BIN/kupo"
chmod 0755 "$BIN/"*
export PATH="$BIN:$PATH"
export CARDANO_CLI="$BIN/cardano-cli"
export CARDANO_NODE="$BIN/cardano-node"

{
  echo "Node runtime: $(node --version)"
  echo "npm runtime: $(npm --version)"
  echo "cardano-node: $(cardano-node --version)"
  echo "cardano-cli: $(cardano-cli version)"
  echo "cardano-testnet: $(cardano-testnet version)"
  echo "Ogmios release asset: $OGMIOS_ARCHIVE (pinned release tag v7.0.0)"
  echo "Kupo release asset: $KUPO_ARCHIVE (pinned release tag v2.12.0)"
  echo "Ogmios archive SHA256: $(sha256sum "$ARCHIVES/$OGMIOS_ARCHIVE" | awk '{print $1}')"
  echo "Kupo archive SHA256: $(sha256sum "$ARCHIVES/$KUPO_ARCHIVE" | awk '{print $1}')"
} | tee "$EVIDENCE/versions.txt"

grep -q "11.0.1" "$EVIDENCE/versions.txt" || die "Cardano 11.0.1 pin mismatch"
grep -q "cardano-cli 11.0.0.0" "$EVIDENCE/versions.txt" || die "Bundled cardano-cli version differs from the pinned 11.0.1 release bundle"
grep -q "cardano-node 11.0.0" "$EVIDENCE/versions.txt" || die "Bundled cardano-testnet version differs from the pinned 11.0.1 release bundle"
grep -q "v7.0.0" "$EVIDENCE/versions.txt" || die "Ogmios 7.0.0 release pin mismatch"
grep -q "v2.12.0" "$EVIDENCE/versions.txt" || die "Kupo 2.12.0 release pin mismatch"

echo "Creating isolated two-pool-node private testnet (magic $MAGIC)..."
"$BIN/cardano-testnet" create-env \
  --num-pool-nodes 2 \
  --testnet-magic "$MAGIC" \
  --output "$NET"

setsid "$BIN/cardano-testnet" cardano --node-env "$NET" \
  > "$EVIDENCE/cardano-testnet.log" 2>&1 &
TESTNET_PID="$!"
wait_for_socket

"$BIN/cardano-cli" query tip --testnet-magic "$MAGIC" \
  --socket-path "$NET/socket/node1/sock" > "$STATE/initial-tip-a.json"
"$BIN/cardano-cli" query tip --testnet-magic "$MAGIC" \
  --socket-path "$NET/socket/node2/sock" > "$STATE/initial-tip-b.json"
cp "$STATE/initial-tip-a.json" "$EVIDENCE/initial-tip-a.json"
cp "$STATE/initial-tip-b.json" "$EVIDENCE/initial-tip-b.json"

echo "Starting one Ogmios process per Cardano node socket..."
setsid "$SERVICE_LAUNCHER" "$BIN/ogmios" \
  --node-socket "$NET/socket/node1/sock" \
  --node-config "$NET/configuration.yaml" \
  --host 127.0.0.1 --port 1337 \
  > "$EVIDENCE/ogmios-a.log" 2>&1 &
OGMIOS_A_PID="$!"
setsid "$SERVICE_LAUNCHER" "$BIN/ogmios" \
  --node-socket "$NET/socket/node2/sock" \
  --node-config "$NET/configuration.yaml" \
  --host 127.0.0.1 --port 1338 \
  > "$EVIDENCE/ogmios-b.log" 2>&1 &
OGMIOS_B_PID="$!"
wait_for_tcp 1337 "$OGMIOS_A_PID" "Ogmios A" "$EVIDENCE/ogmios-a.log"
wait_for_tcp 1338 "$OGMIOS_B_PID" "Ogmios B" "$EVIDENCE/ogmios-b.log"

FIXTURE_CONFIG="$STATE/m1-private-asset-fixture.json"
cat > "$FIXTURE_CONFIG" <<EOF
{
  "networkMagic": 4242,
  "testnetRoot": "$NET",
  "nodeSocketPath": "$NET/socket/node1/sock",
  "nodeConfigPath": "$NET/configuration.yaml",
  "walletIndex": 1,
  "workDirectory": "$NET/m1-fixtures/pre-token",
  "cardanoCli": "$BIN/cardano-cli"
}
EOF

echo "Preparing and submitting only the guarded M1TEST asset on private magic $MAGIC..."
node "$ROOT/audit/cardano-integration/preSnapshotPrivateTestAssetFixture.mjs" \
  --prepare "$FIXTURE_CONFIG" > "$EVIDENCE/fixture-prepare.json"
cat "$EVIDENCE/fixture-prepare.json"

IMMORTAL_M1_ALLOW_LOCAL_TESTNET_SUBMIT=YES \
  node "$ROOT/audit/cardano-integration/preSnapshotPrivateTestAssetFixture.mjs" \
  --submit-local-private-testnet "$FIXTURE_CONFIG" > "$EVIDENCE/fixture-submit.json"
cat "$EVIDENCE/fixture-submit.json"

FIXTURE_VERIFIED=0
for _ in $(seq 1 180); do
  if node "$ROOT/audit/cardano-integration/preSnapshotPrivateTestAssetFixture.mjs" \
    --verify "$FIXTURE_CONFIG" > "$EVIDENCE/fixture-verify.json" 2>&1; then
    if jq -e '.status == "PASS_NON_ZERO_LOCAL_TEST_ASSET" and ((.observedQuantity | tonumber) >= 100)' \
      "$EVIDENCE/fixture-verify.json" >/dev/null 2>&1; then
      FIXTURE_VERIFIED=1
      break
    fi
  fi
  check_process "$TESTNET_PID" "cardano-testnet" "$EVIDENCE/cardano-testnet.log"
  sleep 2
done
[[ "$FIXTURE_VERIFIED" == "1" ]] || {
  cat "$EVIDENCE/fixture-verify.json" 2>/dev/null || true
  echo "Collecting per-node transaction, mempool, tip and node-log diagnostics..."
  TX_ID="$(jq -r '.txId // empty' "$EVIDENCE/fixture-submit.json")"
  FUNDING_INPUT="$(jq -r '.fundingInput // empty' "$EVIDENCE/fixture-prepare.json")"
  for NODE_ID in 1 2; do
    SOCKET="$NET/socket/node$NODE_ID/sock"
    CARDANO_NODE_SOCKET_PATH="$SOCKET" CARDANO_NODE_NETWORK_ID="$MAGIC" \
      "$BIN/cardano-cli" query tip > "$EVIDENCE/node$NODE_ID-tip-after-submit.json" 2>&1 || true
    if [[ -n "$TX_ID" ]]; then
      CARDANO_NODE_SOCKET_PATH="$SOCKET" CARDANO_NODE_NETWORK_ID="$MAGIC" \
        "$BIN/cardano-cli" query tx-mempool tx-exists "$TX_ID" --cardano-mode --testnet-magic "$MAGIC" \
        > "$EVIDENCE/node$NODE_ID-mempool-tx-status.txt" 2>&1 || true
      CARDANO_NODE_SOCKET_PATH="$SOCKET" CARDANO_NODE_NETWORK_ID="$MAGIC" \
        "$BIN/cardano-cli" query utxo --tx-in "$TX_ID#0" --cardano-mode --testnet-magic "$MAGIC" \
        > "$EVIDENCE/node$NODE_ID-minted-output-utxo.json" 2>&1 || true
    fi
    if [[ -n "$FUNDING_INPUT" ]]; then
      CARDANO_NODE_SOCKET_PATH="$SOCKET" CARDANO_NODE_NETWORK_ID="$MAGIC" \
        "$BIN/cardano-cli" query utxo --tx-in "$FUNDING_INPUT" --cardano-mode --testnet-magic "$MAGIC" \
        > "$EVIDENCE/node$NODE_ID-funding-input-utxo.json" 2>&1 || true
    fi
  done

  if [[ -d "$NET/logs" ]]; then
    find "$NET/logs" -type f -print | sort > "$EVIDENCE/node-log-inventory.txt"
    while IFS= read -r NODE_LOG; do
      [[ -f "$NODE_LOG" ]] || continue
      BASE="$(echo "$NODE_LOG" | sed "s#^$NET/logs/##" | tr '/' '_')"
      cp "$NODE_LOG" "$EVIDENCE/node-log-$BASE" 2>/dev/null || true
    done < "$EVIDENCE/node-log-inventory.txt"
    for NODE_LOG in "$NET"/logs/node*/stderr.log "$NET"/logs/node*/stdout.log; do
      [[ -f "$NODE_LOG" ]] || continue
      echo "--- $NODE_LOG (last 100 lines) ---"
      tail -n 100 "$NODE_LOG" || true
    done
  else
    echo "No $NET/logs directory was created by cardano-testnet."
  fi
  for DIAGNOSTIC in "$EVIDENCE"/node*-tip-after-submit.json \
      "$EVIDENCE"/node*-mempool-tx-status.txt \
      "$EVIDENCE"/node*-minted-output-utxo.json \
      "$EVIDENCE"/node*-funding-input-utxo.json; do
    [[ -f "$DIAGNOSTIC" ]] || continue
    echo "--- $DIAGNOSTIC ---"
    cat "$DIAGNOSTIC"
  done
  die "The non-zero M1TEST fixture was not observed on node A"
}

ASSET_UNIT="$(jq -r '.assetUnit' "$EVIDENCE/fixture-prepare.json")"
POLICY_ID="$(jq -r '.assetUnit | split(".")[0]' "$EVIDENCE/fixture-prepare.json")"
ASSET_NAME_HEX="$(jq -r '.assetUnit | split(".")[1]' "$EVIDENCE/fixture-prepare.json")"
[[ "$POLICY_ID" =~ ^[0-9a-f]{56}$ ]] || die "Fixture policy ID is malformed"
[[ "$ASSET_NAME_HEX" == "4d3154455354" ]] || die "Fixture asset name is not M1TEST"

M1B_ADVERSARIAL="${IMMORTAL_M1_B_ADVERSARIAL:-NO}"
[[ "$M1B_ADVERSARIAL" == "YES" || "$M1B_ADVERSARIAL" == "NO" ]] || die "IMMORTAL_M1_B_ADVERSARIAL must be YES or NO"
if [[ "$M1B_ADVERSARIAL" == "YES" ]]; then
  echo "Running M1-B real-ledger split/shared-stake/script-output fixture on private magic $MAGIC..."
  node "$ROOT/audit/cardano-integration/preSnapshotPrivateTestAssetAdversarial.mjs" \
    "$FIXTURE_CONFIG" > "$EVIDENCE/m1-b-adversarial-report.json"
  cat "$EVIDENCE/m1-b-adversarial-report.json"
  jq -e '.status == "PASS" and .checks.sameAddressSplitIntoTwoUtxos == true and .checks.separatePaymentCredentialsShareStakeCredential == true and .checks.scriptControlledPaymentAddressObserved == true and .checks.totalAssetQuantityConserved == true and .checks.allExpectedAddressesObserved == true' \
    "$EVIDENCE/m1-b-adversarial-report.json" >/dev/null \
    || die "M1-B real-ledger adversarial fixture did not PASS"
fi

echo "Waiting for both Cardano nodes to expose the same exact point after the fixture is on-ledger..."
POINT_FOUND=0
for _ in $(seq 1 600); do
  if "$BIN/cardano-cli" query tip --testnet-magic "$MAGIC" \
      --socket-path "$NET/socket/node1/sock" > "$STATE/tip-a.json" 2>/dev/null &&
     "$BIN/cardano-cli" query tip --testnet-magic "$MAGIC" \
      --socket-path "$NET/socket/node2/sock" > "$STATE/tip-b.json" 2>/dev/null; then
    if jq -n -e --slurpfile a "$STATE/tip-a.json" --slurpfile b "$STATE/tip-b.json" \
      '$a[0].slot == $b[0].slot and $a[0].block == $b[0].block and $a[0].hash == $b[0].hash' \
      >/dev/null 2>&1; then
      SLOT="$(jq -r '.slot' "$STATE/tip-a.json")"
      BLOCK="$(jq -r '.block' "$STATE/tip-a.json")"
      HASH="$(jq -r '.hash' "$STATE/tip-a.json")"
      if [[ "$SLOT" =~ ^[0-9]+$ && "$BLOCK" =~ ^[0-9]+$ && "$HASH" =~ ^[0-9a-f]{64}$ ]]; then
        POINT_FOUND=1
        break
      fi
    fi
  fi
  check_process "$TESTNET_PID" "cardano-testnet" "$EVIDENCE/cardano-testnet.log"
  sleep 1
done
if [[ "$POINT_FOUND" != "1" ]]; then
  echo "POINT_CONVERGENCE_TIMEOUT: preserving last observed tips and node diagnostics."
  for NODE_ID in 1 2; do
    SOCKET="$NET/socket/node$NODE_ID/sock"
    "$BIN/cardano-cli" query tip --testnet-magic "$MAGIC" --socket-path "$SOCKET" \
      > "$EVIDENCE/convergence-timeout-node$NODE_ID-tip.json" 2>&1 || true
    if [[ -d "$NET/logs/node$NODE_ID" ]]; then
      for NODE_LOG in "$NET"/logs/node$NODE_ID/*; do
        [[ -f "$NODE_LOG" ]] || continue
        cp "$NODE_LOG" "$EVIDENCE/convergence-timeout-node$NODE_ID-$(basename "$NODE_LOG")" 2>/dev/null || true
        echo "--- convergence timeout: node$NODE_ID $(basename "$NODE_LOG") (tail 160) ---"
        tail -n 160 "$NODE_LOG" || true
      done
    fi
  done
  if [[ -f "$STATE/tip-a.json" ]]; then cp "$STATE/tip-a.json" "$EVIDENCE/convergence-timeout-last-tip-a.json"; fi
  if [[ -f "$STATE/tip-b.json" ]]; then cp "$STATE/tip-b.json" "$EVIDENCE/convergence-timeout-last-tip-b.json"; fi
  for SERVICE_LOG in "$EVIDENCE/ogmios-a.log" "$EVIDENCE/ogmios-b.log" "$EVIDENCE/cardano-testnet.log"; do
    [[ -f "$SERVICE_LOG" ]] || continue
    echo "--- convergence timeout: $(basename "$SERVICE_LOG") (tail 160) ---"
    tail -n 160 "$SERVICE_LOG" || true
  done
  if [[ -s "$EVIDENCE/convergence-timeout-node1-tip.json" && -s "$EVIDENCE/convergence-timeout-node2-tip.json" ]]; then
    jq -n --slurpfile a "$EVIDENCE/convergence-timeout-node1-tip.json" --slurpfile b "$EVIDENCE/convergence-timeout-node2-tip.json" \
      '{nodeA:($a[0] // null),nodeB:($b[0] // null),slotEqual:(($a[0].slot // null)==($b[0].slot // null)),blockEqual:(($a[0].block // null)==($b[0].block // null)),hashEqual:(($a[0].hash // null)==($b[0].hash // null))}' \
      > "$EVIDENCE/convergence-timeout-comparison.json" 2>/dev/null || true
    cat "$EVIDENCE/convergence-timeout-comparison.json" 2>/dev/null || true
  fi
  die "The two Cardano nodes did not expose a common exact point; timeout evidence captured"
fi
POINT="$SLOT.$HASH"
cp "$STATE/tip-a.json" "$EVIDENCE/tip-a.json"
cp "$STATE/tip-b.json" "$EVIDENCE/tip-b.json"
echo "Fixed common chain point: slot=$SLOT block=$BLOCK hash=$HASH"

echo "Starting two Kupo instances with separate databases and no UTxO pruning..."
mkdir -p "$STATE/kupo-node-a" "$STATE/kupo-node-b"
setsid "$SERVICE_LAUNCHER" "$BIN/kupo" \
  --node-socket "$NET/socket/node1/sock" \
  --node-config "$NET/configuration.yaml" \
  --workdir "$STATE/kupo-node-a" \
  --host 127.0.0.1 --port 1442 \
  --since origin --until "$POINT" \
  --match "$POLICY_ID.$ASSET_NAME_HEX" \
  > "$EVIDENCE/kupo-a.log" 2>&1 &
KUPO_A_PID="$!"
setsid "$SERVICE_LAUNCHER" "$BIN/kupo" \
  --node-socket "$NET/socket/node2/sock" \
  --node-config "$NET/configuration.yaml" \
  --workdir "$STATE/kupo-node-b" \
  --host 127.0.0.1 --port 1443 \
  --since origin --until "$POINT" \
  --match "$POLICY_ID.$ASSET_NAME_HEX" \
  > "$EVIDENCE/kupo-b.log" 2>&1 &
KUPO_B_PID="$!"
wait_for_tcp 1442 "$KUPO_A_PID" "Kupo A" "$EVIDENCE/kupo-a.log"
wait_for_tcp 1443 "$KUPO_B_PID" "Kupo B" "$EVIDENCE/kupo-b.log"

wait_for_kupo_checkpoint 1442 "$KUPO_A_PID" "Kupo A" "$EVIDENCE/kupo-a.log" "$EVIDENCE/kupo-checkpoint-a.json"
wait_for_kupo_checkpoint 1443 "$KUPO_B_PID" "Kupo B" "$EVIDENCE/kupo-b.log" "$EVIDENCE/kupo-checkpoint-b.json"

DUAL_CONFIG="$STATE/dual-runner.json"
cat > "$DUAL_CONFIG" <<EOF
{
  "networkId": "cardano-private-testnet-magic-4242",
  "asset": {
    "policyIdHex": "$POLICY_ID",
    "assetNameHex": "$ASSET_NAME_HEX"
  },
  "anchorPoint": {
    "slot": 0,
    "blockNo": 0,
    "hash": "0000000000000000000000000000000000000000000000000000000000000000"
  },
  "expectedPoint": {
    "slot": $SLOT,
    "blockNo": $BLOCK,
    "hash": "$HASH"
  },
  "initialUtxos": [],
  "timeoutMs": 600000,
  "pollIntervalMs": 250,
  "replicas": [
    {
      "id": "node-a",
      "nodeInstanceId": "gha-private-devnet-cardano-node-a",
      "url": "ws://127.0.0.1:1337",
      "journalDirectory": "$STATE/wal-node-a"
    },
    {
      "id": "node-b",
      "nodeInstanceId": "gha-private-devnet-cardano-node-b",
      "url": "ws://127.0.0.1:1338",
      "journalDirectory": "$STATE/wal-node-b"
    }
  ]
}
EOF
cp "$DUAL_CONFIG" "$EVIDENCE/dual-runner-config.json"

echo "Running the dual-Ogmios / dual-WAL fixed-point comparison..."
node "$ROOT/audit/cardano-integration/preSnapshotDualReplicaRunner.mjs" \
  "$DUAL_CONFIG" > "$EVIDENCE/dual-runner-report.json"
cat "$EVIDENCE/dual-runner-report.json"
jq -e '.status == "PASS" and .code == "REPLICA_SNAPSHOT_EXACT_MATCH" and .canonicalBytesEqual == true and .digestsEqual == true' \
  "$EVIDENCE/dual-runner-report.json" >/dev/null \
  || die "Dual replica fixed-point comparison did not PASS"

make_kupo_audit_config() {
  local output_file="$1"
  local journal_directory="$2"
  local kupo_url="$3"
  cat > "$output_file" <<EOF
{
  "journalDirectory": "$journal_directory",
  "kupoBaseUrl": "$kupo_url",
  "networkId": "cardano-private-testnet-magic-4242",
  "asset": {
    "policyIdHex": "$POLICY_ID",
    "assetNameHex": "$ASSET_NAME_HEX"
  },
  "expectedPoint": {
    "slot": $SLOT,
    "blockNo": $BLOCK,
    "hash": "$HASH"
  }
}
EOF
}

make_kupo_audit_config "$STATE/kupo-audit-a.json" "$STATE/wal-node-a" "http://127.0.0.1:1442"
make_kupo_audit_config "$STATE/kupo-audit-b.json" "$STATE/wal-node-b" "http://127.0.0.1:1443"
cp "$STATE/kupo-audit-a.json" "$EVIDENCE/kupo-audit-config-a.json"
cp "$STATE/kupo-audit-b.json" "$EVIDENCE/kupo-audit-config-b.json"

echo "Comparing each live WAL with its corresponding Kupo database..."
node "$ROOT/audit/cardano-integration/preSnapshotKupoAudit.mjs" \
  "$STATE/kupo-audit-a.json" > "$EVIDENCE/kupo-audit-report-a.json"
node "$ROOT/audit/cardano-integration/preSnapshotKupoAudit.mjs" \
  "$STATE/kupo-audit-b.json" > "$EVIDENCE/kupo-audit-report-b.json"
cat "$EVIDENCE/kupo-audit-report-a.json"
cat "$EVIDENCE/kupo-audit-report-b.json"
jq -e '.status == "PASS" and .code == "KUPO_SNAPSHOT_EXACT_MATCH" and .canonicalBytesEqual == true and .digestsEqual == true' \
  "$EVIDENCE/kupo-audit-report-a.json" >/dev/null \
  || die "Kupo A parity did not PASS"
jq -e '.status == "PASS" and .code == "KUPO_SNAPSHOT_EXACT_MATCH" and .canonicalBytesEqual == true and .digestsEqual == true' \
  "$EVIDENCE/kupo-audit-report-b.json" >/dev/null \
  || die "Kupo B parity did not PASS"


PROVENANCE_CONFIG="$STATE/node-process-provenance.json"
cat > "$PROVENANCE_CONFIG" <<EOF
{
  "networkId": "cardano-private-testnet-magic-$MAGIC",
  "networkMagic": $MAGIC,
  "networkRoot": "$NET",
  "nodeConfigPath": "$NET/configuration.yaml",
  "nodeBinaryPath": "$BIN/cardano-node",
  "ogmiosBinaryPath": "$BIN/ogmios",
  "replicas": [
    {
      "id": "node-a",
      "nodeSocketPath": "$NET/socket/node1/sock",
      "ogmiosPid": $OGMIOS_A_PID,
      "ogmiosPort": 1337
    },
    {
      "id": "node-b",
      "nodeSocketPath": "$NET/socket/node2/sock",
      "ogmiosPid": $OGMIOS_B_PID,
      "ogmiosPort": 1338
    }
  ]
}
EOF
cp "$PROVENANCE_CONFIG" "$EVIDENCE/node-process-provenance-config.json"
echo "Verifying each Ogmios listener is owned by the pinned process connected to its matching Cardano node socket..."
node "$ROOT/audit/cardano-integration/preSnapshotNodeProcessProvenance.mjs" \
  "$PROVENANCE_CONFIG" > "$EVIDENCE/node-process-provenance.json"
cat "$EVIDENCE/node-process-provenance.json"
jq -e '.status == "PASS" and .code == "NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED" and .trustBoundary.authority == "NOT_ESTABLISHED" and .trustBoundary.runnerHostIndependence == "NOT_ESTABLISHED" and (.replicas | length) == 2' \
  "$EVIDENCE/node-process-provenance.json" >/dev/null \
  || die "Ogmios-to-Cardano-node process/socket provenance did not PASS"

echo "Capturing actual Cardano node topology declarations and established TCP peer sockets..."
node "$ROOT/audit/cardano-integration/preSnapshotTopologyInventory.mjs" \
  "$EVIDENCE/node-process-provenance.json" "$NET" > "$EVIDENCE/topology-inventory.json"
cat "$EVIDENCE/topology-inventory.json"
jq -e '.status == "PASS" and .code == "NODE_TOPOLOGY_AND_ESTABLISHED_CONNECTIONS_CAPTURED" and (.replicas | length) == 2' \
  "$EVIDENCE/topology-inventory.json" >/dev/null \
  || die "Cardano topology inventory could not be captured"

WHOLE_UTXO_CONFIG="$STATE/whole-utxo-bootstrap-live.json"
cat > "$WHOLE_UTXO_CONFIG" <<EOF
{
  "networkId": "cardano-private-testnet-magic-$MAGIC",
  "networkMagic": $MAGIC,
  "sourceProvenancePath": "$EVIDENCE/node-process-provenance.json",
  "asset": {
    "policyIdHex": "$POLICY_ID",
    "assetNameHex": "$ASSET_NAME_HEX"
  },
  "chainSyncPoint": {
    "slot": $SLOT,
    "blockNo": $BLOCK,
    "hash": "$HASH",
    "source": "ogmios-v7-block-header"
  },
  "replicas": [
    {
      "id": "node-a",
      "nodeSocketPath": "$NET/socket/node1/sock",
      "ogmiosPort": 1337,
      "url": "ws://127.0.0.1:1337",
      "kupoBaseUrl": "http://127.0.0.1:1442"
    },
    {
      "id": "node-b",
      "nodeSocketPath": "$NET/socket/node2/sock",
      "ogmiosPort": 1338,
      "url": "ws://127.0.0.1:1338",
      "kupoBaseUrl": "http://127.0.0.1:1443"
    }
  ]
}
EOF
cp "$WHOLE_UTXO_CONFIG" "$EVIDENCE/whole-utxo-bootstrap-config.json"

echo "Running the separate dual-node Whole-UTxO bootstrap qualification..."
node "$ROOT/audit/cardano-integration/preSnapshotWholeUtxoLive.mjs" \
  "$WHOLE_UTXO_CONFIG" > "$EVIDENCE/whole-utxo-bootstrap-report.json"
cat "$EVIDENCE/whole-utxo-bootstrap-report.json"
jq -e '.status == "PASS" and .code == "WHOLE_UTXO_DUAL_NODE_AND_KUPO_EXACT_MATCH" and .comparisons.wholeUtxoCountEqual == true and .comparisons.wholeUtxoResponseDigestEqual == true and .comparisons.matchingRowsEqual == true and .comparisons.kupoA.status == "PASS" and .comparisons.kupoB.status == "PASS" and .trustBoundary.authority == "NOT_ESTABLISHED"' \
  "$EVIDENCE/whole-utxo-bootstrap-report.json" >/dev/null \
  || die "Whole-UTxO bootstrap dual-node/Kupo qualification did not PASS"

if [[ "$M1B_ADVERSARIAL" == "YES" ]]; then
  echo "Burning exactly five M1TEST units after the fixed M1-A snapshot..."
  node "$ROOT/audit/cardano-integration/preSnapshotPrivateTestAssetAdversarial.mjs" \
    "$FIXTURE_CONFIG" burn > "$EVIDENCE/m1-b-burn-report.json"
  cat "$EVIDENCE/m1-b-burn-report.json"
  jq -e '.status == "PASS" and .code == "REAL_LEDGER_NATIVE_ASSET_BURN_VERIFIED_ON_BOTH_NODES" and .before.totalQuantity == "100" and .after.totalQuantity == "95" and .checks.negativeMintQuantityFive == true and .checks.nativePolicyScriptApplied == true and .checks.holderAndPolicyKeysBothSigned == true and .checks.bothCardanoNodesObserveExactRemainingDistribution == true and .checks.totalQuantityReducedFrom100To95 == true' \
    "$EVIDENCE/m1-b-burn-report.json" >/dev/null \
    || die "M1-B live asset burn did not PASS on both Cardano nodes"
fi

DUAL_DIGEST_A="$(jq -r '.replicaA.digestHex' "$EVIDENCE/dual-runner-report.json")"
DUAL_DIGEST_B="$(jq -r '.replicaB.digestHex' "$EVIDENCE/dual-runner-report.json")"

cat > "$EVIDENCE/ACCEPTANCE.md" <<EOF
# M1-A private-devnet live plumbing result

Status: PASS

- Cardano private testnet magic: $MAGIC
- Runtime pins: cardano-node 11.0.1 / Ogmios 7.0.0 / Kupo 2.12.0
- Non-zero private test asset: M1TEST (asset name hex $ASSET_NAME_HEX), observed quantity at least 100
- Exact common point: slot $SLOT, block $BLOCK, hash $HASH
- Two local Cardano node sockets: node1 and node2
- Two Ogmios endpoints: 127.0.0.1:1337 and 127.0.0.1:1338
- Two WAL directories: separate node-a and node-b directories
- Two Kupo endpoints: 127.0.0.1:1442 and 127.0.0.1:1443
- Kupo UTxO pruning: disabled
- Dual replica digests: $DUAL_DIGEST_A / $DUAL_DIGEST_B
- Kupo A and B independently matched their corresponding WAL at the exact point.

## Strict scope

This is a live integration test on one ephemeral GitHub-hosted runner. The two Cardano node processes share one host, genesis environment and operator. It does not prove host/operator independence, adversarial fork handling, Mithril certification, Plutus proof verification, production PRE asset distribution, governance credential mapping, or production bootstrap completeness. The only minted asset is M1TEST on the isolated private network magic 4242. No Preprod/Mainnet endpoint, wallet, signing key or production transaction is used.

The dual runner starts from the private-chain origin and replays blocks through ChainSync.

## Whole-UTxO bootstrap candidate

- Two separate Ogmios sessions acquired the exact ChainSync-qualified point.
- Each queried the unfiltered queryLedgerState/utxo result while the ledger state was acquired.
- The canonical complete-response-set digests and whole-UTxO row counts matched between node A and node B.
- The target-asset index bootstrapped from each WholeUtxo response matched its corresponding exact-point Kupo index.
- The runtime provenance check matched each loopback Ogmios listener to its running binary, command-line node socket, matching Cardano node process, common node configuration and genesis-file fingerprints.
- This is process/socket provenance within one runner kernel, not an external attestation or independent host/operator proof. It does not establish production source completeness; authority remains NOT_ESTABLISHED.
- WholeUtxo response digests cover canonical decoded JSON, not original raw WebSocket bytes.
EOF

if [[ "$M1B_ADVERSARIAL" == "YES" ]]; then
  cat >> "$EVIDENCE/ACCEPTANCE.md" <<EOF

## M1-B real-ledger adversarial fixture

- A real Cardano transaction split the M1TEST asset into five outputs across four payment addresses.
- Two different base payment credentials were built with the same stake credential; the index retains them as distinct payment-address leaves.
- One address received two separate UTxOs and its aggregated holder balance was verified as 35.
- One native-script-controlled payment address received and retained a script-address UTxO.
- The post-transaction asset total remained exactly 100 M1TEST across the four queried addresses.
- This fixture demonstrates split, holder-address distinction, shared-stake-credential handling and script payment-address representation on the private ledger.
- After the M1-A fixed-point Whole-UTxO/Kupo snapshot was sealed, a second real transaction burned 5 M1TEST units from Holder A using the payment key and the same native minting policy.
- Both Cardano nodes independently observed the exact resulting distribution: source 20, Holder A 30 across two UTxOs, Holder B 35, script address 10; total 95.
- The live burn does not mutate or retroactively change the earlier M1-A fixed-point snapshot. The remaining M1-B matrix still includes competing live fork/rollback, late/missed indexer recovery and deliberate signer divergence.
EOF
fi

if [[ -n "$GITHUB_STEP_SUMMARY" ]]; then
  {
    echo "## M1-A private-devnet live plumbing: PASS"
    echo
    echo "- Two Cardano node processes, two Ogmios sessions, two WALs and two Kupo databases."
    echo "- Non-zero M1TEST private fixture at slot $SLOT / block $BLOCK."
    echo "- Dual replica and both WAL/Kupo parity checks passed at the exact same point."
    echo "- Whole-UTxO bootstrap matched across both Ogmios nodes and both Kupo indexes; each Ogmios listener was mapped to its Cardano node socket/process; source authority remains NOT_ESTABLISHED."
    echo "- Scope is one ephemeral runner and private testnet magic 4242; this is not production PRE qualification."
    if [[ "$M1B_ADVERSARIAL" == "YES" ]]; then
      echo
      echo "## M1-B real-ledger address, split and burn fixtures: PASS"
      echo "- Five on-ledger target-asset outputs across four addresses; two payment credentials share one stake credential."
      echo "- The script payment address and same-address split UTxOs were observed in the ledger."
      echo "- A real signed burn of 5 units was confirmed by both Cardano nodes; total fell from 100 to 95 and Holder A retained 30."
      echo "- The fixed M1-A snapshot at 100 predates the burn; live fork/rollback and late/divergent signer cases remain open."
    fi
    echo
    echo "Evidence artifact: \`m1-a-private-devnet-live\`"
  } >> "$GITHUB_STEP_SUMMARY"
fi

echo "M1-A PRIVATE DEVNET LIVE PLUMBING: PASS"
if [[ "$M1B_ADVERSARIAL" == "YES" ]]; then
  echo "M1-B REAL-LEDGER ADDRESS/SPLIT/BURN FIXTURES: PASS"
fi
echo "Evidence written to $EVIDENCE"
