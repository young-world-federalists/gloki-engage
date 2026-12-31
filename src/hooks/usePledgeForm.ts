// What the three pledge sheets share (a pledge, an update, a change): the kept draft, the
// check with the focus on the first wrong field, one send at a time, and what a failed send
// leaves behind: the sheet open, with every word in it.
import { useId, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { errorKind, errorText, reportError } from '../services/errorText';
import { pageStatus } from '../services/liveSync';
import { clearDraft } from '../services/drafts';
import { failureText, writeOutcome } from '../services/lostAnswer';
import { NotSent } from '../services/sendOnce';
import { dayOf, pledgeForms, type Checked, type FieldWhy, type PledgeField } from '../services/pathway/pledges';
import type { DiscardDraftDialogProps } from '../components/shared/DiscardDraftDialog';
import { useDraft } from './useDraft';

interface PledgeFormOptions<T extends object> {
  issueId: string;
  /** The draft's name: one per form and pledge. */
  form: string;
  empty: T;
  /** Something was typed: closing asks first. Answers that are only chosen do not count. */
  typed: (value: T) => boolean;
  check: (value: T, today: string) => Checked;
  /** The fields as they stand on the sheet: the first wrong one takes the focus. */
  order: readonly PledgeField[];
  send: (value: string) => Promise<void>;
  onClose: () => void;
  /** Said when it is sent. */
  sent: string;
  /** The sentence for a send that is not known to have worked, around the reason. */
  failed: (detail: string) => string;
}

export interface PledgeFormState<T> {
  value: T;
  set: (patch: Partial<T>) => void;
  /** Today when the sheet opened, or at the last press. */
  today: string;
  /** What is wrong with each field, from the first press on; it goes as the field is put right. */
  wrong: Partial<Record<PledgeField, FieldWhy>>;
  sending: boolean;
  failure: string | null;
  submit: () => void;
  close: () => void;
  discardDialog: DiscardDraftDialogProps;
  /** The id of a field's control, its hint (`-hint`) and its error (`-error`). */
  idOf: (field: PledgeField) => string;
}

export function usePledgeForm<T extends object>(o: PledgeFormOptions<T>): PledgeFormState<T> {
  const { t } = useI18n();
  const uid = useId();
  // Null until something is touched, so an untouched form keeps nothing.
  const draft = useDraft<T | null>(o.issueId, o.form, null);
  const [today, setToday] = useState(() => dayOf(Date.now()));
  const [pressed, setPressed] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // A second tap can come before the button has been drawn again.
  const busy = useRef(false);

  const value: T = { ...o.empty, ...draft.value };
  const checked = pressed ? o.check(value, today) : null;
  const idOf = (field: PledgeField) => `${uid}-${field}`;

  const submit = async () => {
    if (busy.current) return;
    const day = dayOf(Date.now());
    const result = o.check(value, day);
    setToday(day);
    setPressed(true);
    setFailure(null);
    if (!result.ok) {
      const first = o.order.find((field) => result.why[field]);
      if (first) document.getElementById(idOf(first))?.focus();
      return;
    }
    busy.current = true;
    setSending(true);
    try {
      await o.send(result.value);
      draft.clear();
      pageStatus.say(o.sent);
      o.onClose();
    } catch (err) {
      reportError('usePledgeForm', err);
      if (err instanceof NotSent && err.settled.state === 'notSaved') {
        // It was looked for, or certainly never sent: "we could not confirm" would be less than is known.
        setFailure(t('council.r.form.notSent', 'It was not sent. What you filled in is still here. {detail}', { detail: failureText(err.settled, err.cause, t) }));
      } else {
        // "That did not go through" would deny the sentence it follows, and a second pledge be sent on its word;
        // "Look before you send it again" would say that sentence twice; "try again" would go against it.
        const kind = errorKind(err);
        const silent = err instanceof NotSent || kind === 'generic' || kind === 'unsure' || kind === 'noAnswer' || (kind === 'network' && writeOutcome(err) === 'maybeWritten');
        setFailure(o.failed(silent ? '' : errorText(err, t)).trim());
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  // Words that are given up are not looked for any more.
  const forget = () => clearDraft(o.issueId, pledgeForms.sent(o.form));

  const close = () => {
    if (busy.current) return;
    if (failure) {
      // The person is told to look at the page before trying again: they get there without
      // being asked to give up their words, which are here when they come back.
      o.onClose();
    } else if (o.typed(value)) {
      draft.requestClose(o.onClose);
    } else {
      draft.clear();
      forget();
      o.onClose();
    }
  };

  return {
    value,
    set: (patch) => {
      draft.setValue((was) => ({ ...o.empty, ...was, ...patch }));
      setFailure(null);
    },
    today,
    wrong: checked && !checked.ok ? checked.why : {},
    sending,
    failure,
    submit: () => void submit(),
    close,
    discardDialog: {
      ...draft.discardDialog,
      onDiscard: () => {
        forget();
        draft.discardDialog.onDiscard();
      },
    },
    idOf,
  };
}
