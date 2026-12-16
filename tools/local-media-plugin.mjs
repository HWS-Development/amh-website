// Place this file and finalize-local-media.mjs in a project's tools/ directory.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { replaceMedia } from './finalize-local-media.mjs';

export default function localMedia(project) {
  let assets={};
  return {
    name:'hws-local-media', enforce:'pre',
    configResolved(config) {
      project=path.resolve(project || config.root);
      const file=path.join(project,'media-local/manifest.json');
      if (existsSync(file)) assets=JSON.parse(readFileSync(file,'utf8')).assets;
    },
    transform(code,id) {
      if (id.includes('/node_modules/') || id.includes('/media-local/') || !/\.(?:jsx?|tsx?|mjs|json|css)(?:\?|$)/.test(id)) return;
      const updated=replaceMedia(code,assets);
      return updated===code ? undefined : {code:updated,map:null};
    },
    transformIndexHtml: {order:'pre',handler(html){return replaceMedia(html,assets);}},
  };
}
