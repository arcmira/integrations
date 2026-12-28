const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate,nameInTitle,commercialClass,needsMention,isActive,NO_CONDITIONS}=require('../dist/nodes/ArcmiraTrigger/conditions');
const c=(over)=>({...NO_CONDITIONS,...over});
const alert={id:'dlv_1',entity_id:'ent_1',mention_id:'men_1',video_id:'abcdefghijk',tracker:{entity_name:'Acme',entity_type:'organization'}};

test('names match as whole words, ignoring case and accents',()=>{
 assert.equal(nameInTitle('Acme','Why ACME raised'),true);
 assert.equal(nameInTitle('Acme','Acmegrid is new'),false);
 assert.equal(nameInTitle('Nubank','Entrevista com o fundador do nubank!'),true);
 assert.equal(nameInTitle('São Paulo FC','sao paulo fc venceu'),true);
 assert.equal(nameInTitle('C++','Learning C++ in 2026'),true);
 assert.equal(nameInTitle('','anything'),false);
});
test('commercial class: overlap decides, missing rows are unknown',()=>{
 assert.equal(commercialClass({id:'m',start_seconds:100,end_seconds:120,recommendations:{items:[{class:'sponsored',start_seconds:90,end_seconds:110}]}}),'sponsored');
 assert.equal(commercialClass({id:'m',start_seconds:100,end_seconds:120,recommendations:{items:[{class:'sponsored',start_seconds:500,end_seconds:530},{class:'organic',start_seconds:100}]}}),'organic');
 assert.equal(commercialClass({id:'m',start_seconds:0,recommendations:{items:[{class:'sponsored',start_seconds:500}]}}),'sponsored');
 assert.equal(commercialClass({id:'m',recommendations:{items:[]}}),'organic');
 assert.equal(commercialClass({id:'m'}),null);
 assert.equal(commercialClass(undefined),null);
});
test('which conditions need a mention read',()=>{
 assert.equal(needsMention(NO_CONDITIONS),false); assert.equal(isActive(NO_CONDITIONS),false);
 assert.equal(needsMention(c({sponsorEvent:'new_sponsor'})),false); assert.equal(isActive(c({sponsorEvent:'new_sponsor'})),true);
 for(const over of [{mentionKind:'organic'},{titleBlindspotOnly:true},{minViews:1},{speakerMatch:'appearance'},{sponsorEvent:'any_read'}]) assert.equal(needsMention(c(over)),true,JSON.stringify(over));
});
test('a fail always drops; an unknown follows whenUnknown',()=>{
 const m={id:'men_1',entity:{name:'Acme'},media:{title:'Acme day',view_count:null}};
 assert.equal(evaluate(alert,m,c({titleBlindspotOnly:true})).emit,false);
 assert.equal(evaluate(alert,m,c({minViews:5})).emit,false);
 assert.equal(evaluate(alert,m,c({minViews:5,whenUnknown:'pass'})).emit,true);
 assert.equal(evaluate(alert,m,c({minViews:5,titleBlindspotOnly:true,whenUnknown:'pass'})).emit,false);
});
test('the tracked name falls back to the alert tracker when the mention is missing',()=>{
 const v=evaluate(alert,undefined,c({titleBlindspotOnly:true,whenUnknown:'pass'}));
 assert.deepEqual(v.checks,{titleBlindspotOnly:'unknown'}); assert.equal(v.emit,true);
});
test('speaker match reads is_appearance',()=>{
 assert.equal(evaluate(alert,{id:'m',is_appearance:true},c({speakerMatch:'appearance'})).emit,true);
 assert.equal(evaluate(alert,{id:'m',is_appearance:true},c({speakerMatch:'mention'})).emit,false);
});
