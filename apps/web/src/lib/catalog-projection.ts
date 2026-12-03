import type { Json } from "@clube-do-jogo/data";
import {createAdminClient} from './supabase/admin';
import type {CatalogGame} from '@clube/catalog-contracts';
import type {Game} from './types';

export async function projectCatalogGames(games:CatalogGame[]):Promise<Game[]>{
 const admin=createAdminClient();
 if(!admin)throw new Error('Catalog projection unavailable');
 const results:Game[]=[];
 for(const game of games){
  const {data,error}=await admin.rpc('project_catalog_game',{payload:game as unknown as Json});
  if(error?.code==='23505'){
   console.warn(JSON.stringify({event:'catalog_mapping_required',catalogId:game.id}));
   continue;
  }
  if(error)throw new Error('Catalog projection unavailable');
  results.push(data as Game);
 }
 return results;
}
