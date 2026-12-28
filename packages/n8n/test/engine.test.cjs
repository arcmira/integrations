const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),nock=require('nock');
const fs=require('node:fs'),os=require('node:os');
const engineHome=fs.mkdtempSync(path.join(os.tmpdir(),'arcmira-n8n-engine-'));
process.env.N8N_USER_FOLDER=engineHome;
test.after(()=>fs.rmSync(engineHome,{recursive:true,force:true}));
process.env.N8N_DIAGNOSTICS_ENABLED='false';
const {Workflow}=require('n8n-workflow');
const {RoutingNode,ExecuteContext}=require('n8n-core');
const {Arcmira}=require('../dist/nodes/Arcmira/Arcmira.node');
const {ArcmiraApi}=require('../dist/credentials/ArcmiraApi.credentials');
const credential=new ArcmiraApi(),fakeKey='arcmira-synthetic-engine-test',fakeToken='arcmira-synthetic-oauth-token';
const schema=require('./fixtures/responses.json');
const CLIENT='n8n-nodes-arcmira/0.3.0';
nock.disableNetConnect();

// One run of the node through n8n's real routing engine. The credentials helper records which
// credential type the engine chose, then signs the request as that credential would.
async function run(parameters,{typeVersion=1}={}){
 const type=new Arcmira(),chosen=[];
 const node={id:'test',name:'Arcmira',type:'n8n-nodes-arcmira.arcmira',typeVersion,position:[0,0],parameters,credentials:{arcmiraApi:{id:'k',name:'Key'},arcmiraOAuth2Api:{id:'o',name:'Sign-in'}}};
 const workflow=new Workflow({id:'arcmira-engine-test',nodes:[node],connections:{},active:false,nodeTypes:{getByNameAndVersion:()=>type,getKnownTypes:()=>({})},settings:{timezone:'UTC'}});
 const input=[{json:{}}],execution={data:{main:[input]},node,source:null},runData={resultData:{runData:{}},executionData:{contextData:{},nodeExecutionStack:[],waitingExecution:{}}};
 const additional={executionId:'test',variables:{},webhookWaitingBaseUrl:'http://localhost',formWaitingBaseUrl:'http://localhost',credentialsHelper:{getParentTypes:()=>[],preAuthentication:async()=>undefined,authenticate:async(data,name,options)=>{
  chosen.push(name);
  const Authorization=name==='arcmiraApi'
   ?workflow.expression.getParameterValue(credential.authenticate.properties.headers.Authorization,runData,0,0,node.name,input,'manual',{$credentials:data},execution,false)
   :'Bearer '+fakeToken;
  return {...options,headers:{...options.headers,Authorization}};
 }}};
 const context=new ExecuteContext(workflow,node,additional,'manual',runData,0,input,{main:[input]},execution,[]);
 const auth=parameters.authentication??(typeVersion===1?'apiKey':'oAuth2');
 const decrypted=auth==='apiKey'?{id:'k',name:'Key',data:{apiKey:fakeKey}}:{id:'o',name:'Sign-in',data:{}};
 const out=await new RoutingNode(context,type,decrypted).runNode();
 return {out,chosen};
}
function api(token='Bearer '+fakeKey){return nock('https://api.arcmira.com',{reqheaders:{authorization:token,'x-arcmira-client':CLIENT}})}
test.afterEach(()=>{const pending=nock.pendingMocks();nock.cleanAll();assert.deepEqual(pending,[])});

