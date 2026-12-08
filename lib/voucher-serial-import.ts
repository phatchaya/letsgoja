/** Browser-only import for a single column of voucher serials. */
const MAX_SERIALS=1000;
const MAX_FILE_BYTES=10*1024*1024;
const MAX_XML_BYTES=20*1024*1024;

function fail(message:string):never{throw new Error(message);}

function headerMatches(value:string){
  const compact=value.trim().toLowerCase().replace(/[\s.\/_\-()#:]+/g,'');
  return /^(?:voucherno(?:serial)?|vouchernumber|voucherserial|serial(?:no|number)?)$/.test(compact)
    || /^(?:เลขที่|หมายเลข|เลขno)?(?:วอยเชอร์|voucher|ซีเรียล|ซีเรียลนัมเบอร์)$/.test(compact)
    || /^(?:เลขที่|หมายเลข)รหัสวอยเชอร์$/.test(compact);
}

function collectSerials(rows:string[][]){
  const header=rows[0]??[];
  const column=header.findIndex(headerMatches);
  if(column<0)fail('ไม่พบคอลัมน์ Voucher No./Serial หรือเลขที่วอยเชอร์');
  const result:string[]=[];
  const seen=new Set<string>();
  for(const row of rows.slice(1)){
    if(result.length>=MAX_SERIALS)fail('นำเข้าได้สูงสุด 1,000 หมายเลข');
    const raw=row[column]??'';
    if(raw.length>200||/[\x00-\x1f\x7f]/.test(raw))fail('รหัสวอยเชอร์ไม่ถูกต้อง');
    const serial=raw.trim();
    if(!serial)fail('เลข No. วอยเชอร์ต้องไม่ว่างและต้องครบทุกแถว');
    const key=serial.toUpperCase();
    if(seen.has(key))fail('เลข No. วอยเชอร์ซ้ำกัน');
    seen.add(key);
    result.push(serial);
  }
  if(!result.length)fail('ไม่พบเลข No. วอยเชอร์');
  return result;
}

function parseCsv(text:string){
  const rows:string[][]=[];
  let row:string[]=[],cell='',quoted=false,closed=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(quoted){
      if(char==='"'&&text[i+1]==='"'){cell+='"';i++;}
      else if(char==='"'){quoted=false;closed=true;}
      else cell+=char;
    }else if(char==='"'&&cell===''&&!closed){quoted=true;}
    else if(char===','){row.push(cell);cell='';closed=false;}
    else if(char==='\n'||char==='\r'){
      row.push(cell);rows.push(row);row=[];cell='';closed=false;
      if(char==='\r'&&text[i+1]==='\n')i++;
    }else if(closed&&char!==' '){fail('รูปแบบ CSV ไม่ถูกต้อง');}
    else if(!closed)cell+=char;
  }
  if(quoted)fail('รูปแบบ CSV ไม่ถูกต้อง');
  if(row.length||cell!==''||closed)rows.push([...row,cell]);
  return rows;
}

function xmlUnescape(value:string){
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,entity:string)=>{
    if(entity[0]==='#'){
      const point=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
      return point>0&&point<=0x10ffff?String.fromCodePoint(point):'';
    }
    return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as Record<string,string>)[entity.toLowerCase()];
  });
}

