import { View } from 'react-native';
import { Image } from 'expo-image';
import { formatLocalClock, noteImageSource, notesSyncLabels, type LocalNote } from '@clube-do-jogo/domain';
import { formatDayHeading } from '@clube-do-jogo/domain/when';
import type { NotesSyncSummary } from '@/state/notes-offline-cache';
import { Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Card } from '@/ui/list';
import { useMobileNoteImageUrls, type NoteConflict, type PendingLocalNote } from './notes-sync';

const NO_IMAGES: LocalNote[] = [];

export interface NotesSyncActions {
  retry(): void;
  useLocal(noteId: string): void;
  useRemote(noteId: string): void;
  editRemote(noteId: string, remote: LocalNote): void;
  acceptDeletion(noteId: string): void;
  keepAsNew(noteId: string): void;
  discard(noteId: string): void;
  sendWithoutImage(noteId: string): void;
}

function when(value: string) {
  const day = formatDayHeading(value);
  return `${day === 'Hoje' || day === 'Ontem' ? day.toLowerCase() : `em ${day}`}, ${formatLocalClock(value)}`;
}

function Version({ title, note }: { title: string; note: LocalNote | null }) {
  const imageUrls = useMobileNoteImageUrls(note ? [note] : NO_IMAGES);
  const image = note ? noteImageSource(note, imageUrls) : undefined;
  return (
    <View className="flex-1 rounded-control bg-fill-4 p-3">
      <Text className="text-caption font-semibold text-label-2">{title}</Text>
      {note ? (
        <>
          {image ? <Image source={{ uri: image }} contentFit="cover" style={{ height: 80, width: '100%', borderRadius: 8, marginTop: 8 }} /> : null}
          <Text numberOfLines={6} className="mt-1 text-footnote text-label">
            {note.body || notesSyncLabels.noText}
          </Text>
          <Text className="mt-1 text-caption text-label-3">{when(note.updatedAt)}</Text>
        </>
      ) : (
        <Text className="mt-1 text-footnote text-label-2">{notesSyncLabels.removedOnServer}</Text>
      )}
    </View>
  );
}

export function NotesSyncPanel({
  summary,
  conflicts,
  rejected,
  retryCount,
  cachedAt,
  syncing,
  problems,
  busy,
  actions,
}: {
  summary: NotesSyncSummary;
  conflicts: readonly (readonly [string, NoteConflict])[];
  rejected: readonly PendingLocalNote[];
  retryCount: number;
  cachedAt?: string;
  syncing: boolean;
  problems: readonly string[];
  busy: boolean;
  actions: NotesSyncActions;
}) {
  const offline = summary.state === 'offline' || summary.state === 'error' || summary.pending > 0;
  if (!offline && !conflicts.length && !rejected.length && !problems.length) return null;
  const failed = summary.failed > 0 || (summary.state === 'error' && summary.pending === 0);
  return (
    <View accessibilityLabel={notesSyncLabels.region} className="gap-3">
      {offline ? (
        <Card className="flex-row items-start gap-3 p-3.5">
          <View className="mt-0.5">
            <Icon name="cloud-off" size={20} color={failed ? 'sys-red' : 'sys-orange'} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-subhead font-semibold text-label">
              {failed ? notesSyncLabels.failed(retryCount) : summary.pending > 0 ? notesSyncLabels.onDevice(summary.pending) : notesSyncLabels.serverUnreachable}
            </Text>
            <Text className="mt-0.5 text-footnote text-label-2">
              {cachedAt && summary.pending === 0 ? notesSyncLabels.savedCopy(when(cachedAt)) : notesSyncLabels.keptHere}
            </Text>
          </View>
          <Button size="sm" variant="gray" icon="refresh-cw" title={notesSyncLabels.sync} loading={syncing} disabled={syncing} onPress={actions.retry} />
        </Card>
      ) : null}
      {conflicts.length > 0 ? (
        <Card className="gap-3 p-3.5">
          <Text className="text-subhead font-semibold text-sys-orange">{notesSyncLabels.review(conflicts.length)}</Text>
          {conflicts.map(([noteId, conflict], index) => (
            <View key={noteId} className={`gap-2 ${index ? 'border-t border-separator pt-3' : ''}`}>
              <View className="flex-row gap-2">
                <Version title={notesSyncLabels.yours} note={conflict.local} />
                <Version title={notesSyncLabels.server} note={conflict.kind === 'changed' ? conflict.remote : null} />
              </View>
              <View className="flex-row flex-wrap gap-2">
                {conflict.kind === 'changed' ? (
                  <>
                    <Button size="sm" variant="gray" disabled={busy} title={notesSyncLabels.resolutions['use-local']} onPress={() => actions.useLocal(noteId)} />
                    <Button size="sm" variant="gray" disabled={busy} title={notesSyncLabels.resolutions['use-remote']} onPress={() => actions.useRemote(noteId)} />
                    <Button size="sm" variant="gray" disabled={busy} title={notesSyncLabels.editRemote} onPress={() => actions.editRemote(noteId, conflict.remote)} />
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="gray" disabled={busy} title={notesSyncLabels.resolutions['restore-local']} onPress={() => actions.useLocal(noteId)} />
                    <Button size="sm" variant="gray" disabled={busy} title={notesSyncLabels.resolutions['accept-remote-deletion']} onPress={() => actions.acceptDeletion(noteId)} />
                  </>
                )}
                <Button size="sm" variant="plain" disabled={busy} title={notesSyncLabels.keepAsNew} onPress={() => actions.keepAsNew(noteId)} />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {rejected.map((entry) => (
        <Card key={entry.note.id} className="gap-2 p-3.5">
          <Text className="text-subhead font-semibold text-sys-red">{notesSyncLabels.rejected(entry.rejectedReason ?? '')}</Text>
          {entry.note.body ? (
            <Text numberOfLines={3} className="text-footnote text-label-2">
              {entry.note.body}
            </Text>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            <Button size="sm" variant="destructive" title={notesSyncLabels.discard} onPress={() => actions.discard(entry.note.id)} />
            {entry.note.body.trim() ? <Button size="sm" variant="gray" title={notesSyncLabels.sendWithoutImage} onPress={() => actions.sendWithoutImage(entry.note.id)} /> : null}
          </View>
        </Card>
      ))}
      {problems.map((problem) => (
        <Text key={problem} className="px-1 text-footnote font-medium text-sys-red">
          {problem}
        </Text>
      ))}
    </View>
  );
}
