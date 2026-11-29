\set ON_ERROR_STOP on
begin;
do $$ begin if current_database() not like '%test%' then raise exception 'Use a disposable test database'; end if; end $$;
insert into auth.users(id) values
 ('11000000-0000-0000-0000-000000000001'),('11000000-0000-0000-0000-000000000002'),('11000000-0000-0000-0000-000000000003');
insert into public.organisations(id,name,slug) values ('12000000-0000-0000-0000-000000000001','Test office','security-test-office');
insert into public.memberships(org_id,user_id,role) values ('12000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000001','org_admin');
insert into public.tournaments(id,org_id,name,slug,status,is_public) values ('13000000-0000-0000-0000-000000000001','12000000-0000-0000-0000-000000000001','Test cup','test-cup','registration_open',true);
insert into public.competitions(id,tournament_id,name,is_junior) values ('14000000-0000-0000-0000-000000000001','13000000-0000-0000-0000-000000000001','Junior',true);
insert into public.teams(id,name,created_by) values ('15000000-0000-0000-0000-000000000001','Test team','11000000-0000-0000-0000-000000000002');
insert into public.registrations(id,team_id,tournament_id,status) values ('16000000-0000-0000-0000-000000000001','15000000-0000-0000-0000-000000000001','13000000-0000-0000-0000-000000000001','confirmed');
insert into public.fixtures(id,tournament_id,competition_id,team1_registration_id) values ('17000000-0000-0000-0000-000000000001','13000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001','16000000-0000-0000-0000-000000000001');
insert into public.fixtures(id,tournament_id,competition_id,team1_registration_id) values ('17000000-0000-0000-0000-000000000002','13000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001','16000000-0000-0000-0000-000000000001');
insert into public.scores(fixture_id,score1,score2,status,scorers1) values ('17000000-0000-0000-0000-000000000001',2,0,'confirmed','["Alex One","Alex Two"]');
set local role anon;
do $$ declare names jsonb; begin
 if has_table_privilege('anon','private.scorer_redaction_key','SELECT') then raise exception 'Private scorer key readable'; end if;
 if has_column_privilege('anon','public.scores','scorers1','SELECT') then raise exception 'anon raw names readable'; end if;
 begin perform scorers1 from public.scores; raise exception 'Raw read unexpectedly worked'; exception when insufficient_privilege then null; end;
 if (select scorer_ids1->>0 = scorer_ids1->>1 from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[])) then raise exception 'Distinct scorer identities merged'; end if;
 select scorers1 into names from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[]);
 if names is distinct from '["Alex","Alex"]'::jsonb then raise exception 'Public redaction failed: %',names; end if;
end $$;
reset role;
set local request.jwt.claim.sub='11000000-0000-0000-0000-000000000003';
set local role authenticated;
do $$ declare names jsonb; begin
 if has_column_privilege('authenticated','public.scores','scorers1','SELECT') then raise exception 'authenticated raw names readable'; end if;
 select scorers1 into names from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[]);
 if names is distinct from '["Alex","Alex"]'::jsonb then raise exception 'Unrelated user redaction failed'; end if;
 update public.scores set scorers1='["Forged Name"]' where fixture_id='17000000-0000-0000-0000-000000000001';
 if found then raise exception 'Unrelated user rewrote score'; end if;
 if has_function_privilege('authenticated','public.filter_push_opt_outs(uuid[],text)','EXECUTE') then raise exception 'Preference oracle exposed'; end if;
 begin insert into public.organisation_settings(org_id,legal_name,country,currency,time_zone) values ('12000000-0000-0000-0000-000000000001','Forged office','CZ','CZK','Europe/Prague'); raise exception 'Forged office write worked'; exception when insufficient_privilege then null; end;
 insert into public.notification_preferences(user_id,tournament_updates) values ('11000000-0000-0000-0000-000000000003',false);
 begin insert into public.notification_preferences(user_id) values ('11000000-0000-0000-0000-000000000001'); raise exception 'Forged preferences worked'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local request.jwt.claim.sub='11000000-0000-0000-0000-000000000002';
set local role authenticated;
do $$ declare names jsonb; begin
 select scorers1 into names from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[]);
 if names is distinct from '["Alex One","Alex Two"]'::jsonb then raise exception 'Manager lost full edit names'; end if;
 insert into public.team_profiles(team_id,bio) values ('15000000-0000-0000-0000-000000000001','Test biography');
 insert into public.team_follows(team_id,user_id) values ('15000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002');
end $$;
reset role;
set local request.jwt.claim.sub='11000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$ declare names jsonb; begin
 select scorers1 into names from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[]);
 if names is distinct from '["Alex One","Alex Two"]'::jsonb then raise exception 'Organiser lost full edit names'; end if;
 update public.scores set score1=2, score2=0, scorers1='["Alex One","Alex Two"]', status='confirmed' where fixture_id='17000000-0000-0000-0000-000000000001';
 if not found then raise exception 'Organiser score update rejected'; end if;
 insert into public.scores(fixture_id,score1,score2,scorers1,status) values ('17000000-0000-0000-0000-000000000002',1,0,'["Alex One"]','confirmed');
 if not found then raise exception 'Organiser first score insert rejected'; end if;
 insert into public.organisation_settings(org_id,legal_name,country,currency,time_zone,default_language) values ('12000000-0000-0000-0000-000000000001','Ambassadors Czechia','CZ','CZK','Europe/Prague','cs');
end $$;
reset role;
update public.competitions set suppress_public_results=true where id='14000000-0000-0000-0000-000000000001';
set local request.jwt.claim.sub='';
set local role anon;
do $$ begin
 if exists(select 1 from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[])) then raise exception 'Suppressed scorers exposed'; end if;
 if public.get_follower_count('15000000-0000-0000-0000-000000000001') is distinct from 1 then raise exception 'Follower count unavailable'; end if;
end $$;
reset role;
update public.competitions set suppress_public_results=false where id='14000000-0000-0000-0000-000000000001';
update public.tournaments set status='draft' where id='13000000-0000-0000-0000-000000000001';
set local role anon;
do $$ begin if exists(select 1 from public.get_fixture_scorers(array['17000000-0000-0000-0000-000000000001']::uuid[])) then raise exception 'Draft names exposed'; end if; end $$;
reset role;
rollback;
\echo 'PASS: direct API names blocked, public/outsider redacted, manager/admin editing preserved; suppression/draft restrictions, office isolation, profiles/follows and preferences verified.'
