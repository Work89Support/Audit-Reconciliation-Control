import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const app=fs.readFileSync('app.js','utf8');
const loader=app.slice(app.indexOf('async function loadDailyCompanySummary('),app.indexOf('\nfunction dailyCompanyData('));
const date='2026-12-21';
const batch={id:'synthetic-mail',company:'MR9',business_date:date,source_files:Array.from({length:8},(_,i)=>({id:'synthetic-file-'+i,company:'MR9',kind:i?'pm_statement':'bo_main',parsed:true,excluded:false,reference_company:'MR9',reference_date:date}))};
const sourceSnapshot=JSON.stringify(batch);
const run={company:'MR9',business_date:date,run_id:'synthetic-run',matched:815,stm_count:815,bo_count:818,exception_count:3,status:'completed'};
const other={...run,company:'MC8',run_id:'other-run',matched:755};
const calls=[];let failFiles=false,pauseFiles=null;
const state={dailySummary:{date,company:'MR9'},route:'daily-summary',role:'admin'};
const dailyCompanyState={date:'',company:'',batches:null,requestId:0,loading:false};
const read=(name,value)=>async query=>{calls.push({name,query});return structuredClone(value);};
const Sb={
 batches:async query=>{calls.push({name:'batches',query});assert.notEqual(query.company,undefined,'Never load all company files for a selected summary');
  if(pauseFiles)await pauseFiles;
  if(failFiles)throw Error('synthetic file read timeout');
  return query.company==='MR9'?[structuredClone(batch)]:[];},
 quality:read('quality',[run,other]),operations:read('operations',[run,other]),dailyChecklist:read('dailyChecklist',[run,other]),
 currentCaseCounts:read('currentCaseCounts',[{company:'MR9',business_date:date,total_count:3,open_count:3,resolved_count:0}]),
 boFirstCoverage:read('boFirstCoverage',[{company:'MR9',business_date:date,complete:true}]),
 currentExceptionsSummary:read('currentExceptionsSummary',Array.from({length:3},(_,i)=>({id:'synthetic-case-'+i,company:'MR9',business_date:date,status:'open'}))),
 damages:read('damages',[]),matchedEvidence:read('matchedEvidence',{summary:{match_evidence:[]}}),listAccountRechecks:read('listAccountRechecks',[]),
};
const ctx=vm.createContext({state,dailyCompanyState,Sb,visibleDate:x=>x,PROD_TODAY:'2026-12-22',VISIBLE_DATE_FROM:'2026-08-30',VISIBLE_DATE_TO:'2026-12-22',companyMaster:()=>[{code:'MR9'}],render(){},Date,
 informationalAuditRows:()=>[],matchedStaleAuditCount:()=>0,actionableAuditRows:x=>x,mapLiveException:x=>x});
vm.runInContext(loader+'\nthis.load=loadDailyCompanySummary;',ctx);
await ctx.load();
assert.equal(dailyCompanyState.batches[0].source_files.length,8);
assert.equal(dailyCompanyState.quality.length,2,'Overview keeps every company result');
assert.equal(dailyCompanyState.quality[0].matched,815);assert.equal(dailyCompanyState.exceptions.length,3);
assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c.name==='batches').query)),{from:date,to:date,company:'MR9',force:false});
assert.equal(calls.find(c=>c.name==='quality').query.company,undefined,'Only file detail is narrowed');
const n=calls.filter(c=>c.name==='batches').length;await ctx.load();assert.equal(calls.filter(c=>c.name==='batches').length,n,'Unforced duplicate read is not repeated');
await ctx.load(true);assert.equal(calls.filter(c=>c.name==='batches').at(-1).query.force,true,'Refresh reaches file snapshot transport');
failFiles=true;await ctx.load(true);
assert.equal(dailyCompanyState.batches[0].source_files.length,8,'Failed refresh preserves same-scope verified list');
assert.match(dailyCompanyState.coreError,/รายการไฟล์/);assert.equal(dailyCompanyState.quality[0].matched,815);assert.equal(dailyCompanyState.exceptions.length,3);
state.dailySummary.company='MC8';await ctx.load(true);assert.equal(dailyCompanyState.batches.length,0,'MR9 files never leak into another company after a failed read');
failFiles=false;state.dailySummary.company='MR9';
let release;pauseFiles=new Promise(r=>{release=r;});const old=ctx.load(true);await Promise.resolve();
pauseFiles=null;state.dailySummary.company='MC8';await ctx.load(true);release();await old;
assert.equal(dailyCompanyState.company,'MC8');assert.equal(dailyCompanyState.batches.length,0,'Late MR9 response cannot overwrite another selection');
assert.equal(JSON.stringify(batch),sourceSnapshot,'Original metadata is unchanged');
assert(calls.every(c=>Object.hasOwn(Sb,c.name)),'Only named read methods run');
assert.doesNotMatch(loader,/Sb\.(?:post|patch|run|claim|queue|accept|confirm|markParsed|setAuditRunHold)\s*\(/,'No reconciliation or case mutation');
console.log('PASS daily summary scoped file reads: 8 MR9 files, fresh forced read, retained list on failure, all-company result overview, race isolation and unchanged 815 matches/3 cases; read-only mocks');
