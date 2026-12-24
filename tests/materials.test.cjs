const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const xlsx = require("xlsx");
const dm = {};
const source = fs.readFileSync(require.resolve("../src/components/materials/dm.ts"), "utf8");
new Function("exports", "require", ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
}).outputText)(dm, require);

const stock = {};
const reelTools = {};
new Function("exports", "require", ts.transpileModule(fs.readFileSync(require.resolve("../src/components/materials/reels.ts"),"utf8"), {
  compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS}
}).outputText)(reelTools,id=>id==="./dm"?dm:require(id));
test("same DTR preserves each line and reel, VT follows latest rollout",()=>{
  const items=[100,120].map(qty=>({code:"DTR1",unit:"m",qty}));
  const events=items.map(({qty},idx)=>({kind:"receive",idx,qty,depot:"À répartir"}));
  const read=()=>dm.lines({items,events}).flatMap(reelTools.reels);
  assert.equal(read().length,0);
  const first={idx:0,reel:"A",depot:"MITA"};
  events.push({...first,kind:"split",qty:100},{...first,idx:1,reel:"B",kind:"split",qty:120},{...first,kind:"field",qty:40});
  for(const category of reelTools.controls)events.push({...first,kind:"reel_test",category,result:"Conforme"});
  assert.deepEqual(read().map(r=>[r.left,r.status]),[[60,"VT conforme"],[120,"En stock"]]);
  events.push({...first,kind:"field",qty:60});
  assert.equal(read()[0].status,"VT à faire");
  assert.equal(read()[0].left,0);
});
const stockSource = fs.readFileSync(require.resolve("../src/components/materials/stock.ts"), "utf8");
new Function("exports", "require", ts.transpileModule(stockSource, {
  compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS}
}).outputText)(stock, id=>id==="./dm"?dm:require(id));

const mapTools={}
new Function("exports","require",ts.transpileModule(fs.readFileSync(require.resolve("../src/components/materials/planMap.ts"),"utf8"),{
 compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
}).outputText)(mapTools,id=>id==="./dm"?dm:require(id))
test("plan edits preserve marker history and separate code colors from coordinates",()=>{
 const original={kind:"identify",path:"A",marker:"S1",zone:"Casa",color:"#00ff00",x:25,y:40}
 const row={item:{code:"dtr1"},moves:[original]}
 const read=()=>mapTools.currentPin(row,"A","Casa","S1")
 row.moves.push({...original,kind:"pin",x:36})
 row.moves.push({...original,kind:"pin",color:"#456789",paletteAction:"apply"})
 assert.equal(read().x,36)
 assert.equal(mapTools.palette([row],"A").get("DTR1"),"#456789")
 assert.equal(mapTools.palette([row],"B").size,0)
 row.moves.push({...original,kind:"pin",paletteAction:"clear"})
 assert.equal(mapTools.palette([row],"A").size,0)
 assert.equal(read().color,original.color)
 row.moves.push({...original,kind:"pin",removed:true})
 assert.equal(read(),undefined)
 row.moves.push({...original,kind:"pin",path:"B"})
 assert.equal(read(),undefined)
 row.moves.push({...original,kind:"pin",x:56})
 assert.equal(read().x,56)
})
test("HD zoom renders the visible PDF crop within a bounded pixel budget",()=>{
 const crop=mapTools.visibleArea(24000,17500,4500,5200,1200,800,2)
 assert.deepEqual(crop,{x:4404,y:5104,w:1392,h:992,scale:2})
 const edge=mapTools.visibleArea(24000,17500,18000,15000,6000,2500,3)
 assert.equal(edge.x+edge.w,24000)
 assert.equal(edge.y+edge.h,17500)
 assert.ok(edge.w*edge.h*edge.scale**2<=16000001)
})

