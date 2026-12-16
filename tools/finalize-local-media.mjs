// HWS offline media publication step. Node built-ins only, no network requests.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function mediaIdentity(value) {
  try {
    const url=new URL(value.replaceAll('&amp;','&'));
    if(url.hostname.endsWith('.supabase.co')&&url.pathname.includes('/storage/v1/object/sign/')) {
      for(const name of [...url.searchParams.keys()])if(name.toLowerCase()==='token')url.searchParams.delete(name);
      return url.toString();
    }
  }catch{}
  return value;
}

export function replaceMedia(text, assets) {
  // Signed links may rotate without a photograph changing. Match their stable
  // object identity instead of embedding a bearer token into a publication.
  const signed=(value)=>{
    const asset=assets[mediaIdentity(value)];
    if(!asset)return value;
    const fragment=value.includes('#')?value.slice(value.indexOf('#')):'';
    return asset.path+fragment;
  };
  text=text.replace(/(["'`])(https?:\/\/[^"'`\r\n]+)\1/g,(whole,quote,url)=>{
    if(!url.includes('/storage/v1/object/sign/')||/\s+\d+(?:w|x)(?:,|$)/.test(url))return whole;
    return quote+signed(url)+quote;
  });
  text=text.replace(/(https?:\/\/[^\s"'`<>]+)(\s+\d+(?:w|x))/g,(whole,url,width)=>url.includes('/storage/v1/object/sign/')?signed(url)+width:whole);
  text=text.replace(/https?:\/\/[^\s<>"'`\\)\]}]+\.supabase\.co\/storage\/v1\/object\/sign\/[^\s<>"'`\\)\]}]+/g,signed);
  for (const [url, asset] of Object.entries(assets).sort((a,b)=>b[0].length-a[0].length)) {
    const fragment=url.includes('#') ? url.slice(url.indexOf('#')) : '';
    const reference=asset.path+fragment;
    const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Do not turn an unlisted transformed URL into a different cached variant.
    text = text.replace(new RegExp(escaped + '(?![?&#%\\w/.-])', 'g'), () => reference);
    const htmlUrl=url.replaceAll('&', '&amp;');
    if (htmlUrl!==url) text = text.split(htmlUrl).join(reference);
    text = text.split(url.replaceAll('/', '\\/')).join(reference);
  }
  // react-international-phone builds the default CDN URL at runtime. Rewriting
  // prerendered flags alone is insufficient: hydration would hotlink them again.
  text=text.replace(/`\$\{[A-Za-z_$][\w$]*\}:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/twemoji\/14\.0\.2\/svg\/\$\{([A-Za-z_$][\w$]*)\}\.svg`/g,
    (_match,code)=>'`/media/vendor-local/twemoji/${'+code+'}.svg`');
  return text;
}

// Postprocessing a Vite chunk without changing its name would let returning
// visitors keep the old hotlinking JS in an immutable cache. Version the whole
// client asset graph together, including circular imports, deterministically.
export function fingerprintPublication(output, assets={}) {
  const folder=path.join(output,'assets');
  if(!existsSync(folder))return null;
  const canonical=(text)=>text.replace(/\.local-[a-f0-9]{12}(?=\.(?:js|css))/g,'');
  const sourceChunks=readdirSync(folder).filter(name=>/-[A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(name)).map(name=>({name,base:canonical(name),body:canonical(readFileSync(path.join(folder,name),'utf8'))}));
  const byBase=new Map();
  for(const chunk of sourceChunks)if(!byBase.has(chunk.base)||chunk.name===chunk.base)byBase.set(chunk.base,chunk);
  const chunks=[...byBase.values()];
  if(!chunks.length)return null;
  chunks.sort((a,b)=>a.base.localeCompare(b.base));
  const digest=createHash('sha256');
  for(const chunk of chunks)digest.update(chunk.base+'\0'+chunk.body+'\0');
  digest.update(JSON.stringify(Object.entries(assets).sort(([a],[b])=>a.localeCompare(b)).map(([url,asset])=>[url,asset.path,asset.sha256])));
  const revision=digest.digest('hex').slice(0,12);
  const names=new Map(chunks.map(chunk=>[chunk.base,chunk.base.replace(/\.(js|css)$/,'.local-'+revision+'.$1')]));
  const update=(text)=>{
    let value=canonical(text);
    for(const [base,next] of names)value=value.split(base).join(next);
    return value;
  };
  function updateReferences(directory) {
    for(const item of readdirSync(directory,{withFileTypes:true})) {
      if(item.isDirectory()){if(!['studio','vendor-local','node_modules'].includes(item.name))updateReferences(path.join(directory,item.name));continue;}
      const file=path.join(directory,item.name);
      if(directory===folder&&sourceChunks.some(chunk=>chunk.name===item.name))continue;
      if(!/\.(?:html|js|mjs|css|json|webmanifest)$/.test(item.name))continue;
      const original=readFileSync(file,'utf8'),next=update(original);
      if(next!==original)writeFileSync(file,next);
    }
  }
  updateReferences(output);
  for(const chunk of chunks)writeFileSync(path.join(folder,names.get(chunk.base)),update(chunk.body));
  for(const chunk of sourceChunks)if(chunk.name!==names.get(chunk.base))unlinkSync(path.join(folder,chunk.name));
  writeFileSync(path.join(output,'local-media-version.json'),JSON.stringify({revision})+'\n');
  return revision;
}

export function finalize(project) {
  const manifestFile = path.join(project, 'media-local/manifest.json');
  if (!existsSync(manifestFile)) throw new Error('Missing local media manifest: ' + manifestFile);
  const { assets } = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const publicDir = existsSync(path.join(project, 'apps/web/src')) ? path.join(project, 'apps/web/public') : path.join(project, 'public');
  const output = process.env.AMH_DIST ? path.resolve(project, process.env.AMH_DIST) : existsSync(path.join(project, 'dist/apps/web')) ? path.join(project, 'dist/apps/web') : path.join(project, 'dist');
  const mapFile=path.join(publicDir,'media/local-map.json');
  const localMap=existsSync(mapFile)?JSON.parse(readFileSync(mapFile,'utf8')):null;
  if (!existsSync(output)) throw new Error('Run the application build first: ' + output);
  // Missing source assets recovered from the recorded repository must also be
  // present in an existing publication. Never overwrite prerendered HTML or a
  // newer generated asset with an older public input.
  function copyMissingPublic(source,target) {
    if(!existsSync(source))return;
    for(const item of readdirSync(source,{withFileTypes:true})) {
      if(item.isSymbolicLink())continue;
      const src=path.join(source,item.name),dest=path.join(target,item.name);
      if(item.isDirectory()){mkdirSync(dest,{recursive:true});copyMissingPublic(src,dest);}
      else if(!existsSync(dest))copyFileSync(src,dest);
    }
  }
  copyMissingPublic(publicDir,output);
  for (const [origin,asset] of Object.entries(assets)) {
    if (!/^\/media\/vendor-local\/[a-f0-9]+\.[a-z0-9]+$/.test(asset.path)) throw new Error('Invalid manifest media path');
    const src = path.join(publicDir, asset.path);
    const data = readFileSync(src);
    if (createHash('sha256').update(data).digest('hex') !== asset.sha256) throw new Error('Media integrity mismatch: ' + src);
    const dest = path.join(output, asset.path);
    mkdirSync(path.dirname(dest), {recursive:true});
    copyFileSync(src, dest);
    if(asset.poster) {
      const source=path.join(publicDir,asset.poster.path),target=path.join(output,asset.poster.path);
      mkdirSync(path.dirname(target),{recursive:true});copyFileSync(source,target);
    }
    // Preserve the library's deterministic Unicode filenames for every country.
    if(origin?.startsWith('https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/')) {
      const name=new URL(origin).pathname.split('/').at(-1);
      if(!/^[a-f0-9-]+\.svg$/.test(name))throw new Error('Invalid Twemoji filename');
      for(const base of [publicDir,output]) {
        const flag=path.join(base,'media/vendor-local/twemoji',name);
        mkdirSync(path.dirname(flag),{recursive:true});copyFileSync(src,flag);
      }
    }
    for(const variant of [...(asset.variants || []),...(asset.runtimeVariants || [])]) {
      const source=path.join(publicDir,variant.path),target=path.join(output,variant.path);
      mkdirSync(path.dirname(target),{recursive:true});copyFileSync(source,target);
    }
    if(asset.original?.path && asset.original.path!==asset.path) {
      const original=path.join(output,asset.original.path);
      if(existsSync(original))unlinkSync(original);
    }
  }
  let changed = 0;
  function walk(dir) {
    for (const entry of readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,entry.name);
      if (entry.isDirectory()) { if (!['vendor-local','studio','node_modules'].includes(entry.name)) walk(file); continue; }
      if (!/\.(?:html|js|mjs|css|json|svg|webmanifest)$/.test(entry.name)) continue;
      const original=readFileSync(file,'utf8');
      let updated=replaceMedia(original,assets);
      if(localMap && /\.(?:js|mjs)$/.test(entry.name)) {
        const remote=localMap.originalTemplate.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const pattern=new RegExp('([A-Za-z_$][\\w$]*)\\.tileLayer\\([`\"\']'+remote+'[`\"\'],\\{[^}]{0,400}\\}\\)\\.addTo\\(([A-Za-z_$][\\w$]*)\\)','g');
        updated=updated.replace(pattern,(_match,library,map)=>{
          const options={minZoom:localMap.minZoom,maxZoom:localMap.maxZoom,bounds:localMap.bounds,errorTileUrl:'/media/map-tiles/empty.svg',attribution:localMap.attribution};
          return '((map)=>{map.setMaxBounds('+JSON.stringify(localMap.bounds)+');map.setMinZoom('+localMap.minZoom+');map.setMaxZoom('+localMap.maxZoom+');map.options.maxBoundsViscosity=1;return '+library+'.tileLayer('+JSON.stringify(localMap.template)+','+JSON.stringify(options)+').addTo(map)})('+map+')';
        });
      }
      if(entry.name.endsWith('.html')) {
        const tag=updated.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i)?.[0];
        const canonical=tag?.match(/\bhref=["'](https?:\/\/[^"']+)["']/i)?.[1];
        if(canonical) {
          const origin=new URL(canonical).origin;
          updated=updated.replace(/(<meta\b[^>]*(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*\bcontent=)["'](\/[^"']+)["']/gi,(_m,before,url)=>before+'"'+origin+url+'"');
        }
      }
      if (original!==updated) { writeFileSync(file,updated);changed++; }
    }
  }
  walk(output);
  const revision=fingerprintPublication(output,assets);
  console.log(`Local media: ${Object.keys(assets).length} mappings verified, ${changed} publication files updated; zero network calls.`);
  return {assets:Object.keys(assets).length,changed,revision};
}

if (process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])) {
  finalize(path.resolve(process.argv[2] || process.cwd()));
}
