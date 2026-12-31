#!/usr/bin/env bash
# Builds src/services/messages/olm/ from src/lib.rs and vodozemac.
#   ./build.sh           writes the files
#   ./build.sh --check   builds again and compares with what is committed
# Needs cargo, and wasm-bindgen 0.2.131 on the PATH or in WASM_BINDGEN:
#   cargo install wasm-bindgen-cli --version 0.2.131 --locked
set -euo pipefail
cd "$(dirname "$0")"
committed=../../src/services/messages/olm
target=${CARGO_TARGET_DIR:-$(mktemp -d)}
# No path of the machine that builds it may end up in the file.
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$PWD=/olm --remap-path-prefix=$target=/target"
CARGO_TARGET_DIR=$target cargo build --locked --release --target wasm32-unknown-unknown
out=$committed
[ "${1:-}" = --check ] && out=$(mktemp -d)
"${WASM_BINDGEN:-wasm-bindgen}" --target web --remove-name-section --remove-producers-section \
  --out-dir "$out" "$target/wasm32-unknown-unknown/release/gloki_olm.wasm"
rm -f "$out/gloki_olm_bg.wasm.d.ts"
if [ "$out" != "$committed" ]; then
  diff -r "$out" "$committed" && echo "The committed files are what this source builds."
fi
