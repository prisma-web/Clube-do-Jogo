import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { profileNumbers, type PersonCard } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { getMobileSupabaseClient } from '@/platform';
import { useApp } from '@/state/app-provider';
import { useProfileStats } from '@/state/diary-queries';
import { pressedStyle, spacing, themedStyles } from '@/theme';

type Direction = 'followers' | 'following';

const TITLES: Record<Direction, string> = { followers: 'Seguidores', following: 'Seguindo' };

export function FollowNumbers({ userId }: { userId: string }) {
  const styles = useStyles();
  const stats = useProfileStats(userId);
  const [open, setOpen] = useState<Direction | null>(null);
  if (!stats.data?.visible) return null;
  return (
    <View style={styles.row}>
      {profileNumbers({ ...stats.data, logs: 0 }).map(({ key, value, label }) => (
        <Pressable key={key} onPress={() => setOpen(key as Direction)} accessibilityRole="button" style={pressedStyle(styles.number)}>
          <Text style={styles.label}><Text style={styles.value}>{value}</Text> {label}</Text>
        </Pressable>
      ))}
      {open ? <PeopleSheet userId={userId} direction={open} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function PeopleSheet({ userId, direction, onClose }: { userId: string; direction: Direction; onClose: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const { userId: viewerId } = useApp();
  const query = useQuery({
    queryKey: ['diary', 'people', viewerId, userId, direction],
    queryFn: async () => {
      const client = getMobileSupabaseClient();
      if (!client) throw new Error('Entre na sua conta para continuar.');
      const { data, error } = await client.rpc('profile_follows', { target_user: userId, direction, max_results: 500 });
      if (error) throw error;
      return (data as { people?: PersonCard[] } | null)?.people ?? [];
    },
  });
  return (
    <Sheet visible title={TITLES[direction]} onClose={onClose}>
      {query.isLoading ? <LoadingState /> : query.isError ? (
        <ErrorState message="Não foi possível carregar as pessoas." onRetry={() => void query.refetch()} />
      ) : (
        <SheetScrollView contentContainerStyle={styles.people}>
          {query.data?.map(person => (
            <Pressable
              key={person.id}
              onPress={() => {
                onClose();
                router.push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } });
              }}
              accessibilityRole="button"
              style={pressedStyle(styles.person)}
            >
              <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={40} />
              <Text style={styles.personName} numberOfLines={1}>{person.name}</Text>
            </Pressable>
          ))}
        </SheetScrollView>
      )}
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl },
  number: { minHeight: 44, justifyContent: 'center' },
  label: { fontSize: 14, color: colors.zinc400 },
  value: { fontWeight: '700', color: colors.zinc300, fontVariant: ['tabular-nums'] },
  people: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56 },
  personName: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.foreground },
}));
