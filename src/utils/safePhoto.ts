// A profile photo is a picture held in the profile itself (a data: URL of a
// bitmap), never a web address. A photo that is a web address would make every
// reader's browser call a server the profile's owner chose, which tells that
// server who is reading. SVG is left out on purpose: it can carry script and
// links of its own.
export const SAFE_PHOTO = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/** The photo if it is a picture we show, else '' (the normal no-photo look). */
export function safePhoto(raw: unknown): string {
  return typeof raw === 'string' && SAFE_PHOTO.test(raw) ? raw : '';
}
