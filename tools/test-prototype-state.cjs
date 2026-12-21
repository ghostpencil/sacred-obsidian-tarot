// Offline JS state smoke tests with a minimal DOM adapter, not a rendering/browser test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'), elements=new Map();
class El {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.className='';this.textContent='';this.classList={add:()=>{},toggle:()=>false};this.attributes={}}
 set id(v){this._id=v;elements.set(v,this)} get id(){return this._id}
 append(...els){this.children.push(...els)} replaceChildren(...els){this.children=els}
 add(option){this.children.push(option);if(this.children.length===1)this.value=option.value}
 querySelectorAll(tag){return this.children.flatMap(e=>e instanceof El?[...(e.tagName===tag?[e]:[]),...e.querySelectorAll(tag)]:[])}
 setAttribute(k,v){this.attributes[k]=v} showModal(){this.open=true} close(){this.open=false}
}
const doc={getElementById:id=>{if(!elements.has(id))elements.set(id,new El());return elements.get(id)},createElement:t=>new El(t),createTextNode:t=>t,body:new El('body')};
Object.assign(doc.getElementById('layout'),{value:'four'});
Object.assign(doc.getElementById('mode'),{value:'prepared'});
for(const id of ['reversals','meanings','effects','sounds'])doc.getElementById(id).checked=true;
const context=vm.createContext({document:doc,window:{addEventListener:()=>{}},matchMedia:()=>({matches:false}),Option:class{constructor(name,value){this.name=name;this.value=value}},confirm:()=>true,console,Audio:class{play(){return Promise.resolve()} pause(){}},assert});
for(const f of ['deck-data.js','app.js'])vm.runInContext(fs.readFileSync(path.join(root,'prototype',f),'utf8'),context,{filename:f});
const run=s=>vm.runInContext(s,context);
run("begin(); assert.equal(session,null); assert.ok($('error').textContent.includes('different card'));");
run("['the-emperor','the-fool','the-psyker','the-saint'].forEach((id,i)=>$('pick-'+i).value=id); $('rev-1').checked=true; begin(); assert.equal(session.slots.length,4); assert.ok(session.slots.every(s=>!('cardId' in s)));");
run("reveal(0); reveal(0); assert.equal(session.slots.filter(s=>s.revealed).length,1); assert.equal(session.slots[0].cardId,'the-emperor'); reveal(1); assert.equal(session.slots[1].reversed,true); saveReading(); assert.ok(archived.includes('The Fool (Reversed)')); assert.ok(!archived.includes('The Psyker'));");
run("for(let i=0;i<4;i++)addClarifier(); assert.equal(session.slots.length,7); assert.equal(new Set(privateSlots.map(p=>p.cardId)).size,7); assert.ok(!('cardId' in session.slots[4])); endReading(); assert.equal(session,null); assert.equal(privateSlots.length,0);");
run("for(const [layout,labels] of Object.entries(layouts)){ $('layout').value=layout; $('mode').value='random'; begin(); assert.equal(session.slots.length,labels.length); assert.equal(new Set(privateSlots.map(p=>p.cardId)).size,labels.length); assert.ok(session.slots.every(s=>!('cardId' in s))); session.slots.forEach(s=>reveal(s.id)); assert.ok(session.slots.every(s=>s.revealed)); endReading(); }");
console.log('PASS: private preparation validation, concealment, idempotent reveal, reversal, unique clarifiers, revealed-only record, all spread sizes and no-repeat random draw (mocked DOM).');
