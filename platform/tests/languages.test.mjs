import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import ts from 'typescript';
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/languages.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
const {translate,languageFromHeader,isLanguage}=exports;
const root=new URL('../src/',import.meta.url);
const dictionaries=Object.fromEntries(['es','sq','cs','fr'].map(l=>[l,JSON.parse(readFileSync(new URL('lib/messages/'+l+'.json',root),'utf8'))]));
function files(url){return readdirSync(url,{withFileTypes:true}).flatMap(d=>d.isDirectory()?files(new URL(d.name+'/',url)):d.name.endsWith('.tsx')?[new URL(d.name,url)]:[]);}
const extracted=new Set();
for(const file of files(root)) {const ast=ts.createSourceFile(file.pathname,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);function visit(n){if(ts.isJsxElement(n)&&n.openingElement.tagName.getText(ast)==='Text'){for(const child of n.children)if(ts.isJsxExpression(child)&&child.expression&&ts.isStringLiteral(child.expression))extracted.add(child.expression.text.trim().replace(/\s+/g,' '));}if(ts.isCallExpression(n)&&n.expression.getText(ast)==='t'&&n.arguments[0]&&ts.isStringLiteral(n.arguments[0]))extracted.add(n.arguments[0].text.trim());if(ts.isPropertyAssignment(n)&&n.name.getText(ast)==='error'&&ts.isStringLiteral(n.initializer))extracted.add(n.initializer.text);ts.forEachChild(n,visit);}visit(ast);}
const placeholders=s=>[...s.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort();
test('all interface Text keys and translated attributes exist in Spanish, Albanian, Czech and French with matching placeholders',()=>{for(const [lang,d]of Object.entries(dictionaries)){for(const key of extracted)assert(key in d,lang+' missing '+key);for(const [key,value]of Object.entries(d)){assert.deepEqual(placeholders(value),placeholders(key),lang+' placeholders '+key);assert(!value.includes('&rsquo;'));}}});
test('browser language negotiation respects regional tags, quality and unsupported preferences',()=>{assert.equal(languageFromHeader('de;q=1,cs-CZ;q=0.9,es;q=0.8'),'cs');assert.equal(languageFromHeader('fr-FR,fr;q=0.9,en;q=0.8'),'fr');assert.equal(languageFromHeader('sq-AL,en;q=0.9'),'sq');assert.equal(languageFromHeader('es;q=0,en;q=0.1'),'en');assert.equal(languageFromHeader('de,it'),'en');assert(!isLanguage('__proto__'));});
test('translated interpolation preserves user text, numeric zero and inline spacing',()=>{assert.equal(translate(dictionaries.es,' Group {0} ',['Ambassadors <FC>']),' Grupo Ambassadors <FC> ');assert.equal(translate({'{0} goals':'{0} goles'},'{0} goals',[0]),'0 goles');assert.equal(translate({},'Unknown user content'),'Unknown user content');});
