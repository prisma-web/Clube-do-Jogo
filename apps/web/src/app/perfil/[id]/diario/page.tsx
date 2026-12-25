"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { ProfileDiaryScreen } from "@/components/diary/profile-pages";

export default function ProfileDiaryPage() {
  return <WithRouteLink kind="perfil" fallback={<Loading />}>{(id) => <ProfileDiaryScreen profileId={id} />}</WithRouteLink>;
}
