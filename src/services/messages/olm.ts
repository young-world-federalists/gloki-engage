// Olm, the double ratchet of Matrix, as the Matrix.org Foundation's vodozemac
// does it. The WebAssembly in ./olm is built from tools/olm-wasm, which adds no
// cryptography of its own. It is loaded only when messages are used.
import type * as Glue from './olm/gloki_olm.js';

export type Olm = Pick<
  typeof Glue,
  'new_device' | 'next_fallback' | 'start_session' | 'answer_session' | 'seal' | 'open' | 'session_id' | 'session_id_of'
>;

/**
 * - `refused`: Olm turned down what the other side sent. Final.
 * - `state`: this device's own data or the module itself. It says nothing
 *   about the message, which must stay to be read again.
 */
export class OlmError extends Error {
  readonly code: 'refused' | 'state';

  constructor(code: 'refused' | 'state', options?: ErrorOptions) {
    super(code === 'refused' ? 'Olm did not open this' : 'Messages cannot be read right now', options);
    this.name = 'OlmError';
    this.code = code;
  }
}

function guarded<A extends unknown[], R>(call: (...args: A) => R): (...args: A) => R {
  return (...args) => {
    try {
      return call(...args);
    } catch (cause) {
      throw new OlmError(cause instanceof Error && cause.message.startsWith('refused:') ? 'refused' : 'state', { cause });
    }
  };
}

let loading: Promise<Olm> | null = null;

/** `bytes`: the module itself, for checks that run outside a browser. */
export function loadOlm(bytes?: BufferSource): Promise<Olm> {
  loading ??= (async () => {
    try {
      const glue = await import('./olm/gloki_olm.js');
      if (bytes) glue.initSync({ module: bytes });
      else await glue.default();
      return {
        new_device: guarded(glue.new_device),
        next_fallback: guarded(glue.next_fallback),
        start_session: guarded(glue.start_session),
        answer_session: guarded(glue.answer_session),
        seal: guarded(glue.seal),
        open: guarded(glue.open),
        session_id: guarded(glue.session_id),
        session_id_of: guarded(glue.session_id_of),
      };
    } catch (cause) {
      loading = null;
      throw new OlmError('state', { cause });
    }
  })();
  return loading;
}
