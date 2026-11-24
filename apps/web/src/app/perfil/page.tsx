'use client';

import { Suspense } from 'react';
import { useApp } from '@/components/app-provider';
import { ProfileView } from '@/components/profile-view';

export default function MyProfilePage() {
  const { user } = useApp();
  // ProfileView reads the URL (useSearchParams): without a boundary the static build fails in demo mode,
  // where a user exists while prerendering.
  return user ? (
    <Suspense>
      <ProfileView profileId={user.id} own />
    </Suspense>
  ) : null;
}