test("global totals separate units, partial receipts, reservations and latest VT",()=>{
 const rows=dm.lines({items:[{name:"Signal",code:"DTR1",qty:7,unit:"u"},{name:"Cable",code:"DTR2",qty:60,unit:"m"}],events:[
 {kind:"ship",qty:6},{kind:"receive",qty:5},{kind:"reserve",qty:1,ticket:"A"},{kind:"field",qty:2},{kind:"install",marker:"S1"},{kind:"vt",marker:"S1",result:"Réserve"},{kind:"vt",marker:"S1",result:"Conforme"}
 ].map(e=>({...e,zone:"Casa",idx:0,depot:"MITA"}))})
 rows.push(...dm.lines({items:[{name:"Signal",code:"dtr1",qty:3,unit:"u"}],events:[]}))
 const [pieces,metres]=stock.byUnit(rows).map(stock.balance)
 assert.equal(metres.requested,60)
 assert.deepEqual(pieces,{requested:10,received:5,waiting:5,transit:1,pending:4,mita:3,mansouriah:0,free:2,reserved:1,unsplit:0,site:2,remaining:1,installed:1,unchecked:0,passed:1,flagged:0,surplus:0})
})

test("three pieces across two sites and one depot are counted once after VT",()=>{
 const [r]=dm.lines({items:[{code:"DTR1",name:"Signal",qty:3,unit:"u"}],events:[
 {kind:"receive",depot:"MITA",qty:3},
 {kind:"field",depot:"MITA",zone:"Triangle",qty:1},
 {kind:"field",depot:"MITA",zone:"Casa Port",qty:1},
 ...["assign","install","vt"].map(kind=>({kind,zone:"Triangle",marker:"S1",result:"Conforme"}))
 ].map(e=>({...e,idx:0}))})
 const p=stock.positions(r,id=>id)
 assert.deepEqual(p.map(v=>[v.place,v.qty,v.marker]),[["MITA",1,""],["Triangle",1,"S1"],["Casa Port",1,""]])
 assert.equal(p[1].state,"VT · Conforme")
 assert.equal(p[2].state,"Sur site · sans repère")
})

test("plan reservations lock availability until pickup and stay tied to their own marker",()=>{
 const items=[{code:"DTR",name:"Signal + Cilleton",qty:5,unit:"u"}]
 const events=[{kind:"receive",qty:3},{kind:"reserve",needId:"primary",ticket:"r1",marker:"S1",qty:1}]
 const read=()=>dm.lines({items,events:events.map(e=>({...e,idx:0,zone:"Casa",depot:"MITA"}))})[0]
 assert.deepEqual(read().free,[2,0])
 assert.deepEqual(read().stock,[3,0])
 assert.equal(read().item.name,"Signal + Œilleton")
 events.push({kind:"field",ticket:"r1",qty:1,marker:"S1"})
 assert.deepEqual(read().free,[2,0])
 assert.deepEqual(read().stock,[2,0])
 assert.equal(stock.assignable(read(),"Casa","S1"),1)
 assert.equal(stock.assignable(read(),"Casa","S2"),0)
 events.push({kind:"assign",marker:"S1"},{kind:"field",qty:1})
 assert.equal(stock.assignable(read(),"Casa","S2"),1)
})

test("partial receipts reduce transit and surplus is never available",()=>{
 const [r]=dm.lines({items:[{code:"D",name:"Signal",qty:10,unit:"u"}],events:[
 {kind:"ship",qty:9},{kind:"receive",qty:6},{kind:"surplus",qty:2}
 ].map(e=>({...e,idx:0,depot:"MITA"}))})
 assert.equal(r.transit,3)
 assert.equal(r.waiting,4)
 assert.equal(r.surplus,2)
 assert.deepEqual(r.free,[6,0])
})

