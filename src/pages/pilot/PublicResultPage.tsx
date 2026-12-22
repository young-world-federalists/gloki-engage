import React from 'react';
import { useParams } from 'react-router-dom';
import { CircleAlert } from 'lucide-react';
import { EmptyState } from '../../components/shared';
import PublicFrame from '../../components/pilot/shared/PublicFrame';
import PublicResult from '../../components/pilot/result/PublicResult';
import { useT } from '../../i18n';
import { paths } from '../../services/pilot';

/**
 * The public result of a round (docs/PILOT.md, decision 10), at
 * /result/:host/:agent/:recordId. Mounted before the sign-in gate and again
 * inside the signed-in app: the same page either way, with no menu and no
 * session. Reads the address from a `/result/*` route as well, where one whose
 * slashes a mail tool decoded (`/result/https://…`) still arrives here.
 */
const PublicResultPage: React.FC = () => {
  const t = useT();
  const record = paths.recordRefFromParams(useParams());
  return (
    <PublicFrame>
      {record ? (
        <PublicResult record={record} />
      ) : (
        <EmptyState
          icon={<CircleAlert size={48} aria-hidden />}
          title={t('pilot.shared.resultMissing.title', 'This result link is not complete')}
          message={t('pilot.shared.resultMissing.body', 'Ask the person who sent it for the full link.')}
        />
      )}
    </PublicFrame>
  );
};

export default PublicResultPage;
