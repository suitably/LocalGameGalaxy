import React from 'react';
import { UserProfilesManager } from '../components/UserProfilesManager';
import { useProfiles } from '../hooks/useProfiles';

/** Melodiq player profiles (names and colours). */
export const MelodiqProfilesSection: React.FC = () => {
  const profiles = useProfiles();

  return (
    <UserProfilesManager
      profiles={profiles.profiles}
      onAddProfile={profiles.addProfile}
      onUpdateProfile={profiles.updateProfile}
      onDeleteProfile={profiles.deleteProfile}
    />
  );
};
