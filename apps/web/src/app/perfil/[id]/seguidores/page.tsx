"use client";

import { useParams } from "next/navigation";
import { ProfilePeopleScreen } from "@/components/diary/profile-pages";

export default function ProfileFollowersPage() {
  const params = useParams<{ id: string }>();
  return <ProfilePeopleScreen profileId={params.id} direction="followers" />;
}
