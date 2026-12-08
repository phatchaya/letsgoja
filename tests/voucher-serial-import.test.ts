import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {parseVoucherSerialFile} from '../lib/voucher-serial-import';

function csvFile(text:string,name='serials.csv'){
  return new File([text],name);
}

function zip(entries:Record<string,string>){
  const parts:Buffer[]=[];
  const directory:Buffer[]=[];
  let offset=0;
  for(const [name,xml] of Object.entries(entries)){
    const path=Buffer.from(name);
    const source=Buffer.from(xml);
    const body=deflateRawSync(source);
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50,0);
    local.writeUInt16LE(8,8);
    local.writeUInt32LE(body.length,18);
    local.writeUInt32LE(source.length,22);
    local.writeUInt16LE(path.length,26);
    parts.push(local,path,body);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50,0);
    central.writeUInt16LE(8,10);
    central.writeUInt32LE(body.length,20);
    central.writeUInt32LE(source.length,24);
    central.writeUInt16LE(path.length,28);
    central.writeUInt32LE(offset,42);
    directory.push(central,path);
    offset+=local.length+path.length+body.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(Object.keys(entries).length,8);
  end.writeUInt16LE(Object.keys(entries).length,10);
  end.writeUInt32LE(Buffer.concat(directory).length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,...directory,end]);
}

function xlsxFile(rows:string){
  const content=zip({
    'xl/workbook.xml':'<workbook><sheets><sheet name="Codes" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet2.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/></Relationships>',
    'xl/sharedStrings.xml':'<sst><si><t>Voucher No.</t></si><si><t> EX-01 </t></si></sst>',
    'xl/worksheets/sheet2.xml':`<worksheet><sheetData>${rows}</sheetData></worksheet>`,
  });
  return new File([new Uint8Array(content)],'codes.xlsx');
}

test('CSV uses the named column, preserves row order and quoted fields',async()=>{
  const file=csvFile('\uFEFFOffer,Voucher No./Serial,Note\r\nA," AA,01 ","line 1\nline 2"\r\nB,BB-02,ok');
  assert.deepEqual(await parseVoucherSerialFile(file),['AA,01','BB-02']);
});

test('Thai voucher header is accepted and blank or duplicate serials fail',async()=>{
  assert.deepEqual(await parseVoucherSerialFile(csvFile('เลขที่วอยเชอร์\nTH-01\nTH-02')),['TH-01','TH-02']);
  await assert.rejects(parseVoucherSerialFile(csvFile('Serial\nA\n ')),/ว่าง|ครบ/);
  await assert.rejects(parseVoucherSerialFile(csvFile('Serial\nAbC\n abc ')),/ซ้ำ/);
});

test('missing header, invalid serial, unsupported extension and more than 1000 rows fail',async()=>{
  await assert.rejects(parseVoucherSerialFile(csvFile('Code\nA')),/คอลัมน์/);
  await assert.rejects(parseVoucherSerialFile(csvFile('Serial\nA\u0001')),/ไม่ถูกต้อง/);
  await assert.rejects(parseVoucherSerialFile(csvFile('Serial\nA','codes.txt')),/CSV|Excel/);
  await assert.rejects(parseVoucherSerialFile(csvFile(`Serial\n${Array.from({length:1001},(_,i)=>`S-${i}`).join('\n')}`)),/1,000|1000/);
});

test('Excel reads first worksheet via workbook relationship and shared or inline strings',async()=>{
  const rows='<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Other</t></is></c></row>'+
    '<row r="2"><c r="A2" t="s"><v>1</v></c></row>'+
    '<row r="3"><c r="A3" t="inlineStr"><is><t>EX-02</t></is></c></row>';
  assert.deepEqual(await parseVoucherSerialFile(xlsxFile(rows)),['EX-01','EX-02']);
});
