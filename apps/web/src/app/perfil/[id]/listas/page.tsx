"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { ProfileListsScreen } from "@/components/diary/profile-pages";

export default function ProfileListsPage() {
  return <WithRouteLink kind="perfil" fallback={<Loading />}>{(id) => <ProfileListsScreen profileId={id} />}</WithRouteLink>;
}
