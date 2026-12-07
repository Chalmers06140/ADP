import {readFile,mkdir,readdir,writeFile,copyFile} from 'node:fs/promises';
const media={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',txt:'text/plain; charset=utf-8'};
const files=await readdir('web',{recursive:true,withFileTypes:true});
const assets=Object.create(null);
for (const file of files) {
  if (!file.isFile()) continue;
  const input=`${file.parentPath}/${file.name}`;
  const route=input.slice(4).replace(/^vendor\//,'');
  assets[route]=[media[file.name.split('.').at(-1)],await readFile(input,'utf8')];
}
const parts=await Promise.all(['web/data.js','worker/validation.mjs','worker/storage.mjs','worker/auth.mjs','worker/worker.mjs'].map(path=>readFile(path,'utf8')));
const source=parts.map(part=>part.replace(/^import .*;\n/gm,'').replace(/^export /gm,'')).join('\n');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await writeFile('dist/server/index.js',`${source}\nexport default createWorker(${JSON.stringify(assets)});\n`);
