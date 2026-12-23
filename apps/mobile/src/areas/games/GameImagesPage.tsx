import { useWindowDimensions, View } from 'react-native';
import { useGame, useGameMugshots } from '@clube-do-jogo/client';
import { gameGalleryImages } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { EmptyState } from '@/ui/feedback';
import { catalogSource } from '@/ui/catalog-image';
import { imageUrl } from '@/platform/config';
import { galleryCard } from './GameSections';
import { resolvedImages, resolvedMugshots } from './images';
import { ImageViewer } from './ImageViewer';
import { notesPath } from './paths';
import { focusNoteLater, noteGallery, startNoteWith } from './note-start';

export type ImageSource = 'midia' | 'capa' | 'personagens' | 'anotacoes';

export function GameImagesPage({ gameId, source, initial }: { gameId: string; source: ImageSource; initial: number }) {
  const { userId } = useApp();
  const { width } = useWindowDimensions();
  const game = useGame(gameId).data;
  const mugshots = useGameMugshots(gameId, source === 'personagens').data;
  if (source === 'anotacoes') {
    const gallery = noteGallery(gameId);
    if (!gallery?.images.length) return <EmptyState icon="image-plus" title="Sem imagens" />;
    return (
      <ImageViewer
        images={gallery.images}
        title={game ? `anotações de ${game.title}` : 'anotações'}
        initial={initial}
        labelFor={(i) => gallery.captions[i] ?? 'Imagem da anotação'}
        action={{
          label: (i) => gallery.captions[i] ?? '',
          icon: 'notebook-pen',
          onSelect: (index) => {
            const noteId = gallery.noteIds[index];
            if (noteId) focusNoteLater(gameId, noteId);
            goBack(notesPath(gameId));
          },
        }}
      />
    );
  }
  if (!game) return <View className="flex-1" style={{ backgroundColor: '#000000' }} />;
  if (source === 'capa') {
    const cover = imageUrl(game.image_url);
    if (!cover) return <EmptyState icon="image-plus" title="Sem capa" />;
    return <ImageViewer images={[cover]} title={`Capa de ${game.title}`} labelFor={() => `Capa de ${game.title}`} />;
  }
  if (source === 'personagens') {
    const people = resolvedMugshots(mugshots);
    return <ImageViewer images={people.map((m) => m.image_url)} title={game.title} initial={initial} labelFor={(i) => people[i]?.name ?? game.title} />;
  }
  const images = resolvedImages(gameGalleryImages(game));
  return (
    <ImageViewer
      images={images}
      previews={images.map((url) => catalogSource(url, galleryCard(width, images.length).imageWidth))}
      title={game.title}
      initial={initial}
      labelFor={(i) => `Cena ${i + 1} de ${game.title}`}
      action={
        userId
          ? {
              label: 'Escrever sobre isto',
              icon: 'notebook-pen',
              onSelect: (index) => {
                const imageUrl = images[index];
                if (!imageUrl) return;
                startNoteWith(game.id, { imageUrl, scene: index + 1 });
                go(notesPath(game.id), { replace: true });
              },
            }
          : undefined
      }
    />
  );
}