function attribute(tag:string,name:string){
  const match=tag.match(new RegExp(`(?:^|\\s)${name.replace(':','\\:')}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return match?xmlUnescape(match[1]??match[2]):undefined;
}

function xmlText(xml:string){
  return [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(match=>xmlUnescape(match[1])).join('');
}

function columnIndex(reference:string){
  const letters=reference.match(/^[A-Z]+/i)?.[0].toUpperCase()??'';
  let index=0;
  for(const letter of letters)index=index*26+letter.charCodeAt(0)-64;
  return index-1;
}

function worksheetRows(xml:string,shared:string[]){
  const rows:string[][]=[];
  for(const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
    const cells:string[]=[];
    let next=0;
    for(const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const reference=attribute(cellMatch[1],'r');
      const column=reference?columnIndex(reference):next;
      if(column<0||column>16383)fail('ไฟล์ Excel ไม่ถูกต้อง');
      const type=attribute(cellMatch[1],'t');
      const body=cellMatch[2]??'';
      const value=body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1]??'';
      cells[column]=type==='s'?shared[Number(value)]??'':type==='inlineStr'?xmlText(body):xmlUnescape(value);
      next=column+1;
    }
    rows.push(cells);
    if(rows.length>MAX_SERIALS+1)fail('นำเข้าได้สูงสุด 1,000 หมายเลข');
  }
  return rows;
}

async function zipEntries(data:ArrayBuffer){
  const bytes=new Uint8Array(data);
  const view=new DataView(data);
  const read16=(at:number)=>view.getUint16(at,true);
  const read32=(at:number)=>view.getUint32(at,true);
  let end=-1;
  for(let at=bytes.length-22;at>=Math.max(0,bytes.length-65557);at--){
    if(read32(at)===0x06054b50){end=at;break;}
  }
  if(end<0)fail('ไฟล์ Excel ไม่ถูกต้อง');
  const count=read16(end+10),directoryEnd=read32(end+16)+read32(end+12);
  let cursor=read32(end+16);
  const entries=new Map<string,string>();
  for(let i=0;i<count;i++){
    if(cursor+46>directoryEnd||read32(cursor)!==0x02014b50)fail('ไฟล์ Excel ไม่ถูกต้อง');
    const method=read16(cursor+10),compressed=read32(cursor+20),size=read32(cursor+24);
    const nameLength=read16(cursor+28),extra=read16(cursor+30),comment=read16(cursor+32);
    const name=new TextDecoder().decode(bytes.subarray(cursor+46,cursor+46+nameLength));
    const local=read32(cursor+42);
    if(local+30>bytes.length||read32(local)!==0x04034b50||size>MAX_XML_BYTES)fail('ไฟล์ Excel ไม่ถูกต้อง');
    const start=local+30+read16(local+26)+read16(local+28);
    if(start+compressed>bytes.length)fail('ไฟล์ Excel ไม่ถูกต้อง');
    if(name.startsWith('xl/')&&(name.endsWith('.xml')||name.endsWith('.rels'))){
      let content=bytes.subarray(start,start+compressed);
      if(method===8){
        const stream=new Blob([new Uint8Array(content)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        content=new Uint8Array(await new Response(stream).arrayBuffer());
      }else if(method!==0)fail('ไฟล์ Excel ใช้วิธีบีบอัดที่ไม่รองรับ');
      if(content.length!==size)fail('ไฟล์ Excel ไม่ถูกต้อง');
      entries.set(name,new TextDecoder().decode(content));
    }
    cursor+=46+nameLength+extra+comment;
  }
  return entries;
}

function worksheetPath(entries:Map<string,string>){
  const workbook=entries.get('xl/workbook.xml')??fail('ไฟล์ Excel ไม่ถูกต้อง');
  const first=workbook.match(/<sheet\b([^>]*?)(?:\/>|>)/)?.[1]??fail('ไม่พบชีตในไฟล์ Excel');
  const id=attribute(first,'r:id')??fail('ไฟล์ Excel ไม่ถูกต้อง');
  const relations=entries.get('xl/_rels/workbook.xml.rels')??fail('ไฟล์ Excel ไม่ถูกต้อง');
  for(const relation of relations.matchAll(/<Relationship\b([^>]*?)(?:\/>|>)/g)){
    if(attribute(relation[1],'Id')!==id)continue;
    const target=attribute(relation[1],'Target')??fail('ไฟล์ Excel ไม่ถูกต้อง');
    const path=target.startsWith('/')?target.slice(1):`xl/${target}`;
    const resolved:string[]=[];
    for(const part of path.split('/')){
      if(part==='..')resolved.pop();else if(part&&part!=='.')resolved.push(part);
    }
    return resolved.join('/');
  }
  return fail('ไฟล์ Excel ไม่ถูกต้อง');
}

/** Pass the File from a React file input; returns trimmed serials in source row order. */
export async function parseVoucherSerialFile(file:File):Promise<string[]>{
  if(file.size>MAX_FILE_BYTES)fail('ไฟล์มีขนาดใหญ่เกินไป');
  if(/\.csv$/i.test(file.name))return collectSerials(parseCsv(await file.text()));
  if(!/\.xlsx$/i.test(file.name))fail('รองรับเฉพาะไฟล์ CSV หรือ Excel (.xlsx)');
  const entries=await zipEntries(await file.arrayBuffer());
  const shared=[...(entries.get('xl/sharedStrings.xml')??'').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(match=>xmlText(match[1]));
  const sheet=entries.get(worksheetPath(entries))??fail('ไม่พบชีตในไฟล์ Excel');
  return collectSerials(worksheetRows(sheet,shared));
}
