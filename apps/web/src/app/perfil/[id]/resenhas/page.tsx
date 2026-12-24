"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { ProfileReviewsScreen } from "@/components/diary/profile-pages";

export default function ProfileReviewsPage() {
  return <WithRouteLink kind="perfil" fallback={<Loading />}>{(id) => <ProfileReviewsScreen profileId={id} />}</WithRouteLink>;
}