test("shared QR and individually installed signals do not debit stock twice",()=>{
 const items=[{code:"DTR001",unit:"u",qty:70},{code:"DTR001",unit:"u",qty:2}]
 const events=[
  {kind:"receive",idx:0,depot:"MITA",qty:70},
  {kind:"identify",idx:0,qr:"Q1",zone:"Casa",names:Array.from({length:70},(_,i)=>"S"+i)},
  {kind:"field",idx:0,depot:"MITA",zone:"Casa",qty:3},
  {kind:"assign",idx:0,zone:"Casa",marker:"S1"},
  {kind:"install",idx:0,zone:"Casa",marker:"S1"}
 ]
 const [a,b]=dm.lines({items,events})
 assert.deepEqual(stock.breakdown([a]),[0,67,0,3,0])
 assert.equal(stock.terrain(a,"Casa"),3)
 assert.equal(b.moves.length,0)
 assert.equal(b.waiting,2)
})

test("one DTR denotes one type across orders, not one physical piece",()=>{
 const a=dm.lines({items:[{code:"DTR001",qty:5,unit:"u"},{code:"DTR001",qty:2,unit:"u"}],events:[]})
 const b=dm.lines({items:[{code:"dtr001",qty:7,unit:"u"},{code:"DTR001",qty:50,unit:"m"}],events:[]})
 const types=stock.byReference([...a,...b])
 assert.equal(types.size,1)
 assert.deepEqual(stock.byUnit(types.get("DTR001")).map(g=>stock.total(g,r=>r.item.qty)),[14,50])
})
test("planning consumes each reserve once and accounts for the real destination",()=>{
  const rows=dm.lines({items:[{code:"DTR01",zone:"A",qty:20,unit:"u"}],events:[
    {kind:"receive",idx:0,qty:10,depot:"MITA"},
    {kind:"receive",idx:0,qty:5,depot:"Mansouriah"},
    {kind:"field",idx:0,qty:4,depot:"MITA",zone:"B"}
  ]});
  assert.deepEqual(stock.breakdown(rows),[5,6,5,4,0]);
  const need=(zone_id,quantity,start_date,unit="u")=>({quantity,tasks:{zone_id,start_date},project_equipment:{code:"dtr01",unit}});
  const result=stock.planning(rows,[need("A",5,"2027-01-02"),need("A",8,"2027-01-01"),need("B",4,"2027-01-03"),need("A",3,null,"m")]);
  assert.deepEqual(result.map(n=>n.available),[11,3,4,null]);
  assert.deepEqual(result.map(n=>n.missing),[0,2,0,null]);
});

test("DM number, partial receipts and actual dispatch by depot", () => {
  assert.equal(dm.code(9), "DM-0009");
  assert.equal(dm.code(10000), "DM-10000");
  const request = { items: [{qty:10,zone:"A"}], events: [
    {kind:"link",ref:"276"},
    {kind:"receive",idx:0,depot:"MITA",qty:5},
    {kind:"receive",idx:0,depot:"Mansouriah",qty:2},
    {kind:"field",idx:0,depot:"MITA",zone:"B",qty:3}
  ]};
  const [line] = dm.lines(request);
  assert.equal(line.waiting,3);
  assert.deepEqual(line.stock,[2,2]);
  assert.equal(line.item.zone,"A");
  assert.equal(line.field,3);
  assert.equal(dm.status(request),"Réception partielle");
});

test("DACHSER header mismatch and signature footer", async () => {
  const book = xlsx.utils.book_new();
  const sheet = xlsx.utils.aoa_to_sheet([
    ["DEMANDE D'ENLEVEMENT","274"],[],
    ["Référence","CODE ARTICLE","DESIGNATION","QTE DEMANDEE","Phase/Gare"],
    ["A","'DTR001","Test","1,5","Site A"],
    ["Signature :",null,"Signature :"],[null,null,"DESTINATAIRE"]
  ]);
  xlsx.utils.book_append_sheet(book,sheet,"275");
  const [result] = await dm.readBook(new File([xlsx.write(book,{type:"buffer",bookType:"xlsx"})],"test.xlsx"));
  assert.equal(result.ref,"274");
  assert.equal(result.sheet,"275");
  assert.deepEqual(result.items,[{palette:"A",code:"DTR001",name:"Test",qty:1.5,hint:"Site A",stockExcel:"",excelRow:4,page:undefined}]);
});

