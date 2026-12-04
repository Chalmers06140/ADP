import {readFile,mkdir,readdir,copyFile,writeFile} from 'node:fs/promises';
const files=await readdir('web',{recursive:true,withFileTypes:true});
await mkdir('docs/assets',{recursive:true});
await mkdir('docs/dashboard',{recursive:true});
await writeFile('docs/.nojekyll','');
for(const file of files) {
  if (!file.isFile()||file.name==='index.html') continue;
  await copyFile(`${file.parentPath}/${file.name}`,`docs/assets/${file.name}`);
}
const shell=(await readFile('web/index.html','utf8')).replaceAll('"/assets/','"/ADP/assets/').replace('href="/submit"','href="/ADP/"')
  .replace('<a id="footer-link" href="/dashboard">TA dashboard</a>','<div class="inline-actions"><a href="/ADP/dashboard/">Public dashboard</a><a id="footer-link" href="https://dry-port-atlas.captivatingaisle2.chatgpt.site/dashboard">TA sign-in</a></div>');
await writeFile('docs/index.html',shell);
await writeFile('docs/dashboard/index.html',shell);
