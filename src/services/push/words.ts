// The words of the notices, in the app's language. The service worker has no
// translations of its own, so the app leaves them in the store for it
// (public/push-sw.js). It fills {community}, {title} and {time}; the neutral
// form, shown unless the person chose names, has no community and no title.
import { put } from './store.ts';

export type Translate = (key: string, fallback: string) => string;

export interface NoticeWords {
  title: string;
  body: string;
  namedTitle: string;
  namedBody: string;
  /** For a vote with no closing time. */
  bodyNoTime?: string;
  /** For a reminder that arrives on the closing day itself. A worker from an earlier build does not know these. */
  todayTitle?: string;
  todayNamedTitle?: string;
}

export interface PushWords {
  [code: string]: NoticeWords | { title: string; body: string };
  fallback: { title: string; body: string };
}

export function buildWords(t: Translate): PushWords {
  return {
    1: {
      title: t('council.j.notice.1.title', 'A new issue was raised'),
      body: t('council.j.notice.1.body', 'Read it and say whether it matters to you too.'),
      namedTitle: t('council.j.notice.1.named.title', '{community}'),
      namedBody: t('council.j.notice.1.named.body', 'A new issue was raised. Read it and say whether it matters to you too.'),
    },
    2: {
      title: t('council.j.notice.2.title', 'A solution needs a backer'),
      body: t('council.j.notice.2.body', 'It goes on the ballot once one other member backs it.'),
      namedTitle: t('council.j.notice.2.named.title', '{community}'),
      namedBody: t('council.j.notice.2.named.body', 'A new solution for “{title}” needs one backer to go on the ballot.'),
    },
    3: {
      title: t('council.j.notice.3.title', 'Voting has opened'),
      body: t('council.j.notice.3.body', 'It closes {time}.'),
      namedTitle: t('council.j.notice.3.named.title', '{community}: voting has opened'),
      namedBody: t('council.j.notice.3.named.body', 'Voting on “{title}” closes {time}.'),
      bodyNoTime: t('council.j.notice.3.bodyNoTime', 'Open Gloki to read the solutions and vote.'),
    },
    4: {
      title: t('council.j.notice.4.title', 'Voting closes tomorrow'),
      body: t('council.j.notice.4.body', 'If you have not voted yet, you can until {time}.'),
      namedTitle: t('council.j.notice.4.named.title', '{community}: voting closes tomorrow'),
      namedBody: t('council.j.notice.4.named.body', 'If you have not voted yet, you can until {time}.'),
      todayTitle: t('council.j.notice.4.today.title', 'Voting closes today'),
      todayNamedTitle: t('council.j.notice.4.today.named.title', '{community}: voting closes today'),
    },
    5: {
      title: t('council.j.notice.5.title', 'Voting has closed'),
      body: t('council.j.notice.5.body', 'Open Gloki to see what comes next.'),
      namedTitle: t('council.j.notice.5.named.title', '{community}: voting has closed'),
      namedBody: t('council.j.notice.5.named.body', '“{title}”: open Gloki to see what comes next.'),
    },
    fallback: {
      title: t('council.j.notice.fallback.title', 'Gloki'),
      body: t('council.j.notice.fallback.body', 'Something may be waiting for you.'),
    },
  };
}

/** Keeps the words for the worker. Call again when the app's language changes. */
export async function keepWords(t: Translate, lang: string): Promise<void> {
  await put('kv', buildWords(t), 'words');
  await put('kv', lang, 'lang');
}
