import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, LoadingState } from '../../shared';
import { useT } from '../../../i18n';
import { useProfileState } from './useProfileState';
import styles from './VerificationHub.module.scss';

/**
 * Around a button that writes the person onto the verified list. The list
 * keeps the profile it is given then, for good, so the button waits for the
 * profile, and a person with none makes one first.
 */
const ProfileFirst: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useT();
  const navigate = useNavigate();
  const profile = useProfileState();

  if (profile === 'checking') return <LoadingState variant="inline" label={t('verification.needProfile.checking', 'Checking your profile…')} />;
  if (profile === 'has') return <div>{children}</div>;
  return (
    <>
      <p className={styles.statusBody}>
        {t('verification.needProfile.first', 'Create your profile first. Verified people see your name and country from it, and it cannot be added to the list later.')}
      </p>
      <div>
        <Button onClick={() => navigate('/welcome')}>{t('verification.needProfile.cta', 'Create my profile')}</Button>
      </div>
    </>
  );
};

export default ProfileFirst;
