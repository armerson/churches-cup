import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/score-write.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:()=>({})});
const values={fixture_id:'f',score1:2,score2:0,scorers1:['Alex One','Alex Two'],scorers2:[],status:'confirmed'};
function setup({existing=false,duplicate=false,denied=false}={}){const calls=[];let mutation;const q={select:col=>{assert.equal(col,'fixture_id');return q;},eq:(col,id)=>{assert.equal(col,'fixture_id');assert.equal(id,'f');return q;},maybeSingle:async()=>({data:existing?{fixture_id:'f'}:null,error:denied?{code:'42501'}:null}),insert:p=>{assert.equal(p,values);calls.push('insert');mutation='insert';return q;},update:p=>{assert.equal(p,values);calls.push('update');mutation='update';return q;},single:async()=>({data:{fixture_id:'f'},error:mutation==='insert'&&duplicate?{code:'23505'}:null})};return {db:{from:table=>{assert.equal(table,'scores');return q;}},calls};}
test('organiser score saves read only a safe ID and preserve stored scorer payloads on insert/update',async()=>{for(const existing of [false,true]){const s=setup({existing});assert.equal((await exports.writeAdminScore(s.db,values)).error,null);assert.deepEqual(s.calls,[existing?'update':'insert']);}});
test('concurrent first result retries through an RLS update and read denial never writes',async()=>{let s=setup({duplicate:true});assert.equal((await exports.writeAdminScore(s.db,values)).error,null);assert.deepEqual(s.calls,['insert','update']);s=setup({denied:true});assert.equal((await exports.writeAdminScore(s.db,values)).error.code,'42501');assert.deepEqual(s.calls,[]);});
