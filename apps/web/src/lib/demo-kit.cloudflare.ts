import type * as demo from "@clube-do-jogo/domain/demo";

const unavailable = () => {
  throw new Error("Demo data is not part of a Cloudflare build");
};

export const createDemoClubBadgeInput: typeof demo.createDemoClubBadgeInput = unavailable;
export const createDemoGotyState: typeof demo.createDemoGotyState = unavailable;
export const createDemoRetrospectiveInput: typeof demo.createDemoRetrospectiveInput = unavailable;
export const demoClosedCycle: typeof demo.demoClosedCycle = unavailable;
export const demoClosedCycles: typeof demo.demoClosedCycles = unavailable;
export const demoClubCycles: typeof demo.demoClubCycles = unavailable;
export const demoComments: typeof demo.demoComments = [];
export const demoCommentsFor: typeof demo.demoCommentsFor = unavailable;
export const demoGames: typeof demo.demoGames = [];
export const demoMonths: typeof demo.demoMonths = [];
export const demoProfiles: typeof demo.demoProfiles = [];
export const demoProgress: typeof demo.demoProgress = [];
export const demoRanking: typeof demo.demoRanking = unavailable;
export const searchGotyCuratedCatalog: typeof demo.searchGotyCuratedCatalog = unavailable;
