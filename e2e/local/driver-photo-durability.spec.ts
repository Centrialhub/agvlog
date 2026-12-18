import {test,expect} from '@playwright/test';
import {buildSync} from 'esbuild';
const bundle=buildSync({entryPoints:['src/lib/driver/loadPhotoDraftStore.ts'],bundle:true,format:'iife',globalName:'PhotoDrafts',write:false}).outputFiles[0].text;
test('preserves the actual photo bytes, request UUID and uploaded path across reload, isolated by tenant and actor',async({page})=>{
 await page.route('https://photo-fixture.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>Fixture local de persistência</body></html>'}));
 await page.goto('https://photo-fixture.test/');await page.addScriptTag({content:bundle});
 await page.evaluate(async()=>{const api=(window as unknown as {PhotoDrafts:typeof import('../../src/lib/driver/loadPhotoDraftStore')}).PhotoDrafts;
  await api.photoDraftStore.put({version:1,tenantId:'10000000-0000-4000-8000-000000000001',actorId:'20000000-0000-4000-8000-000000000001',loadId:'30000000-0000-4000-8000-000000000001',documentId:'40000000-0000-4000-8000-000000000001',requestId:'50000000-0000-4000-8000-000000000001',invoice:'123',blob:new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'}),name:'canhoto.png',type:'image/png',path:'uploaded/original-path',createdAt:new Date().toISOString()});
 });
 await page.reload();await page.addScriptTag({content:bundle});
 const result=await page.evaluate(async()=>{const api=(window as unknown as {PhotoDrafts:typeof import('../../src/lib/driver/loadPhotoDraftStore')}).PhotoDrafts;
  const rows=await api.photoDraftStore.list('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
  const other=await api.photoDraftStore.list('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002');
  return {request:rows[0].requestId,path:rows[0].path,bytes:Array.from(new Uint8Array(await rows[0].blob.arrayBuffer())),other:other.length,exists:await api.photoDraftStore.exists()};
 });
 expect(result).toEqual({request:'50000000-0000-4000-8000-000000000001',path:'uploaded/original-path',bytes:[137,80,78,71,13,10,26,10],other:0,exists:true});
});