const input = {};
test("unallocated receipt can be split without a second receipt",()=>{
 const [r]=dm.lines({items:[{qty:100}],events:[{kind:"receive",idx:0,qty:100,depot:"À répartir"},{kind:"split",idx:0,qty:70,depot:"MITA"},{kind:"split",idx:0,qty:10,depot:"Mansouriah"}]})
 assert.deepEqual(stock.breakdown([r]),[0,70,10,0,20])
 assert.equal(r.received,100)
})
test("PDF text columns, original DTR, multi-page and missing scans",()=>{
 const pdf={}
 new Function("exports","require",ts.transpileModule(fs.readFileSync(require.resolve("../src/components/materials/pdfRows.ts"),"utf8"),{
 compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
 }).outputText)(pdf,require)
 const row=(y,...cells)=>cells.map((text,i)=>({text,x:20+i*105,y,width:60}))
 const page=[...row(500,"DEMANDE D'ENLEVEMENT","401"),...row(480,"DATE :","17/12/2026"),...row(460,"DEMANDEUR","Test"),...row(420,"N° PALETTE","CODE ARTICLE","DÉSIGNATION","QTE DEMANDEE","Phase/Gare"),...row(390,"P1","DTR0001","Câble","12,5","Casa Port")]
 const [sheet]=pdf.parsePages([page,page],"test.pdf")
 assert.equal(sheet.items.length,2)
 assert.equal(sheet.requester,"Test")
 assert.equal(sheet.items[1].qty,12.5)
 assert.equal(sheet.items[1].code,"DTR0001")
 assert.equal(sheet.date,"2026-12-17")
 assert.throws(()=>pdf.parsePages([[]],"scan.pdf"))
})
new Function("exports","require",ts.transpileModule(fs.readFileSync(require.resolve("../src/components/materials/import.ts"),"utf8"),{
  compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
}).outputText)(input,id=>id==="./dm"?dm:require(id));
test("Excel preserves source, DTR and quantity without receiving stock",async()=>{
 const book=xlsx.utils.book_new();
 xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([
 ["DEMANDE D'ENLEVEMENT",123],["DATE :",46373],["DEMANDEUR","Test"],["DESTINATAIRE","MITA"],
 ["N° PALETTE","CODE ARTICLE","DESIGNATION","QTE DEMANDEE","QTE STOCK"],
 ["A","'DTR000018","Câble",12.5,400],["A","Réf-2","Signal",1,5]
 ]),"123");
 const file=new File([xlsx.write(book,{type:"buffer",bookType:"xlsx"})],"test.xlsx");
 const [sheet]=await dm.readBook(file);
 const draft=input.draft(sheet,[]);
 assert.equal(draft.date,"2026-12-17");
 assert.ok(input.issues(draft,[draft],[]).length);
 Object.assign(draft,{chosen:true,zone:"zone",unit:"m",origin:"X"});
 Object.assign(draft.items[1],{dtr:"DTR001",unit:"u",zone:"other"});
 assert.deepEqual(input.issues(draft,[draft],[]),[]);
 const record=await input.payload(draft,"PDD");
 const saved={...record,events:[]};
 assert.equal(record.items[0].code,"DTR000018");
 assert.equal(record.items[1].originalCode,"Réf-2");
 assert.equal(record.items[1].zone,"other");
 assert.equal(record.items[0].stockExcel,"400");
 assert.equal(dm.lines(saved)[0].waiting,12.5);
 assert.equal(dm.lines(saved)[0].received,0);
 assert.equal(dm.links(saved)[0].ref,"123");
 assert.equal(record.id,(await input.payload(draft,"PDD")).id);
 assert.ok(input.issues(draft,[draft],[saved]).length);
});
