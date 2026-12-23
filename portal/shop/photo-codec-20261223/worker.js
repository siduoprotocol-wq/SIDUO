// Local-only static, lossy WebP encoder. Vendored @jsquash/webp 1.5.0 (licenses alongside).
import createEncoder from './webp_enc.js';
import {defaultOptions} from './meta.js';
let encoder;
self.onmessage=async ({data})=>{
 const {id,pixels,width,height,quality}=data??{};
 try{
  if(!Number.isSafeInteger(id)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>800||height>800||!(pixels instanceof ArrayBuffer)||pixels.byteLength!==width*height*4||!Number.isFinite(quality)||quality<0||quality>100)throw Error('invalid image');
  encoder??=createEncoder({noInitialRun:true,locateFile:()=>new URL('./webp_enc.wasm',import.meta.url).href});
  const module=await encoder;
  const bytes=module.encode(new Uint8ClampedArray(pixels),width,height,{...defaultOptions,quality,method:2,lossless:0,thread_level:0});
  if(!bytes)throw Error('encode');
  const result=bytes.slice().buffer;
  self.postMessage({id,result},[result]);
 }catch{self.postMessage({id,error:true});}
};
