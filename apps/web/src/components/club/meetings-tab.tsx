"use client";

import { useState } from "react";
import { MeetingCreate, MeetingCreateButton, MeetingsList } from "@/components/meetings/meetings-list";
import { useMeetings } from "@/components/meetings/use-meetings";
import { clubTabLabels } from "@clube-do-jogo/domain";

export function MeetingsTab() {
  const meetings = useMeetings();
  const [createOpen, setCreateOpen] = useState(false);
  const create = () => setCreateOpen(true);
  return (
    <div className="min-h-[50svh]">
      <h2 className="sr-only">{clubTabLabels.encontros}</h2>
      {Boolean(meetings.data?.length) && (
        <div className="mb-1 flex justify-end">
          <MeetingCreateButton onClick={create} className="h-9 px-4" />
        </div>
      )}
      <MeetingsList wide meetings={meetings} onCreate={create} />
      <MeetingCreate meetings={meetings} open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
