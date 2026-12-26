import { contractRead, contractWrite } from '../../../../services/api';
import type { IMethod } from '../../../../services/interfaces';
import { withoutPledges, type PledgeCategory } from '../../../../services/pathway/pledges';
import { normalizeSources, type SourceLink } from '../../../../utils/sources';

export type CommentCategory = 'evidence' | 'impact' | 'solutions' | 'concerns';

export interface Comment {
  id: string;
  author: string;
  text: string;
  parentId: string | null;
  timestamp: number;
  category?: CommentCategory;
  deleted?: boolean;
  likes: string[];
  sources?: SourceLink[];
}

interface RawComment {
  id?: string;
  author?: string;
  text?: string;
  parentId?: string | null;
  timestamp?: number | string;
  category?: CommentCategory | '' | null;
  deleted?: boolean;
  likes?: unknown;
  sources?: unknown;
}

export function normalizeTimestamp(raw: number | string | undefined): number {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string' || !raw) return 0;

  // Gloki's `timestamp()` returns a packed digit string: YYYYMMDDHHMMSS + fractional digits.
  // Parse to a JS epoch ms if we can, else fall through.
  if (/^\d{14,}(\.\d+)?$/.test(raw)) {
    const digits = raw.replace('.', '');
    const year = parseInt(digits.slice(0, 4), 10);
    const month = parseInt(digits.slice(4, 6), 10) - 1;
    const day = parseInt(digits.slice(6, 8), 10);
    const hour = parseInt(digits.slice(8, 10), 10);
    const minute = parseInt(digits.slice(10, 12), 10);
    const second = parseInt(digits.slice(12, 14), 10);
    const fractional = digits.slice(14);
    const millis = fractional ? Math.floor(parseInt(fractional.padEnd(6, '0').slice(0, 6), 10) / 1000) : 0;
    const ms = Date.UTC(year, month, day, hour, minute, second, millis);
    if (!Number.isNaN(ms)) {
      if (ms > Date.now() + 3_155_760_000_000) return 0;
      return ms;
    }
  }

  const parsed = Number(raw);
  if (!Number.isNaN(parsed)) {
    if (parsed > Date.now() + 3_155_760_000_000) return 0;
    return parsed;
  }
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) return asDate;
  return 0;
}

function normalizeComment(raw: RawComment): Comment {
  const deleted = !!raw.deleted;
  return {
    id: String(raw.id ?? ''),
    author: String(raw.author ?? ''),
    // No words of its own: each screen says in the reader's language that it was deleted.
    text: deleted ? '' : String(raw.text ?? ''),
    parentId: raw.parentId ? String(raw.parentId) : null,
    timestamp: normalizeTimestamp(raw.timestamp),
    category: raw.category ? (raw.category as CommentCategory) : undefined,
    deleted,
    likes: Array.isArray(raw.likes) ? raw.likes.map((x) => String(x)).filter(Boolean) : [],
    sources: deleted ? undefined : normalizeSources(raw.sources),
  };
}

export async function addComment(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  text: string,
  parentId: string | null,
  category?: CommentCategory | PledgeCategory,
  sources: SourceLink[] = [],
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: {
      name: 'add_comment',
      values: {
        text,
        parent_id: parentId ?? '',
        category: category ?? '',
        sources,
      },
    } as IMethod,
  });
}

export async function deleteComment(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  commentId: string,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: {
      name: 'delete_comment',
      values: { comment_id: commentId },
    } as IMethod,
  });
}

export async function likeComment(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  commentId: string,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'like_comment', values: { comment_id: commentId } } as IMethod,
  });
}

export interface CommentVote { voter: string; commentId: string; direction: 'up' | 'down' }

export async function voteComment(
  serverUrl: string, publicKey: string, contractId: string,
  commentId: string, direction: 'up' | 'down' | 'none',
) {
  return await contractWrite({
    serverUrl, publicKey, contractId,
    method: { name: 'vote_comment', values: { comment_id: commentId, direction } } as IMethod,
  });
}