test('version 1: all search filters preserve timestamps and coverage, with the API key',async()=>{
 const response=structuredClone(schema.TranscriptSearchResponse.example); response.chunks[0].source='arcmira_premium';
 api().get('/v1/search').query({q:'battery technology',limit:5,channel_ids:'UCfixture',entity_ids:'ent_1',about:'ent_2',by:'ent_1',kind:'sponsored,organic',after:'2026-01-01',before:'2026-02-01',source:'arcmira_premium'}).reply(200,response);
 const {out,chosen}=await run({resource:'transcript',operation:'search',q:'battery technology',limit:5,options:{channelIds:'UCfixture',entityIds:'ent_1',about:'ent_2',by:'ent_1',kind:'sponsored,organic',after:'2026-01-01',before:'2026-02-01',source:'arcmira_premium'}});
 assert.deepEqual(out[0][0].json,response); assert.deepEqual(chosen,['arcmiraApi']);
});
test('version 2 defaults to sign-in and sends the passage kinds as one list',async()=>{
 const response=structuredClone(schema.TranscriptSearchResponse.example);
 api('Bearer '+fakeToken).get('/v1/search').query({q:'acme',limit:5,kind:'organic,sponsored',about:'ent_2'}).reply(200,response);
 const {out,chosen}=await run({resource:'transcript',operation:'search',q:'acme',limit:5,passageKind:['organic','sponsored'],options:{about:'ent_2'}},{typeVersion:2});
 assert.deepEqual(out[0][0].json,response); assert.deepEqual(chosen,['arcmiraOAuth2Api']);
});
test('version 2 with the API key; an empty passage kind sends no kind',async()=>{
 const response={...structuredClone(schema.TranscriptSearchResponse.example),chunks:[],returned:0};
 api().get('/v1/search').query({q:'acme',limit:5}).reply(200,response);
 const {chosen}=await run({authentication:'apiKey',resource:'transcript',operation:'search',q:'acme',limit:5,passageKind:[],options:{}},{typeVersion:2});
 assert.deepEqual(chosen,['arcmiraApi']);
});
test('entity resolution retains ambiguity',async()=>{
 const response={...structuredClone(schema.EntityResolveResponse.example),suggested:null,ask:{question:'Which Acme?',options:[{id:'ent_1',name:'Acme A',type:'organization',label:'Acme A'},{id:'ent_2',name:'Acme B',type:'organization',label:'Acme B'}]}};
 api().get('/v1/entities/resolve').query({q:'Acme',limit:8,type:'organization',context:'the startup bank'}).reply(200,response);
 const {out}=await run({resource:'entity',operation:'resolve',q:'Acme',limit:8,options:{type:'organization',context:'the startup bank'}});assert.deepEqual(out[0][0].json,response);
});
for(const [input,id] of [['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42','dQw4w9WgXcQ'],['https://youtu.be/dQw4w9WgXcQ','dQw4w9WgXcQ'],['https://www.youtube.com/shorts/dQw4w9WgXcQ','dQw4w9WgXcQ'],['dQw4w9WgXcQ','dQw4w9WgXcQ']])test(`transcript get reads ${input}`,async()=>{
 const response={state:'ready',video:{id,title:'Fixture',channel_id:null,channel_name:null,published_at:null,duration_seconds:600,watch_url:'https://www.youtube.com/watch?v='+id},quality:'captions',source:'creator_captions',language:'pt',base_language:'pt',languages:[],translation_languages:[],lines:[{start:1,end:2,text:'oi'}],rows_billed:1,as_of:null};
 api('Bearer '+fakeToken).get('/v1/transcripts/'+id).query({quality:'captions',language:'pt,en'}).reply(200,response);
 const {out}=await run({resource:'transcript',operation:'get',videoId:input,quality:'captions',transcriptOptions:{language:'pt,en'}},{typeVersion:2});
 assert.deepEqual(out[0][0].json,response);
});
test('channel sponsors keep the free slice and its access note',async()=>{
 const response={channel:{id:'ent_9',youtube_channel_id:'UCfixture00000000000000',name:'Fixture Show',page:null},sponsors:[{entity:{id:'ent_3',name:'Acme'},ad_reads:12,videos:9,first_seen:'2026-01-01T00:00:00Z',last_seen:'2026-11-20T00:00:00Z',sponsor_status:null,receipt:null}],meta:{min_ad_reads:3,count:1,total:7,ad_reads:40},access:{type:'permission_error',code:'feature_not_available',message:'Pro+ lists every sponsor.',gate:'plan'}};
 api().get('/v1/channels/UCfixture00000000000000/sponsors').reply(200,response);
 const {out}=await run({authentication:'apiKey',resource:'channel',operation:'listSponsors',channelId:' UCfixture00000000000000 ',sponsorOptions:{}},{typeVersion:2});
 assert.deepEqual(out[0][0].json,response);
});
test('monitor create sends delivery fields only when set, with an idempotency key',async()=>{
 const response={monitor:{id:'mon_1',name:'Rivals'}};
 api().matchHeader('idempotency-key','intent-1').post('/v1/monitors',{name:'Rivals',notify_emails:['a@example.com'],notify_frequency:'realtime'}).reply(201,response);
 const {out}=await run({authentication:'apiKey',resource:'monitor',operation:'create',name:' Rivals ',delivery:{notifyEmails:'a@example.com',notifyFrequency:'realtime'},idempotencyKey:'intent-1'},{typeVersion:2});
 assert.deepEqual(out[0][0].json,response);
});
test('follow entities posts ids and person match to the chosen monitor',async()=>{
 api().post('/v1/monitors/mon_1/entities',{entity_ids:['ent_1','ent_2'],person_match_mode:'appearances'}).reply(200,{attached:2});
 await run({authentication:'apiKey',resource:'monitor',operation:'followEntities',monitorId:'mon_1',entityIds:'ent_1, ent_2',personMatchMode:'appearances'},{typeVersion:2});
});
test('organic filter preset posts the filter grammar',async()=>{
 const filter={v:1,subject:{names:['ent_1']},rows:[{field:'show',op:'in',value:['UCfixture00000000000000']},{field:'kind',op:'in',value:['mention']},{field:'paid',op:'is',value:'organic'}]};
 api().post('/v1/monitors/mon_1/filters',{filter,name:'Organic Acme'}).reply(201,{tracker:{id:'trk_1',kind:'filter'}});
 await run({authentication:'apiKey',resource:'monitor',operation:'addFilter',monitorId:'mon_1',filterPreset:'organicMentions',filterEntityIds:'ent_1',filterShowIds:'UCfixture00000000000000',filterName:'Organic Acme'},{typeVersion:2});
});
test('new sponsor preset with no brands watches every brand on the shows',async()=>{
 const filter={v:1,subject:{types:['organization','product']},rows:[{field:'show',op:'in',value:['UCa0000000000000000000000','UCb0000000000000000000000']},{field:'kind',op:'in',value:['ad_read']},{field:'episode_count',op:'eq',value:1,across:'show'}]};
 api().post('/v1/monitors/mon_1/filters',{filter}).reply(201,{tracker:{id:'trk_2',kind:'filter'}});
 await run({authentication:'apiKey',resource:'monitor',operation:'addFilter',monitorId:'mon_1',filterPreset:'newSponsorOnShows',filterEntityIds:'',filterShowIds:'UCa0000000000000000000000,UCb0000000000000000000000'},{typeVersion:2});
});
test('custom filter JSON that does not parse is a node error before any request',async()=>{
 await assert.rejects(run({authentication:'apiKey',resource:'monitor',operation:'addFilter',monitorId:'mon_1',filterPreset:'custom',filterJson:'{nope'},{typeVersion:2}),/Filter JSON is not valid JSON/);
});
test('monitor alerts read with a limit',async()=>{
 api().get('/v1/monitors/mon_1/alerts').query({limit:10}).reply(200,{alerts:[],has_more:false,next_cursor:null});
 await run({authentication:'apiKey',resource:'monitor',operation:'listAlerts',monitorId:'mon_1',alertLimit:10},{typeVersion:2});
});
for(const [status,code] of [[403,'filter_requires_paid'],[402,'quota_exceeded'],[429,'rate_limited']])test(`HTTP ${status} stays an error; no caption fallback`,async()=>{
 api().get('/v1/search').query({q:'battery technology',limit:5,source:'arcmira_premium'}).reply(status,{error:{code,message:'Synthetic refusal',unlock:{url:'https://arcmira.com/pricing'}}});
 await assert.rejects(run({resource:'transcript',operation:'search',q:'battery technology',limit:5,options:{source:'arcmira_premium'}}),error=>{assert.equal(error.name,'NodeApiError');const serialized=JSON.stringify(error);assert.ok(serialized.includes(code));assert.ok(!serialized.includes(fakeKey),'Credential must not appear in serialized error');return true});
});
test('redirect is not followed',async()=>{
 let redirected=false; nock('https://example.invalid').get('/secret').optionally().reply(()=>{redirected=true;return [200,{unexpected:true}]});
 api().get('/v1/search').query({q:'battery technology',limit:5}).reply(302,'',{Location:'https://example.invalid/secret'});
 await assert.rejects(run({resource:'transcript',operation:'search',q:'battery technology',limit:5,options:{}})); assert.equal(redirected,false);
});
