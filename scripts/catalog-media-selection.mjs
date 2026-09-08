// Pilot-specific adapters, not a claim that filename matching proves media identity.
export function selectImages(candidates, id) {
  const seen = new Set();
  return candidates.map(candidate => {
    const url = new URL(candidate.url);
    const path = url.pathname;
    let role = candidate.role;
    if (id === 'Q59756366' && /\/hades_(?:09-dec-2019|Aug19|Aug2019)_\d+\./i.test(path)) role = 'screenshot_candidate';
    if (id === 'Q193581' && /\/halflife2_\d+\.jpg$/.test(path)) role = 'screenshot_candidate';
    if (id === 'Q21078985' && /(?:NieR_XboxOne_\d|_SS_)/i.test(path)) role = 'screenshot_candidate';
    if (id === 'Q59756366' && role === 'cover_candidate') url.searchParams.set('w','640');
    return {...candidate, role, url:url.href};
  }).filter(candidate => {
    const url = new URL(candidate.url);
    if (id === 'Q28451532' && /\/screenshots\/p\d+\.png$/.test(url.pathname)) return false;
    const key = url.hostname === 'images.ctfassets.net' ? `${url.origin}${url.pathname}` : url.href;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a,b)=>Number(b.role!=='unclassified')-Number(a.role!=='unclassified')).slice(0,6);
}
