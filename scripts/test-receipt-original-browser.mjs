import fs from 'node:fs';
import {chromium} from '@playwright/test';
import {build} from 'esbuild';

// Compile the real image pipeline. Load only the unchanged baseline constant,
// excluding the policy repository's unrelated authenticated Supabase client.
const policy=fs.readFileSync('src/lib/driver/receiptQualityPolicy.ts','utf8').replace(/\r/g,'');
const start=policy.indexOf('export const BASELINE_RECEIPT_SCAN_QUALITY_THRESHOLDS');
const end=policy.indexOf('\n});',start);
if(start<0||end<0)throw Error('Baseline source marker changed');
const bundle=await build({entryPoints:['src/lib/driver/receiptScan.ts'],bundle:true,write:false,format:'iife',globalName:'ReceiptOriginalFixture',
 plugins:[{name:'baseline-only',setup(builder){builder.onResolve({filter:/receiptQualityPolicy$/},()=>({path:'baseline',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:policy.slice(start,end+4),loader:'ts'}));}}]});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();await page.route('**/*',route=>route.fulfill({status:200,contentType:'text/html',body:'<html><body>Original receipt fixture</body></html>'}));
 await page.goto('https://receipt-fixture.test');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const result=await page.evaluate(async()=>{
  const source=document.createElement('canvas');source.width=2400;source.height=1800;const ctx=source.getContext('2d');
  ctx.fillStyle='#333';ctx.fillRect(0,0,2400,1800);ctx.fillStyle='#ddd';ctx.fillRect(240,180,1920,1440);ctx.fillStyle='#111';ctx.font='bold 36px sans-serif';
  for(let y=260;y<1580;y+=55)ctx.fillText('CANHOTO QA - ENTREGA TESTE LOCAL - NF 000',300,y);
  const original=new File([await new Promise(resolve=>source.toBlob(resolve,'image/jpeg',.92))],'original-qa.jpg',{type:'image/jpeg'});
  HTMLCanvasElement.prototype.toBlob=()=>{};HTMLCanvasElement.prototype.toDataURL=()=>{throw Error('Simulated encoder failure');};
  const started=performance.now(),scan=await ReceiptOriginalFixture.processReceiptScan(original,{preserveFullFrame:true});
  return {mode:scan.scanMode,accepted:scan.quality.accepted,reasons:scan.quality.rejectionReasons,originalPreserved:scan.processed===original,
   sameHash:scan.originalHash===scan.processedHash,bytes:scan.processed.size,width:scan.quality.processedWidth,height:scan.quality.processedHeight,elapsedMs:Math.round(performance.now()-started)};
 });
 console.log(JSON.stringify(result));if(result.mode!=='native_document_scan'||!result.accepted||!result.originalPreserved||!result.sameHash||result.bytes<1000)process.exitCode=1;
}finally{await browser.close();}
