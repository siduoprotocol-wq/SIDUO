export function staticProductPhoto(value){
 if(typeof value!=="string"||value.length<44||value.length>64000||!(/^[A-Za-z0-9+/]+={0,2}$/).test(value))return false;
 try{
  const s=atob(value),n=s.length;
  if(n<34||n>48000||s.slice(0,4)!=="RIFF"||s.slice(8,16)!=="WEBPVP8 ")return false;
  const bytes=Uint8Array.from(s,c=>c.charCodeAt(0)), view=new DataView(bytes.buffer);
  const chunk=view.getUint32(16,true), frameTag=bytes[20]|bytes[21]<<8|bytes[22]<<16;
  if(view.getUint32(4,true)!==n-8||20+chunk+(chunk%2)!==n||(frameTag&1)!==0||(frameTag>>>5)>chunk-10||
      bytes[23]!==0x9d||bytes[24]!==0x01||bytes[25]!==0x2a)return false;
  const w=view.getUint16(26,true)&0x3fff,h=view.getUint16(28,true)&0x3fff;
  return w>0&&w<=800&&h>0&&h<=800;
 }catch{return false;}
}