export async function getCommentVotes(serverUrl: string, publicKey: string, contractId: string): Promise<CommentVote[]> {
  const raw = await contractRead({
    serverUrl, publicKey, contractId,
    method: { name: 'get_comment_votes', values: {} } as IMethod,
  });
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Partial<CommentVote>>;
  return Object.values(obj)
    .filter((v) => v && (v.direction === 'up' || v.direction === 'down') && typeof v.voter === 'string' && v.voter !== '' && typeof v.commentId === 'string' && v.commentId !== '')
    .map((v) => ({ voter: v.voter, commentId: v.commentId, direction: v.direction as 'up' | 'down' }) as CommentVote);
}

/** The discussion's comments. Pledges are kept as comments too, and are never part of it (services/pathway/pledges.ts). */
export async function getComments(
  serverUrl: string,
  publicKey: string,
  contractId: string,
): Promise<Comment[]> {
  const raw = await contractRead({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'get_comments', values: {} } as IMethod,
  });
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, RawComment>;
  return withoutPledges(Object.values(obj).map(normalizeComment));
}

// ===========================================================================
// Co-authoring group (Stage 2 redesign — Batch 5)
//
// The deliberation surface as one co-authoring space: a co-owned `Statement`
// and track-changes `EditSuggestion`s. One person, one vote — every support
// call appends the caller's pk (deduped in the contract).
// ===========================================================================

export interface Statement {
  title: string;
  body: string;
  coAuthors: string[]; // pks credited on the statement
}

export interface EditSuggestion {
  id: string;
  field: 'title' | 'body';
  author: string; // pk
  baseText: string; // text this edit was drafted against (for the diff)
  text: string; // proposed replacement
  rationale: string;
  supporters: string[]; // pks — 1p1v
  status: 'open' | 'accepted' | 'stale';
  createdAgo: number; // minutes (feeds relativeTimeKey); 0 = just now
}

function asObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

/** Tolerate either an array (mock) or a dict (a real `Storage()` map). */
function toList(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === 'object') return Object.values(raw as Record<string, Record<string, unknown>>);
  return [];
}

function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function normalizeStatement(raw: unknown): Statement {
  const o = asObject(raw);
  return { title: String(o.title ?? ''), body: String(o.body ?? ''), coAuthors: strArr(o.coAuthors) };
}

function normalizeEdit(raw: Record<string, unknown>): EditSuggestion {
  const status = raw.status === 'accepted' || raw.status === 'stale' ? raw.status : 'open';
  return {
    id: String(raw.id ?? ''),
    field: raw.field === 'title' ? 'title' : 'body',
    author: String(raw.author ?? ''),
    baseText: String(raw.baseText ?? ''),
    text: String(raw.text ?? ''),
    rationale: String(raw.rationale ?? ''),
    supporters: strArr(raw.supporters),
    status,
    createdAgo: num(raw.createdAgo),
  };
}

// --- shared statement ---
export async function getStatement(
  serverUrl: string,
  publicKey: string,
  contractId: string,
): Promise<Statement> {
  const raw = await contractRead({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'get_statement', values: {} } as IMethod,
  });
  return normalizeStatement(raw);
}

export async function setStatement(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  title: string,
  body: string,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'set_statement', values: { title, body } } as IMethod,
  });
}

export async function getEdits(
  serverUrl: string,
  publicKey: string,
  contractId: string,
): Promise<EditSuggestion[]> {
  const raw = await contractRead({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'get_edits', values: {} } as IMethod,
  });
  return toList(raw).map(normalizeEdit);
}

export async function suggestEdit(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  field: 'title' | 'body',
  text: string,
  rationale: string,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'suggest_edit', values: { field, text, rationale } } as IMethod,
  });
}

export async function supportEdit(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  editId: string,
  target: number,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'support_edit', values: { edit_id: editId, target } } as IMethod,
  });
}

export async function withdrawEditSupport(
  serverUrl: string,
  publicKey: string,
  contractId: string,
  editId: string,
) {
  return await contractWrite({
    serverUrl,
    publicKey,
    contractId,
    method: { name: 'withdraw_edit_support', values: { edit_id: editId } } as IMethod,
  });
}
