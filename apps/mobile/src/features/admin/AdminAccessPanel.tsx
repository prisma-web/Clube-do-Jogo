import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { appRoleLabels, type AppRole } from '@clube-do-jogo/domain';
import type { ClubAdminUser } from '@clube-do-jogo/data';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useAdminUsers, useModerateAdminMember, useSetAdminUserRole } from '@/state/admin-queries';
import { useApp } from '@/state/app-provider';
import { themedStyles, useThemeColors, radii, spacing, typography } from '@/theme';

export function AdminAccessPanel() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { userId, clubRole } = useApp();
  const usersQuery = useAdminUsers();
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<ClubAdminUser | null>(null);
  const [moderationTarget, setModerationTarget] = useState<{ user: ClubAdminUser; action: 'banned' | 'unban' } | null>(null);

  if (usersQuery.isLoading) return <LoadingState label="Carregando usuários…" />;
  if (usersQuery.isError) {
    return <ErrorState message={usersQuery.error.message} onRetry={() => void usersQuery.refetch()} />;
  }

  const users = usersQuery.data || [];
  const activeUsers = users.filter(user => user.status !== 'banned');
  const bannedUsers = users.filter(user => user.status === 'banned');
  const adminCount = activeUsers.filter(user => user.role === 'admin').length;
  // Club roles are the owner's call (manage_club_member); the owner's own role never changes here.
  const lockLabel = (user: ClubAdminUser) => user.clubRole === 'owner'
    ? 'Dono'
    : clubRole !== 'owner' ? 'Só o dono' : null;
  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR');
  const matchesSearch = (user: ClubAdminUser) => !normalizedSearch || `${user.name || ''} ${user.email || ''}`.toLocaleLowerCase('pt-BR').includes(normalizedSearch);
  const visibleUsers = activeUsers.filter(matchesSearch);
  const visibleBannedUsers = bannedUsers.filter(matchesSearch);
  const canBan = (user: ClubAdminUser) => user.id !== userId && user.clubRole !== 'owner' && (user.clubRole === 'member' || clubRole === 'owner');
  const canUnban = (user: ClubAdminUser) => clubRole === 'owner' || user.clubRole === 'member';

  return (
    <View style={styles.container}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Buscar por nome ou email"
        placeholderTextColor={colors.zinc600}
        style={styles.search}
        accessibilityLabel="Buscar usuário"
        testID="admin-user-search"
      />

      <View style={styles.summaryRow}>
        <Text style={styles.summaryText}>{activeUsers.length} membros ativos</Text>
        <Text style={styles.summaryText}>{adminCount} administradores</Text>
      </View>

      {visibleUsers.length === 0 ? (
        <EmptyState icon="people-outline" title="Nenhum usuário encontrado" />
      ) : (
        <View style={styles.list}>
          {visibleUsers.map(user => (
            <UserRow
              key={user.id}
              user={user}
              isSelf={user.id === userId}
              lockLabel={lockLabel(user)}
              onPress={() => setTarget(user)}
              onBan={canBan(user) ? () => setModerationTarget({ user, action: 'banned' }) : undefined}
            />
          ))}
        </View>
      )}

      <RoleChangeSheet
        key={target?.id || 'closed'}
        target={target}
        locked={Boolean(target && lockLabel(target))}
        onClose={() => setTarget(null)}
      />

      {visibleBannedUsers.length > 0 ? (
        <View style={styles.bannedSection}>
          <Text style={styles.bannedTitle}>Banidos</Text>
          <Text style={styles.bannedDescription}>Remover o banimento não devolve a pessoa ao clube: ela poderá entrar de novo com um convite.</Text>
          {visibleBannedUsers.map(user => (
            <BannedUserRow
              key={user.id}
              user={user}
              canUnban={canUnban(user)}
              onUnban={() => setModerationTarget({ user, action: 'unban' })}
            />
          ))}
        </View>
      ) : null}

      <MemberModerationSheet
        target={moderationTarget}
        onClose={() => setModerationTarget(null)}
      />
    </View>
  );
}

function roleLabel(user: ClubAdminUser): string {
  if (user.clubRole === 'owner') return 'Dono';
  return appRoleLabels[user.role === 'admin' ? 'admin' : 'member'];
}

