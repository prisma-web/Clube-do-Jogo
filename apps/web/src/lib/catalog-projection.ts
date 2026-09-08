import {createAdminClient} from './supabase/admin';
import type {CatalogGame} from '@clube/catalog-contracts';
import type {Game} from './types';

export async function projectCatalogGames(games:CatalogGame[]):Promise<Game[]>{
 const admin=createAdminClient();
 if(!admin)throw new Error('Catalog projection unavailable');
 const results:Game[]=[];
 for(const game of games){
  const {data,error}=await admin.rpc('project_catalog_game',{payload:game});
  if(error?.code==='23505'){
   // A title collision cannot establish edition identity. Hold only this record for mapping.
   console.warn(JSON.stringify({event:'catalog_mapping_required',catalogId:game.id}));
   continue;
  }
  if(error)throw new Error('Catalog projection unavailable');
  results.push(data as Game);
 }
 return results;
}
