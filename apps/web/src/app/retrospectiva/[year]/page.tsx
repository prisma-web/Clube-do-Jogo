import type { Metadata } from 'next';
import { RetrospectiveEntry } from '../retrospective-entry';
import { retrospectiveMetadata, retrospectiveYear } from '../retrospective-metadata';

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  return retrospectiveMetadata(retrospectiveYear((await params).year));
}

export default async function RetrospectiveYearPage({ params }: { params: Promise<{ year: string }> }) {
  return <RetrospectiveEntry year={retrospectiveYear((await params).year)} />;
}
