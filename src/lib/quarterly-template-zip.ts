import { inflateRawSync, deflateRawSync } from "node:zlib";
type Entry={name:string;raw:Buffer};
function crc32(bytes:Buffer){let c=~0;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (~c)>>>0;}
export function unzipTemplate(bytes:Buffer):Entry[]{
 let end=bytes.length-22;while(end>=Math.max(0,bytes.length-65557)&&bytes.readUInt32LE(end)!==0x06054b50)end--;
 if(end<0||bytes.readUInt32LE(end)!==0x06054b50)throw Error("Invalid template ZIP");
 const count=bytes.readUInt16LE(end+10);let p=bytes.readUInt32LE(end+16);const entries:Entry[]=[];
 for(let i=0;i<count;i++){
  if(bytes.readUInt32LE(p)!==0x02014b50)throw Error("Invalid ZIP directory");
  const method=bytes.readUInt16LE(p+10),crc=bytes.readUInt32LE(p+16),compressed=bytes.readUInt32LE(p+20),size=bytes.readUInt32LE(p+24),nl=bytes.readUInt16LE(p+28),xl=bytes.readUInt16LE(p+30),cl=bytes.readUInt16LE(p+32),off=bytes.readUInt32LE(p+42);
  const name=bytes.toString("utf8",p+46,p+46+nl);
  if(bytes.readUInt32LE(off)!==0x04034b50)throw Error("Invalid ZIP member");
  const start=off+30+bytes.readUInt16LE(off+26)+bytes.readUInt16LE(off+28);
  const payload=bytes.subarray(start,start+compressed);
  const raw=method===0?payload:method===8?inflateRawSync(payload):null;
  if(!raw||raw.length!==size||crc32(raw)!==crc)throw Error("Invalid ZIP checksum: "+name);
  entries.push({name,raw});p+=46+nl+xl+cl;
 }
 return entries;
}
export function zipTemplate(entries:Entry[]):Buffer{
 const files:Buffer[]=[],central:Buffer[]=[];let offset=0,centralSize=0;
 for(const e of entries){
  const name=Buffer.from(e.name,"utf8"),raw=e.raw,compressed=deflateRawSync(raw),crc=crc32(raw);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(0x21,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(compressed.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(name.length,26);
  const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(0x800,8);d.writeUInt16LE(8,10);d.writeUInt16LE(0x21,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(compressed.length,20);d.writeUInt32LE(raw.length,24);d.writeUInt16LE(name.length,28);d.writeUInt32LE(offset,42);
  files.push(h,name,compressed);central.push(d,name);offset+=h.length+name.length+compressed.length;centralSize+=d.length+name.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...files,...central,end]);
}
