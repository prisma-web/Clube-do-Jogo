import type { Metadata } from 'next';
import { ClubRedirect } from '@/app/jogo-do-mes/club-redirect';
import { retrospectiveMetadata, retrospectiveYear } from '../retrospective-metadata';

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  return retrospectiveMetadata(retrospectiveYear((await params).year));
}

export default async function RetrospectiveYearPage({ params }: { params: Promise<{ year: string }> }) {
  return <ClubRedirect to={`retrospectiva/${retrospectiveYear((await params).year)}`} />;
}
