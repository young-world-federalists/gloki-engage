/* tslint:disable */
/* eslint-disable */

/**
 * A device's own keys: its identity key and the fallback key others start a session with.
 */
export class DeviceOut {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    get fallback(): Uint8Array;
    set fallback(value: Uint8Array | number[]);
    get identity(): Uint8Array;
    set identity(value: Uint8Array | number[]);
    pickle: string;
}

export class Opened {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    get plaintext(): Uint8Array;
    set plaintext(value: Uint8Array | number[]);
    session: string;
}

export class Sealed {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    get body(): Uint8Array;
    set body(value: Uint8Array | number[]);
    /**
     * 0: a message that can start a session at the other side. 1: an ordinary one.
     */
    kind: number;
    session: string;
}

/**
 * The other side of `start_session`, from its first message. Fails unless it came from `their_identity`.
 */
export function answer_session(device: string, their_identity: Uint8Array | number[], body: Uint8Array | number[]): Opened;

export function new_device(): DeviceOut;

/**
 * A new fallback key. The one before it still opens what was made with it, until the next call.
 */
export function next_fallback(device: string): DeviceOut;

export function open(session_pickle: string, kind: number, body: Uint8Array | number[]): Opened;

export function seal(session_pickle: string, plaintext: Uint8Array | number[]): Sealed;

export function session_id(session_pickle: string): string;

/**
 * The session a message of kind 0 belongs to.
 */
export function session_id_of(body: Uint8Array | number[]): string;

export function start_session(device: string, their_identity: Uint8Array | number[], their_fallback: Uint8Array | number[]): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_deviceout_free: (a: number, b: number) => void;
    readonly __wbg_get_deviceout_fallback: (a: number) => [number, number];
    readonly __wbg_get_deviceout_identity: (a: number) => [number, number];
    readonly __wbg_get_deviceout_pickle: (a: number) => [number, number];
    readonly __wbg_get_opened_plaintext: (a: number) => [number, number];
    readonly __wbg_get_opened_session: (a: number) => [number, number];
    readonly __wbg_get_sealed_body: (a: number) => [number, number];
    readonly __wbg_get_sealed_kind: (a: number) => number;
    readonly __wbg_get_sealed_session: (a: number) => [number, number];
    readonly __wbg_opened_free: (a: number, b: number) => void;
    readonly __wbg_sealed_free: (a: number, b: number) => void;
    readonly __wbg_set_deviceout_fallback: (a: number, b: number, c: number) => void;
    readonly __wbg_set_deviceout_identity: (a: number, b: number, c: number) => void;
    readonly __wbg_set_deviceout_pickle: (a: number, b: number, c: number) => void;
    readonly __wbg_set_opened_plaintext: (a: number, b: number, c: number) => void;
    readonly __wbg_set_opened_session: (a: number, b: number, c: number) => void;
    readonly __wbg_set_sealed_body: (a: number, b: number, c: number) => void;
    readonly __wbg_set_sealed_kind: (a: number, b: number) => void;
    readonly __wbg_set_sealed_session: (a: number, b: number, c: number) => void;
    readonly answer_session: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly new_device: () => [number, number, number];
    readonly next_fallback: (a: number, b: number) => [number, number, number];
    readonly open: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly seal: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly session_id: (a: number, b: number) => [number, number, number, number];
    readonly session_id_of: (a: number, b: number) => [number, number, number, number];
    readonly start_session: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
