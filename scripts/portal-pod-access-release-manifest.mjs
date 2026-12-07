import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const filenames=['20261207172739_portal_authenticated_pod_access_audit.sql'];
const hash=value=>createHash('sha256').update(value).digest('hex');
export async function verifyPortalPodAccessRelease({root,forwardFiles,entries}){
 let text;try{text=await readFile(resolve(root,'docs/qa/portal-pod-access-release-manifest.json'),'utf8');}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const manifest=JSON.parse(text);
 if(Object.keys(manifest).length!==4||manifest.formatVersion!==1||manifest.purpose!=='agvlog-portal-pod-access'
  ||manifest.forwards.length!==filenames.length)throw Error('Driver note proof release identity invalid');
 for(const filename of filenames){
  const entry=manifest.forwards.find(item=>item.filename===filename);
  if(!entry||!forwardFiles.includes(filename)||!entries.find(item=>item.name===filename)?.isFile())throw Error('Driver proof forward missing');
  const sql=await readFile(resolve(root,'supabase/migrations',filename));
  if(sql.includes('\r\n')||hash(sql)!==entry.sha256)throw Error('Driver proof forward bytes changed');
 }
 const previous=(await readFile(resolve(root,'docs/qa/driver-untracked-start-release-manifest.json'),'utf8')).replace(/\r\n/g,'\n');
 if(hash(previous)!==manifest.preservedUntrackedStartManifestSha256)throw Error('Reviewed load release changed');
 return {filenames};
}
