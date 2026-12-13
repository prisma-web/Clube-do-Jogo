'use client';

import { useParams } from 'next/navigation';
import { useAppPick } from '@/components/app-provider';
import { ProfileView } from '@/components/profile-view';

export default function PublicProfilePage() {
  const params = useParams<{ id: string }>();
  const { user } = useAppPick("user");
  return <ProfileView profileId={params.id} own={user?.id === params.id} />;
}