function UserRow({ user, isSelf, lockLabel, onPress, onBan }: {
  user: ClubAdminUser;
  isSelf: boolean;
  lockLabel: string | null;
  onPress: () => void;
  onBan?: () => void;
}) {
  const styles = useStyles();
  const promote = user.role !== 'admin';
  const locked = Boolean(lockLabel);
  const label = lockLabel
    ? user.clubRole === 'owner'
      ? `${user.name || 'Membro'} é o dono do clube`
      : 'Somente o dono do clube altera cargos'
    : promote
      ? `Tornar ${user.name || 'membro'} administrador`
      : `Remover cargo de administrador de ${user.name || 'membro'}`;
  return (
    <View style={styles.userCard} testID={`admin-user-${user.id}`}>
      <Avatar uri={user.avatar_url} crop={user.avatar_crop} name={user.name} size={44} />
      <View style={styles.userInfo}>
        <View style={styles.userNameRow}>
          <Text style={styles.userName} numberOfLines={1}>{user.name || 'Membro'}</Text>
          {isSelf ? <Text style={styles.selfBadge}>Você</Text> : null}
        </View>
        <Text
          style={[styles.roleBadge, user.role === 'admin' ? styles.roleBadgeAdmin : styles.roleBadgeMember]}
          accessibilityLabel={`Cargo: ${roleLabel(user)}`}
          testID={`admin-user-badge-${user.id}`}
        >
          {roleLabel(user)}
        </Text>
        <Text style={styles.userEmail} numberOfLines={1}>{user.email || 'Sem email público'}</Text>
      </View>
      <View style={styles.rowActions}>
        <Pressable
          disabled={locked}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: locked }}
          testID={`admin-user-role-${user.id}`}
          style={[styles.roleButton, promote ? styles.roleButtonPromote : styles.roleButtonDemote, locked && styles.roleButtonDisabled]}
        >
          <Text style={[styles.roleButtonLabel, promote ? styles.roleButtonLabelPromote : styles.roleButtonLabelDemote]}>
            {lockLabel ?? (promote ? 'Tornar admin' : 'Remover admin')}
          </Text>
        </Pressable>
        {onBan ? (
          <Pressable
            onPress={onBan}
            accessibilityRole="button"
            accessibilityLabel={`Banir ${user.name || 'membro'}`}
            testID={`admin-user-ban-${user.id}`}
            style={styles.banButton}
          >
            <Text style={styles.banButtonLabel}>Banir</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function BannedUserRow({ user, canUnban, onUnban }: { user: ClubAdminUser; canUnban: boolean; onUnban: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.userCard} testID={`admin-banned-user-${user.id}`}>
      <Avatar uri={user.avatar_url} crop={user.avatar_crop} name={user.name} size={44} />
      <View style={styles.userInfo}>
        <Text style={styles.userName} numberOfLines={1}>{user.name || 'Membro'}</Text>
        <Text style={styles.userEmail}>Banido</Text>
      </View>
      {canUnban ? (
        <Pressable onPress={onUnban} accessibilityRole="button" accessibilityLabel={`Remover banimento de ${user.name || 'membro'}`} testID={`admin-user-unban-${user.id}`} style={styles.unbanButton}>
          <Text style={styles.unbanButtonLabel}>Remover banimento</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function RoleChangeSheet({ target, locked, onClose }: {
  target: ClubAdminUser | null;
  locked: boolean;
  onClose: () => void;
}) {
  const styles = useStyles();
  const setRole = useSetAdminUserRole();
  if (!target) return null;
  const nextRole: AppRole = target.role === 'admin' ? 'member' : 'admin';
  const guardedClose = () => {
    if (setRole.isPending) return;
    onClose();
  };

  return (
    <Sheet visible title={nextRole === 'admin' ? 'Conceder cargo de admin?' : 'Remover cargo de admin?'} onClose={guardedClose}>
      <View style={styles.sheetBody}>
        <View style={styles.sheetUserRow}>
          <Avatar uri={target.avatar_url} crop={target.avatar_crop} name={target.name} size={48} />
          <View style={styles.userInfo}>
            <Text style={styles.userName} numberOfLines={1}>{target.name || 'Membro'}</Text>
            <Text style={styles.userEmail} numberOfLines={1}>{target.email || 'Sem email público'}</Text>
          </View>
        </View>

        <Text style={styles.sheetDescription}>
          {nextRole === 'admin'
            ? 'Essa pessoa poderá definir os jogos e encerrar ciclos deste clube.'
            : 'Essa pessoa perderá acesso à administração deste clube.'}
        </Text>

        {locked ? (
          <Text style={styles.sheetError} accessibilityRole="alert">Somente o dono do clube altera cargos, e o cargo do dono não muda aqui.</Text>
        ) : setRole.isError ? (
          <Text style={styles.sheetError} accessibilityRole="alert">{setRole.error.message}</Text>
        ) : null}

        <View style={styles.sheetActions}>
          <Button label="Cancelar" variant="secondary" disabled={setRole.isPending} onPress={onClose} style={styles.sheetActionButton} />
          <Button
            label="Confirmar alteração"
            variant={nextRole === 'admin' ? 'primary' : 'danger'}
            loading={setRole.isPending}
            disabled={locked}
            accessibilityLabel="Confirmar alteração de cargo"
            style={styles.sheetActionButton}
            onPress={() => setRole.mutate({ targetUserId: target.id, role: nextRole }, {
              onSuccess: onClose,
            })}
          />
        </View>
      </View>
    </Sheet>
  );
}

function MemberModerationSheet({ target, onClose }: {
  target: { user: ClubAdminUser; action: 'banned' | 'unban' } | null;
  onClose: () => void;
}) {
  const styles = useStyles();
  const moderate = useModerateAdminMember();
  if (!target) return null;
  const unban = target.action === 'unban';
  const guardedClose = () => {
    if (!moderate.isPending) onClose();
  };
  return (
    <Sheet visible title={unban ? 'Remover banimento?' : 'Banir membro?'} onClose={guardedClose}>
      <View style={styles.sheetBody}>
        <View style={styles.sheetUserRow}>
          <Avatar uri={target.user.avatar_url} crop={target.user.avatar_crop} name={target.user.name} size={48} />
          <View style={styles.userInfo}><Text style={styles.userName}>{target.user.name || 'Membro'}</Text></View>
        </View>
        <Text style={styles.sheetDescription}>{unban
          ? 'A pessoa continuará removida e poderá voltar ao clube apenas por meio de um novo convite.'
          : 'Esta pessoa perderá o acesso ao clube e não poderá entrar novamente até que o banimento seja removido.'}</Text>
        {moderate.isError ? <Text style={styles.sheetError} accessibilityRole="alert">{moderate.error.message}</Text> : null}
        <View style={styles.sheetActions}>
          <Button label="Cancelar" variant="secondary" disabled={moderate.isPending} onPress={guardedClose} style={styles.sheetActionButton} />
          <Button
            label={unban ? 'Remover banimento' : 'Banir membro'}
            variant={unban ? 'primary' : 'danger'}
            loading={moderate.isPending}
            accessibilityLabel={unban ? 'Confirmar remoção de banimento' : 'Confirmar banimento'}
            style={styles.sheetActionButton}
            onPress={() => moderate.mutate({ targetUserId: target.user.id, action: target.action }, { onSuccess: onClose })}
          />
        </View>
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  container: { gap: spacing.md },
  search: {
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    paddingHorizontal: spacing.md,
    color: colors.foreground,
    fontSize: 14,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryText: { ...typography.tiny, color: colors.zinc500 },
  list: { gap: spacing.sm },
  bannedSection: { gap: spacing.sm, marginTop: spacing.md },
  bannedTitle: { ...typography.h3, color: colors.foreground },
  bannedDescription: { ...typography.tiny, color: colors.zinc500, textTransform: 'none', lineHeight: 16 },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.sm,
  },
  userInfo: { flex: 1, minWidth: 0, gap: 2 },
  userNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  userName: { ...typography.small, color: colors.foreground, fontWeight: '800', flexShrink: 1 },
  userEmail: { ...typography.tiny, color: colors.zinc500, textTransform: 'none' },
  selfBadge: { ...typography.tiny, color: colors.violet300 },
  roleBadge: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    fontSize: 9,
    fontWeight: '900',
    textTransform: 'none',
  },
  roleBadgeAdmin: { backgroundColor: 'rgba(139,92,246,0.12)', color: colors.violet300 },
  roleBadgeMember: { backgroundColor: 'rgba(255,255,255,0.05)', color: colors.zinc500 },
  roleButton: { height: 34, paddingHorizontal: spacing.sm, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  roleButtonPromote: { backgroundColor: 'rgba(139,92,246,0.15)' },
  roleButtonDemote: { backgroundColor: 'rgba(239,68,68,0.1)' },
  roleButtonDisabled: { backgroundColor: colors.surfaceSoft },
  roleButtonLabel: { fontSize: 10, fontWeight: '800' },
  roleButtonLabelPromote: { color: colors.violet300 },
  roleButtonLabelDemote: { color: colors.red300 },
  rowActions: { alignItems: 'flex-end', gap: spacing.xs },
  banButton: { paddingHorizontal: spacing.sm, paddingVertical: 3 },
  banButtonLabel: { ...typography.tiny, color: colors.red300 },
  unbanButton: { borderRadius: radii.md, backgroundColor: 'rgba(139,92,246,0.15)', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  unbanButtonLabel: { fontSize: 10, fontWeight: '800', color: colors.violet300 },
  sheetBody: { padding: spacing.lg, gap: spacing.lg },
  sheetUserRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  sheetDescription: { ...typography.small, color: colors.zinc400, lineHeight: 18 },
  sheetError: { ...typography.small, color: colors.red300 },
  sheetActions: { flexDirection: 'row', gap: spacing.sm },
  sheetActionButton: { flex: 1 },
}));
