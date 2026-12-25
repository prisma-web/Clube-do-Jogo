"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { ProfilePeopleScreen } from "@/components/diary/profile-pages";

export default function ProfileFollowingPage() {
  return <WithRouteLink kind="perfil" fallback={<Loading />}>{(id) => <ProfilePeopleScreen profileId={id} direction="following" />}</WithRouteLink>;
}
