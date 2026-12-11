import { View } from 'react-native';
import { Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { bounded, FEW_MAX } from '@/ui/bounded';

const six = [0, 1, 2, 3, 4, 5];

export function GotyNomineesSkeleton() {
  return (
    <View>
      <View className="flex-row gap-1.5">
        {bounded(six, FEW_MAX).map((index) => (
          <View key={index} className="flex-1">
            <Skeleton className="aspect-[3/4] w-full rounded-[6px]" />
          </View>
        ))}
      </View>
      <View className="mt-2 h-[1.125rem] items-center justify-center">
        <Skeleton className="h-3 w-1/2" />
      </View>
    </View>
  );
}

function HeroSkeleton() {
  return (
    <Card className="p-4">
      <View className="h-8 justify-center">
        <Skeleton className="h-7 w-3/4" />
      </View>
      <View className="mt-1 h-5 justify-center">
        <Skeleton className="h-3.5 w-4/5" />
      </View>
      <View className="mt-1 h-5 justify-center">
        <Skeleton className="h-3.5 w-2/5" />
      </View>
      <View className="mt-4">
        <GotyNomineesSkeleton />
      </View>
      <View className="mt-4 h-8 justify-center">
        <Skeleton className="h-7 w-1/2 rounded-full" />
      </View>
    </Card>
  );
}

function BolaoSkeleton() {
  return (
    <View className="gap-6">
      <Card className="p-4">
        <View className="h-[1.375rem] justify-center">
          <Skeleton className="h-4 w-2/5" />
        </View>
        <Skeleton className="mt-2.5 h-1.5 w-full rounded-full" />
        <View className="mt-2 h-5 justify-center">
          <Skeleton className="h-3.5 w-3/5" />
        </View>
        <Skeleton className="mt-4 h-11 w-full rounded-button" />
      </Card>
      <View>
        <View className="mb-1.5 min-h-6 justify-end px-4">
          <Skeleton className="h-3.5 w-28" />
        </View>
        <Card>
          {bounded(six, FEW_MAX).map((index) => (
            <View key={index} className={`flex-row items-center gap-3 px-4 ${index ? 'border-t-hairline border-separator' : ''}`}>
              <View className="my-1.5 w-10">
                <Skeleton className="aspect-[3/4] w-full rounded-[8px]" />
              </View>
              <View className="flex-1 gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3.5 w-2/5" />
              </View>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

function PersonalSkeleton() {
  return (
    <View className="gap-3">
      <View className="h-6 justify-center px-1">
        <Skeleton className="h-5 w-2/5" />
      </View>
      <Card className="flex-row items-center gap-4 p-4">
        <View className="w-28">
          <Skeleton className="aspect-[3/4] w-full" />
        </View>
        <View className="flex-1 gap-2">
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="mt-1 h-8 w-24 rounded-button" />
        </View>
      </Card>
      <View className="flex-row flex-wrap justify-between pt-2" style={{ rowGap: 20 }}>
        {six.slice(0, 4).map((index) => (
          <View key={index} style={{ width: '48%' }}>
            <Skeleton className="aspect-[3/4] w-full" />
            <View className="mt-2 h-4 justify-center">
              <Skeleton className="h-3 w-3/5" />
            </View>
            <View className="mt-0.5 h-[1.125rem] justify-center">
              <Skeleton className="h-3 w-2/5" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function GotySectionsSkeleton({ personal }: { personal: boolean }) {
  return (
    <View className="gap-5">
      <Skeleton className="h-11 w-full rounded-button" />
      {personal ? <PersonalSkeleton /> : <BolaoSkeleton />}
    </View>
  );
}

export function GotyPageSkeleton({ personal }: { personal: boolean }) {
  return (
    <View className="gap-5">
      <HeroSkeleton />
      <GotySectionsSkeleton personal={personal} />
    </View>
  );
}
