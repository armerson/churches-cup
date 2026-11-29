import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import ts from 'typescript';
function load(file,deps={}) {const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Date,Intl,FormData,console:{error:()=>{}},process:{env:{NEXT_PUBLIC_SITE_URL:'https://events.ambassadorsfc.org'}},require:n=>deps[n]??{}});return exports;}
function setup({allowed=true,country='CZ',existing=null,supported=true,saveError=false,createError=null}={}) {
 const calls={created:[],links:[],saved:[],stripe:0};
 const query={select:()=>query,eq:()=>query,single:async()=>({data:{stripe_account_id:existing},error:null})};
 const persist={update:p=>{calls.saved.push(p);return persist;},eq:(key,id)=>{assert.equal(id,'office-cz');return persist;},select:()=>persist,single:async()=>({error:saveError?{code:'failure'}:null})};
 const stripe={accounts:{retrieve:async id=>{calls.stripe++;return {country:id?'CZ':'GB'};},create:async (p,o)=>{if(createError)throw createError;calls.created.push({p,o});return {id:'acct_cz'};}},countrySpecs:{retrieve:async c=>({id:c,supported_transfer_countries:supported?['GB','CZ','ES']:['GB']})},accountLinks:{create:async p=>{calls.links.push(p);return {url:'https://connect.stripe.com/setup'};}}};
 const api=load('lib/stripe-onboarding.ts',{'./office-settings':{canManageOffice:async()=>allowed,getOfficeSettings:async()=>({country,legalName:'Ambassadors Czechia'})},'./tournaments':{getOrgIdBySlug:async()=>'office-cz'},'./supabase/server':{createClient:async()=>({from:()=>query})},'./supabase/admin':{createAdminClient:()=>({from:()=>persist})},'./stripe':{getStripe:()=>stripe}});
 return {api,calls};
}
test('another office cannot create or retrieve a Stripe connection',async()=>{const {api,calls}=setup({allowed:false});assert((await api.getStripeOnboardingUrl('czechia')).error);assert.equal(calls.stripe,0);assert.equal(calls.created.length,0);});
test('office country, legal name, idempotency and server-derived account are used for hosted onboarding',async()=>{const {api,calls}=setup();assert.equal((await api.getStripeOnboardingUrl('czechia')).error,null);assert.equal(calls.created[0].p.country,'CZ');assert.equal(calls.created[0].p.business_profile.name,'Ambassadors Czechia');assert.equal(calls.created[0].p.controller.stripe_dashboard.type,'express');assert.equal(calls.created[0].o.idempotencyKey,'office-onboarding-office-cz');assert.equal(calls.saved[0].stripe_account_id,'acct_cz');assert.equal(calls.links[0].account,'acct_cz');assert.equal(calls.links[0].return_url,'https://events.ambassadorsfc.org/orgs/czechia/admin/stripe/return');});
test('unsupported countries do not create accounts; existing accounts are reused and country mismatches blocked',async()=>{let s=setup({supported:false});assert((await s.api.getStripeOnboardingUrl('czechia')).error);assert.equal(s.calls.created.length,0);s=setup({existing:'acct_existing'});assert.equal((await s.api.getStripeOnboardingUrl('czechia')).error,null);assert.equal(s.calls.created.length,0);assert.equal(s.calls.links[0].account,'acct_existing');s=setup({existing:'acct_existing',country:'ES'});assert((await s.api.getStripeOnboardingUrl('czechia')).error);assert.equal(s.calls.links.length,0);});
test('persistence errors never open onboarding for an unrecorded account',async()=>{const {api,calls}=setup({saveError:true});assert((await api.getStripeOnboardingUrl('czechia')).error);assert.equal(calls.links.length,0);});
test('recipient readiness requires transfers, payouts and no disabled reason',()=>{const {isStripeRecipientReady:f}=load('lib/stripe-readiness.ts');const ready={capabilities:{transfers:'active'},payouts_enabled:true,requirements:{}};assert(f(ready));assert(!f({...ready,payouts_enabled:false}));assert(!f({...ready,capabilities:{transfers:'pending'}}));assert(!f({...ready,requirements:{disabled_reason:'requirements.past_due'}}));});
test('a failed onboarding explains the real Stripe cause instead of blaming the country',async()=>{
 const cases=[
  [{type:'StripeInvalidRequestError',message:"You can only create new accounts if you've signed up for Connect, which you can learn how to do at https://stripe.com/docs/connect."},/Connect isn’t switched on/],
  [{type:'StripeInvalidRequestError',message:'Please review the responsibilities of managing losses for connected accounts at https://dashboard.stripe.com/settings/connect/platform-profile.'},/Platform profile/],
  [{type:'StripeAuthenticationError',message:'Invalid API Key provided'},/STRIPE_SECRET_KEY/],
  [{message:'STRIPE_SECRET_KEY is not set in this deployment.'},/STRIPE_SECRET_KEY in the deployment settings/],
  [{type:'StripeInvalidRequestError',message:'Something unexpected'},/Stripe could not start onboarding: Something unexpected/],
 ];
 for(const [err,expected] of cases){const {api,calls}=setup({createError:err});const r=await api.getStripeOnboardingUrl('czechia');assert.match(r.error,expected);assert.equal(r.url,null);assert.equal(calls.links.length,0);}
});
