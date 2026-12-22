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
const stockSource = fs.readFileSync(require.resolve("../src/components/materials/stock.ts"), "utf8");
new Function("exports", "require", ts.transpileModule(stockSource, {
  compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS}
}).outputText)(stock, id=>id==="./dm"?dm:require(id));

test("planning consumes each reserve once and accounts for the real destination",()=>{
  const rows=dm.lines({items:[{code:"DTR01",zone:"A",qty:20,unit:"u"}],events:[
    {kind:"receive",idx:0,qty:10,depot:"MITA"},
    {kind:"receive",idx:0,qty:5,depot:"Mansouriah"},
    {kind:"field",idx:0,qty:4,depot:"MITA",zone:"B"}
  ]});
  assert.deepEqual(stock.breakdown(rows),[5,6,5,4]);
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
  assert.deepEqual(result.items,[{palette:"A",code:"DTR001",name:"Test",qty:1.5,hint:"Site A",stockExcel:"",excelRow:4}]);
});

const input = {};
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
