'use client';

import { Suspense } from 'react';
import { useAppPick } from '@/components/app-provider';
import { ProfileView } from '@/components/profile-view';

export default function MyProfilePage() {
  const { user } = useAppPick("user");
  return user ? (
    <Suspense>
      <ProfileView profileId={user.id} own />
    </Suspense>
  ) : null;
}
