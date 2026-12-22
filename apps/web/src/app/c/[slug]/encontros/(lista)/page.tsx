"use client";

import { useState } from "react";
import { useClub } from "@/components/club-provider";
import { MeetingCreate, MeetingCreateButton, MeetingsList } from "@/components/meetings/meetings-list";
import { useMeetings } from "@/components/meetings/use-meetings";
import { Page, PageHeader } from "@/components/ui/page";

export default function MeetingsPage() {
  const { club } = useClub();
  const meetings = useMeetings();
  const [createOpen, setCreateOpen] = useState(false);
  const create = () => setCreateOpen(true);
  return (
    <Page>
      <PageHeader title="Encontros" back={`/c/${club!.slug}`} backLabel={club!.name} trailing={<MeetingCreateButton onClick={create} />} />
      <div className="min-h-[50svh]">
        <MeetingsList meetings={meetings} onCreate={create} />
      </div>
      <MeetingCreate meetings={meetings} open={createOpen} onOpenChange={setCreateOpen} />
    </Page>
  );
}
