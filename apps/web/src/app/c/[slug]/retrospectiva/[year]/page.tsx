import type { Metadata } from 'next';
import { RetrospectiveExperience } from '@/components/retrospective/retrospective-experience';
import { retrospectiveMetadata, retrospectiveYear } from '@/app/retrospectiva/retrospective-metadata';

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  return retrospectiveMetadata(retrospectiveYear((await params).year));
}

export default async function ClubRetrospectivePage({ params }: { params: Promise<{ year: string }> }) {
  const year = retrospectiveYear((await params).year);
  return <RetrospectiveExperience key={year} initialYear={year} />;
}
