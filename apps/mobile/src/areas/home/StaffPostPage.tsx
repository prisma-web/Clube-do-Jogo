import { Linking, View } from 'react-native';
import { useStaffPost } from '@clube-do-jogo/client';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, Skeleton } from '@/ui/feedback';
import { Poster } from '@/ui/media';
import { Screen } from '@/ui/screen';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

function PostSkeleton() {
  return (
    <View accessibilityLabel="Carregando" className="gap-4">
      <Skeleton className="aspect-video w-full" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-40 w-full" />
    </View>
  );
}

export function StaffPostPage({ id }: { id: string }) {
  const query = useStaffPost(id);
  return (
    <Screen title="Novidade" back="/inicio" onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<PostSkeleton />} isEmpty={(post) => !post} empty={<EmptyState icon="newspaper" title="Esta novidade não está mais disponível" />}>
        {(post) =>
          post ? (
            <View className="gap-4">
              {post.cover_url ? <Poster src={post.cover_url} title={post.title} ratio={16 / 9} className="w-full" /> : null}
              <View>
                <Text accessibilityRole="header" display className="text-title1 text-label">
                  {post.title}
                </Text>
                {post.published_at ? <Text className="mt-1 text-subhead text-label-2">{dateFormat.format(new Date(post.published_at))}</Text> : null}
              </View>
              {post.body || post.summary ? <Text className="text-body text-label">{post.body || post.summary}</Text> : null}
              {post.link ? (
                <Button
                  variant="tinted"
                  icon={post.link.startsWith('/') ? undefined : 'arrow-up-right'}
                  title={post.link.startsWith('/') ? 'Abrir' : 'Abrir link'}
                  onPress={() => (post.link!.startsWith('/') ? go(post.link!) : void Linking.openURL(post.link!))}
                />
              ) : null}
            </View>
          ) : null
        }
      </QueryState>
    </Screen>
  );
}
