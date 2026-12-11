import { useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { useBillingProducts, useClubPlan, useClubPurchases } from '@clube-do-jogo/client';
import { CLUB_PURCHASES_LIMIT, errorText, startPremiumCheckout, type ClubMembership } from '@clube-do-jogo/data';
import {
  canResumePurchase,
  clubPlanEndLabel,
  clubPlanUsage,
  formatCents,
  premiumOfferLabel,
  purchaseStatusLabels,
  purchaseStatusTones,
  purchaseTitle,
  themes,
  type ClubPurchase,
} from '@clube-do-jogo/domain';
import { formatNumericDay } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { getMobileApiTransport } from '@/platform';
import { Counts } from '@/ui/badges';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { DelayedSkeleton, Skeleton } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card, SectionHeader } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { bounded, FEW_MAX } from '@/ui/bounded';
import { SELLS_PREMIUM } from './pieces';

const TONE_TEXT = { warning: 'text-sys-orange', positive: 'text-sys-green', negative: 'text-sys-red' } as const;

function PlanSkeleton() {
  return (
    <Card className="p-4">
      <View className="h-[1.375rem] justify-center">
        <Skeleton className="h-4 w-2/5" />
      </View>
      <View className="mt-2 flex-row gap-5">
        {['w-16', 'w-40'].map((width) => (
          <View key={width} className={`h-[2.375rem] justify-between py-0.5 ${width}`}>
            <Skeleton className="h-4 w-10" />
            <Skeleton className="h-3 w-full" />
          </View>
        ))}
      </View>
      <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
    </Card>
  );
}

function ClubPlanPanel({ clubId }: { clubId: string }) {
  const { isDemo } = useApp();
  const query = useClubPlan(clubId);
  const plan = query.data;
  const loading = !plan && !query.error && !isDemo;
  return (
    <DelayedSkeleton loading={loading} fallback={<PlanSkeleton />}>
      {plan ? <PlanDetails plan={plan} /> : null}
    </DelayedSkeleton>
  );
}

function PlanDetails({ plan }: { plan: NonNullable<ReturnType<typeof useClubPlan>['data']> }) {
  const usage = clubPlanUsage(plan);
  const endLabel = clubPlanEndLabel(plan);
  return (
    <View className="gap-3">
      <Card className="p-4">
        <View className="flex-row items-baseline justify-between gap-3">
          <Text className="text-headline text-label">{plan.premium ? 'Clube premium' : 'Clube gratuito'}</Text>
          {endLabel ? <Text className="text-footnote text-label-2">{endLabel}</Text> : null}
        </View>
        <Counts
          className="mt-2"
          items={[
            { value: `${plan.members}/${plan.max_members}`, label: 'membros' },
            { value: plan.max_votes_per_member ?? 'Sem limite', label: 'jogos por pessoa na votação' },
          ]}
        />
        <View accessibilityRole="progressbar" accessibilityLabel="Vagas ocupadas" accessibilityValue={{ min: 0, max: plan.max_members, now: plan.members }} className="mt-3 h-1.5 overflow-hidden rounded-full bg-fill-2">
          <View className="h-full rounded-full bg-accent" style={{ width: `${usage * 100}%` }} />
        </View>
      </Card>
      {plan.in_grace && plan.grace_until ? (
        <Notice tone="warning" title="Período de tolerância">
          {SELLS_PREMIUM ? `Até ${formatNumericDay(plan.grace_until)}. Renove para manter os limites ampliados.` : `Até ${formatNumericDay(plan.grace_until)}.`}
        </Notice>
      ) : null}
      {plan.members > plan.max_members ? (
        <Notice tone="warning" title="Clube acima do limite">
          {SELLS_PREMIUM
            ? 'Ninguém será removido, mas novos convites não podem ser aceitos até liberar espaço ou renovar o premium.'
            : 'Ninguém será removido, mas novos convites não podem ser aceitos até liberar espaço.'}
        </Notice>
      ) : null}
    </View>
  );
}

