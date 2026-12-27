# Olm for the browser

A thin wrapper of [vodozemac](https://github.com/matrix-org/vodozemac) (Matrix.org Foundation, Apache-2.0), the
Olm double ratchet that Matrix apps use. It passes values in and out as JSON and bytes and adds no
cryptography. What it is for: `docs/MESSAGES.md`.

`./build.sh` writes `src/services/messages/olm/`. `./build.sh --check` builds again and compares with what is committed;
run it after any change here and when reviewing one. The compiler (`rust-toolchain.toml`), the libraries
(`Cargo.lock`) and wasm-bindgen (0.2.131) are fixed so that the bytes come out the same.
