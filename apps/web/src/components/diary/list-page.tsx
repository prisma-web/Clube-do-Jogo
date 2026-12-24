"use client";

import { ListScreen } from "@/components/diary/list-screen";
import { WithRouteLink } from "@/components/link-target";
import { ListDetailSkeleton } from "@/components/ui/route-skeletons";
import { RouteSkeleton } from "@/components/ui/skeleton";

export default function ListPage() {
  return <WithRouteLink
      kind="lista"
      fallback={
        <RouteSkeleton>
          <ListDetailSkeleton />
        </RouteSkeleton>
      }
    >{(id) => <ListScreen listId={id} />}</WithRouteLink>;
}
