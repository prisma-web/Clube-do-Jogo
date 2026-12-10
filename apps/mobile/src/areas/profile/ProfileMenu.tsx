import { useState } from 'react';
import { View } from 'react-native';
import { useFollowGraph, useProfileBlocked, useProfileModeration, useSharedClubs } from '@clube-do-jogo/client';
import { blockQuestion, followRequestLabels, profileLabels, REPORT_REASON_MAX, REPORT_REASON_MIN, reportIntro, reportTitle } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextArea } from '@/ui/fields';
import { confirm, type MenuItems } from '@/ui/overlayStore';
import { Select } from '@/ui/select';
import { Sheet } from '@/ui/sheet';
import { OverMedia } from './OverMedia';

function ReportSheet({ open, onClose, name, clubs, onSend }: { open: boolean; onClose: () => void; name: string; clubs: readonly { id: string; name: string }[]; onSend: (clubId: string, reason: string) => Promise<boolean> }) {
  const [reason, setReason] = useState('');
  const [club, setClub] = useState('');
  const [busy, setBusy] = useState(false);
  const clubId = club || clubs[0]?.id || '';
  const send = async () => {
    if (!clubId || reason.trim().length < REPORT_REASON_MIN) return;
    setBusy(true);
    const sent = await onSend(clubId, reason);
    setBusy(false);
    if (!sent) return;
    setReason('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title={reportTitle(name)} dirty={!!reason.trim()}>
      <View className="gap-4 pt-1">
        <Text className="text-subhead text-label-2">{reportIntro(clubs.map((entry) => entry.name))}</Text>
        {clubs.length > 1 ? <Select label={profileLabels.reportClub} value={clubId} onValueChange={setClub} options={clubs.map((entry) => ({ value: entry.id, label: entry.name }))} /> : null}
        <TextArea label={profileLabels.reportReason} value={reason} onChangeText={setReason} maxLength={REPORT_REASON_MAX} />
        <Button block title={profileLabels.reportSend} loading={busy} disabled={reason.trim().length < REPORT_REASON_MIN} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

export function ProfileMenu({ profileId, name, onShare }: { profileId: string; name: string; onShare: () => void }) {
  const { userId, isDemo, clubs } = useApp();
  const enabled = !!userId && !isDemo;
  const graph = useFollowGraph();
  const blocked = useProfileBlocked(profileId);
  const memberships = useSharedClubs(profileId, clubs.length > 0);
  const moderation = useProfileModeration(profileId, name);
  const [reporting, setReporting] = useState(false);
  const together = clubs.filter((entry) => memberships.data?.includes(entry.id));
  const block = async () => {
    const yes = await confirm({ title: blockQuestion(name), message: profileLabels.blockMessage, confirm: profileLabels.block, destructive: true });
    if (yes) await moderation.setBlocked(true);
  };
  const items: MenuItems = [
    { title: profileLabels.share, icon: 'share-2', onPress: onShare },
    ...(enabled && blocked.data !== undefined
      ? [
          '-' as const,
          graph.data?.followers.includes(profileId) && { title: followRequestLabels.remove, icon: 'user-minus' as const, destructive: true, onPress: () => void moderation.dismissFollower() },
          blocked.data
            ? { title: profileLabels.unblock, icon: 'ban' as const, onPress: () => void moderation.setBlocked(false) }
            : { title: profileLabels.block, icon: 'ban' as const, destructive: true, onPress: () => void block() },
        ]
      : []),
    together.length > 0 && { title: profileLabels.report, icon: 'flag', destructive: true, onPress: () => setReporting(true) },
  ];
  return (
    <>
      <OverMedia icon="ellipsis" label={profileLabels.moreOptions} menu={items} />
      {together.length ? <ReportSheet open={reporting} onClose={() => setReporting(false)} name={name} clubs={together} onSend={moderation.report} /> : null}
    </>
  );
}