function PurchaseHistory({ clubId, onResume }: { clubId: string; onResume?: (order: ClubPurchase) => void }) {
  const query = useClubPurchases(clubId);
  const orders = query.data;
  return (
    <View>
      <SectionHeader title="Suas compras neste clube" action={<IconButton icon="refresh-cw" label="Atualizar compras" size="sm" variant="plain" disabled={query.isFetching} onPress={() => void query.refetch()} />} />
      <Text className="text-footnote text-label-2">O retorno do checkout não concede benefícios. Aguarde a confirmação do pagamento.</Text>
      <View className="mt-3 min-h-11">
        {query.error ? (
          <Text accessibilityRole="alert" className="text-subhead text-label-2">
            Não foi possível consultar suas compras.
          </Text>
        ) : orders && !orders.length ? (
          <Text className="text-subhead text-label-2">Nenhuma compra registrada.</Text>
        ) : orders ? (
          <Card className="overflow-hidden">
            {bounded(orders, CLUB_PURCHASES_LIMIT).map((order, index) => {
              const tone = purchaseStatusTones[order.status];
              return (
                <View key={order.id} className={`px-4 py-3 ${index ? 'border-t-hairline border-separator' : ''}`}>
                  <View className="flex-row items-baseline justify-between gap-3">
                    <Text numberOfLines={1} className="min-w-0 shrink text-body text-label">
                      {purchaseTitle(order, themes.find((theme) => theme.id === order.theme_id)?.name)}
                    </Text>
                    <Text className="tabular text-body text-label-2">{formatCents(order.amount_cents)}</Text>
                  </View>
                  <View className="mt-1 flex-row flex-wrap items-center gap-x-3 gap-y-1">
                    <Text className={`text-subhead font-medium ${tone ? TONE_TEXT[tone] : 'text-label-2'}`}>{purchaseStatusLabels[order.status] || order.status}</Text>
                    <Text className="text-footnote text-label-2">{formatNumericDay(order.created_at)}</Text>
                  </View>
                  <Text selectable className="mt-1 text-caption text-label-3">
                    Pedido {order.id}
                  </Text>
                  {onResume && canResumePurchase(order) ? <Button variant="tinted" size="sm" className="mt-2 self-start" title="Retomar pagamento" onPress={() => onResume(order)} /> : null}
                </View>
              );
            })}
          </Card>
        ) : query.isLoading ? (
          <Skeleton className="h-11 w-full rounded-card" />
        ) : null}
      </View>
    </View>
  );
}

export function ShopPage({ club }: { club: ClubMembership }) {
  if (!SELLS_PREMIUM) return <ClubPlanScreen club={club} />;
  return <PremiumShop club={club} />;
}

function ClubPlanScreen({ club }: { club: ClubMembership }) {
  const plan = useClubPlan(club.id);
  return (
    <Screen title="Plano do clube" back={`/c/${club.slug}/configuracoes`} onRefresh={() => plan.refetch()}>
      <ClubPlanPanel clubId={club.id} />
    </Screen>
  );
}

function PremiumShop({ club }: { club: ClubMembership }) {
  const products = useBillingProducts(getMobileApiTransport());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const requests = useRef<Record<number, string>>({});
  const enabled = products.data?.enabled ?? null;
  const offers = products.data?.premium ?? null;

  async function checkout(months: number, requestId?: string) {
    setBusy(true);
    setMessage('');
    try {
      const data = await startPremiumCheckout(getMobileApiTransport(), { clubId: club.id, product: 'premium', months, requestId: requestId || (requests.current[months] ||= Crypto.randomUUID()) });
      await Linking.openURL(data.url);
    } catch (error) {
      setMessage(errorText(error, 'Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Premium do clube" back={`/c/${club.slug}/configuracoes`} onRefresh={() => products.refetch()}>
      <Text className="text-subhead text-label-2">{`O que você compra fica em ${club.name}, mesmo se você sair.`}</Text>
      <ClubPlanPanel clubId={club.id} />
      {enabled === false ? (
        <Notice tone="info" title="Compras ainda indisponíveis">
          Os pagamentos serão liberados depois do beta.
        </Notice>
      ) : null}
      {message ? <Notice tone="error">{message}</Notice> : null}
      <View>
        <SectionHeader title="Presentear o clube" />
        <Text className="text-subhead text-label-2">Até 50 membros e até 10 jogos por pessoa na votação. O período comprado soma ao premium existente.</Text>
        {offers === null ? (
          <View className="mt-3 min-h-11 flex-row gap-2">
            {products.isLoading ? [0, 1, 2].map((index) => <Skeleton key={index} className="h-11 w-24 rounded-button" />) : null}
          </View>
        ) : offers.length ? (
          <View className="mt-3 flex-row flex-wrap gap-2">
            {bounded(offers, FEW_MAX).map((offer) => (
              <Button key={offer.months} variant="tinted" disabled={busy || !enabled} title={premiumOfferLabel(offer)} onPress={() => void checkout(offer.months)} />
            ))}
          </View>
        ) : (
          <Text className="mt-2 text-subhead text-label-2">Preço em definição. Disponível após a configuração de pagamentos.</Text>
        )}
      </View>
      <PurchaseHistory
        clubId={club.id}
        onResume={(order) => {
          if (!busy && order.months) void checkout(order.months, order.id);
        }}
      />
    </Screen>
  );
}
