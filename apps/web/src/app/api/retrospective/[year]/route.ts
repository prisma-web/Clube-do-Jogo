import { LEGACY_CLUB_ID, RetrospectiveDataClient } from '@clube-do-jogo/data';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { contractJson } from '@/lib/api-route';
import { createAdminClient } from '@/lib/supabase/admin';

const json = contractJson<'retrospectivePublic'>();

const MIN_YEAR = 2020;
const MAX_YEAR = 2100;
const PUBLIC_CACHE = 'public, s-maxage=120, stale-while-revalidate=600';

function parseYear(value: string): number | null {
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= MIN_YEAR && year <= MAX_YEAR ? year : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  const year = parseYear((await params).year);
  if (year === null) return json({ error: 'Ano inválido.' }, { status: 400 });

  const availability = getRetrospectiveAvailability();
  if (!availability.active) {
    return json({ error: `A retrospectiva ficou disponível até ${availability.endsLabel} e foi encerrada.` }, { status: 410 });
  }

  const isDemo = !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const admin = isDemo ? null : createAdminClient();
  if (!isDemo && !admin) return json({ error: 'Retrospectiva pública indisponível neste ambiente.' }, { status: 503 });

  try {
    const data = await new RetrospectiveDataClient(admin, null, LEGACY_CLUB_ID).readYear({ userId: null, year, isDemo });
    return json(data, { headers: { 'Cache-Control': PUBLIC_CACHE } });
  } catch (error) {
    console.error('Erro ao carregar a retrospectiva pública:', error);
    return json({ error: 'Não foi possível carregar a retrospectiva.' }, { status: 500 });
  }
}
