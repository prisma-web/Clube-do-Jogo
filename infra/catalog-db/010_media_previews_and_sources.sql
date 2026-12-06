BEGIN;

ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS preview_url text;

INSERT INTO source_policies(host,label,access_mode,commercial_status,normalized_storage,raw_storage,media_storage,attribution_required,policy_url,notes,reviewed_at,enabled) VALUES
 ('api.openverse.org','Openverse API','api','conditional',true,false,true,true,'https://docs.openverse.org/api/reference/index.html','Descoberta de mídia aberta; conferir a página de origem e a licença de cada item antes de publicar.','2026-09-08',true),
 ('openverse.org','Openverse','manual','conditional',true,false,true,true,'https://docs.openverse.org/_preview/4859/api/reference/made_with_ov.html','Índice de mídia CC/domínio público; metadados de licença não dispensam conferência na origem.','2026-09-08',true),
 ('www.supergiantgames.com','Supergiant Games','manual','conditional',true,false,false,true,'https://www.supergiantgames.com/games/hades/','Site e pacote de mídia oficiais; tratar cada ativo como needs_permission salvo licença explícita.','2026-09-08',true),
 ('www.celestegame.com','Celeste oficial','manual','conditional',true,false,false,true,'https://www.celestegame.com/','Site e presskit oficiais; conferir os termos do pacote antes de armazenar.','2026-09-08',true),
 ('www.minecraft.net','Minecraft oficial','manual','conditional',true,false,false,true,'https://www.minecraft.net/','Fonte oficial; presença pública não concede redistribuição automática de mídia.','2026-09-08',true),
 ('www.half-life.com','Half-Life oficial','manual','conditional',true,false,false,true,'https://www.half-life.com/','Fonte oficial; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('baldursgate3.game','Baldur''s Gate 3 oficial','manual','conditional',true,false,false,true,'https://baldursgate3.game/','Fonte oficial; aplicar a política de conteúdo do titular por ativo.','2026-09-08',true),
 ('www.bandainamcoent.com','Bandai Namco oficial','manual','conditional',true,false,false,true,'https://www.bandainamcoent.com/games/elden-ring','Fonte oficial de Elden Ring; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('zelda.nintendo.com','Zelda oficial','manual','conditional',true,false,false,true,'https://zelda.nintendo.com/','Fonte oficial; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('persona.atlus.com','Persona oficial','manual','conditional',true,false,false,true,'https://persona.atlus.com/p5r/','Fonte oficial; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('www.platinumgames.com','PlatinumGames oficial','manual','conditional',true,false,false,true,'https://www.platinumgames.com/works/nier-automata','Fonte oficial de NieR:Automata; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('www.playbalatro.com','Balatro oficial','manual','conditional',true,false,false,true,'https://www.playbalatro.com/','Fonte oficial; mídia permanece needs_permission sem licença específica.','2026-09-08',true),
 ('www.gamespress.com','Games Press','manual','conditional',false,false,false,true,'https://www.gamespress.com/en-GB/Site/TermsAndConditions','Descoberta de press assets; termos específicos do material prevalecem e o titular deve ser conferido.','2026-09-08',true)
ON CONFLICT(host) DO UPDATE SET label=EXCLUDED.label,access_mode=EXCLUDED.access_mode,commercial_status=EXCLUDED.commercial_status,normalized_storage=EXCLUDED.normalized_storage,raw_storage=EXCLUDED.raw_storage,media_storage=EXCLUDED.media_storage,attribution_required=EXCLUDED.attribution_required,policy_url=EXCLUDED.policy_url,notes=EXCLUDED.notes,reviewed_at=EXCLUDED.reviewed_at,enabled=EXCLUDED.enabled;

COMMIT;
