// Content encryption for Gloki: what a member's device does so that servers
// store community content without being able to read it.
//
// Standalone prototype. Nothing in the app imports this yet, and it makes no
// network call. See README.md in this folder for the design, the byte
// layouts and what is still open.
export { CryptoError, type CryptoErrorCode } from './errors.ts';
export { fromHex, toHex, utf8 } from './bytes.ts';
export {
  DEFAULT_SUITE,
  FORMAT_VERSION,
  Kind,
  SUITE_GK1,
  isEnvelope,
  parseHeader,
  suiteInfo,
  supportedSuites,
  type EnvelopeHeader,
  type SuiteInfo,
} from './envelope.ts';
export {
  deviceKeyId,
  devicePublicKeyOf,
  generateDeviceKey,
  parseDevicePublicKey,
  type DeviceKeyPair,
} from './deviceKey.ts';
export {
  epochKeyCheck,
  newEpochSecret,
  openEpochLink,
  planRotation,
  sealEpochLink,
  unwrapEpochSecret,
  wrapEpochSecret,
  type EpochRef,
  type EpochSecret,
  type LinkInput,
  type OpenLinkInput,
  type Rotation,
  type RotationInput,
  type UnwrapInput,
  type WrapInput,
} from './epoch.ts';
export {
  contentEpoch,
  decryptContent,
  decryptText,
  encryptContent,
  encryptText,
  type ContentContext,
  type DecryptInput,
  type EncryptInput,
} from './content.ts';
export { KeyRing, type Anchor } from './keyRing.ts';
export { MAX_CONTENT_LENGTH, MIN_PADDED_LENGTH, padmeLength, type Padding } from './padding.ts';
export { SEALED_OVERHEAD } from './sealed.ts';
