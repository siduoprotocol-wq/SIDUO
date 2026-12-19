import {build} from "esbuild";
import {mkdir,copyFile,writeFile,readFile,readdir} from "node:fs/promises";
const pages=["index.html","client.js","_headers"];
await mkdir("dist/pages",{recursive:true});
for(const file of pages)await copyFile(file,"dist/pages/"+file);
if((await readdir("dist/pages")).some(f=>!pages.includes(f)))throw Error("Unexpected Pages asset");
await build({entryPoints:["handler.js"],bundle:true,format:"esm",outfile:"dist/edge/handler.js"});
await copyFile("index.ts","dist/edge/index.ts");
const files=await Promise.all(["index.ts","handler.js"].map(async name=>({
 name,content:await readFile("dist/edge/"+name,"utf8")
})));
await writeFile("dist/connector.json",JSON.stringify({
 project_id:"vzqrbdgdbqfhunuthmiz",name:"reward-payout-qa",verify_jwt:false,
 entrypoint_path:"index.ts",files
}));
