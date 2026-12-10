import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SvgXml } from 'react-native-svg';
import {
  cancelTotpEnrollment,
  confirmTotpEnrollment,
  listTotpFactors,
  normalizeTotpCode,
  removeTotpFactor,
  startTotpEnrollment,
  type DataSupabaseClient,
  type TotpEnrollment,
  type TotpFactorSummary,
} from '@clube-do-jogo/data';
import { removeFactorMessage, SECURITY_MESSAGES } from '@clube-do-jogo/domain';
import { Icon, Press, Text } from '@/ui/base';
import { Button, ButtonRow } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { ListRow, ListSection } from '@/ui/list';
import { confirm } from '@/ui/overlayStore';
import type { SecurityActions } from './perform';

function qrMarkup(dataUrl: string): string | null {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:image/svg+xml') || comma < 0) return null;
  const body = dataUrl.slice(comma + 1);
  try {
    return dataUrl.slice(0, comma).endsWith(';base64') ? atob(body) : decodeURIComponent(body);
  } catch {
    return body;
  }
}

function Enrollment({ db, totp, actions, onDone }: { db: DataSupabaseClient; totp: TotpEnrollment; actions: SecurityActions; onDone: () => void }) {
  const [code, setCode] = useState('');
  const { busy, perform, setMessage } = actions;
  const qr = qrMarkup(totp.qrCode);
  return (
    <View className="gap-4 rounded-card bg-surface-card p-4">
      <Text accessibilityRole="header" className="text-headline text-label">
        Novo autenticador
      </Text>
      <Text className="text-subhead text-label-2">Escaneie o QR code com o aplicativo autenticador. No celular, toque em “Abrir no aplicativo autenticador” ou copie a chave.</Text>
      {qr ? (
        <View accessibilityLabel="QR code para configurar o autenticador" className="self-center rounded-control p-2" style={{ backgroundColor: '#fff' }}>
          <SvgXml xml={qr} width={200} height={200} />
        </View>
      ) : null}
      <Press feedback="none" label="Abrir no aplicativo autenticador" onPress={() => void Linking.openURL(totp.uri).catch(() => setMessage(SECURITY_MESSAGES.keyCopyFailed))} className="min-h-11 items-center justify-center">
        <Text className="text-body font-medium text-accent-text">Abrir no aplicativo autenticador</Text>
      </Press>
      <View>
        <Text className="mb-1.5 px-1 text-footnote font-medium text-label-2">Chave de configuração</Text>
        <View className="flex-row items-center gap-2">
          <Text selectable className="min-w-0 flex-1 rounded-control bg-fill-3 px-3 py-2.5 font-mono text-subhead text-label">
            {totp.secret}
          </Text>
          <Button
            title="Copiar"
            icon="copy"
            variant="gray"
            size="sm"
            onPress={() =>
              void Clipboard.setStringAsync(totp.secret).then(
                (ok) => setMessage(ok ? SECURITY_MESSAGES.keyCopied : SECURITY_MESSAGES.keyCopyFailed),
                () => setMessage(SECURITY_MESSAGES.keyCopyFailed),
              )
            }
          />
        </View>
      </View>
      <TextField
        label="Código de seis dígitos"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        value={code}
        onChangeText={(value) => setCode(normalizeTotpCode(value))}
      />
      <ButtonRow>
        <Button title="Cancelar" variant="gray" grow={1} disabled={busy} onPress={() => void perform(() => cancelTotpEnrollment(db, totp.factorId), SECURITY_MESSAGES.totpCancelled).then((ok) => ok && onDone())} />
        <Button title="Ativar" grow={1} disabled={busy || code.length !== 6} onPress={() => void perform(() => confirmTotpEnrollment(db, totp.factorId, code), SECURITY_MESSAGES.totpActivated).then((ok) => ok && onDone())} />
      </ButtonRow>
    </View>
  );
}

export function TwoFactor({ db, actions }: { db: DataSupabaseClient | null; actions: SecurityActions }) {
  const { busy, setBusy, revision, setRevision, setMessage, perform } = actions;
  const [factors, setFactors] = useState<TotpFactorSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [totp, setTotp] = useState<TotpEnrollment | null>(null);

  useEffect(() => {
    if (!db) return;
    let active = true;
    listTotpFactors(db).then(
      (list) => {
        if (!active) return;
        setFactors(list);
        setLoaded(true);
      },
      () => {
        if (!active) return;
        setMessage(SECURITY_MESSAGES.factorsFailed);
        setLoaded(true);
      },
    );
    return () => {
      active = false;
    };
  }, [db, revision, setMessage]);

  async function start() {
    if (!db) return;
    setBusy(true);
    setMessage('');
    try {
      setTotp(await startTotpEnrollment(db));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : SECURITY_MESSAGES.failed);
    } finally {
      setRevision((value) => value + 1);
      setBusy(false);
    }
  }

  async function remove(factor: TotpFactorSummary) {
    if (!db) return;
    const yes = await confirm({ title: SECURITY_MESSAGES.removeFactorTitle, message: removeFactorMessage(factor.friendlyName), confirm: 'Remover', destructive: true });
    if (yes) await perform(() => removeTotpFactor(db, factor.id), SECURITY_MESSAGES.totpRemoved);
  }

  const hasVerified = factors.some((factor) => factor.verified);
  const canStart = !!db && loaded && !busy && !totp;
  return (
    <>
      <ListSection title="Verificação em duas etapas" footer={SECURITY_MESSAGES.twoFactorFooter}>
        {factors.map((factor) => (
          <ListRow
            key={factor.id}
            leading={<Icon name="shield-check" size={20} color="label-2" />}
            title={factor.friendlyName}
            subtitle={factor.verified ? 'Ativo' : 'Configuração pendente'}
            trailing={<Button title="Remover" variant="gray" size="sm" disabled={busy} onPress={() => void remove(factor)} />}
          />
        ))}
        <ListRow
          className={loaded || !db ? '' : 'opacity-0'}
          leading={<Icon name="shield-plus" size={20} color="accent-text" />}
          title={<Text className={canStart ? 'text-accent-text' : 'text-label-3'}>{hasVerified ? 'Adicionar outro autenticador' : 'Configurar autenticador'}</Text>}
          chevron={false}
          onPress={canStart ? () => void start() : undefined}
        />
      </ListSection>
      {totp && db ? <Enrollment db={db} totp={totp} actions={actions} onDone={() => setTotp(null)} /> : null}
    </>
  );
}
