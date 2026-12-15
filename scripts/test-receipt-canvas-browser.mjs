import fs from 'node:fs';
import {chromium} from '@playwright/test';
import ts from 'typescript';

// Isolated synthetic browser fixture: no profile, application login or network.
const compiled=ts.transpileModule(fs.readFileSync('src/lib/driver/receiptImage.ts','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText;
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();await page.route('**/*',route=>route.abort());
 await page.setContent('<html><body>Receipt encoding fixture</body></html>');
 await page.addScriptTag({content:'(()=>{const exports={};'+compiled+';window.ReceiptImageFixture=exports;})();'});
 const result=await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1200;
  const context=canvas.getContext('2d');context.fillStyle='white';context.fillRect(0,0,1600,1200);
  context.fillStyle='black';context.font='28px sans-serif';
  for(let y=70;y<1100;y+=45)context.fillText('CANHOTO QA - NOTA 000 - TESTE LOCAL',50,y);
  canvas.toBlob=()=>{};const started=performance.now();
  const blob=await window.ReceiptImageFixture.receiptCanvasBlob(canvas);
  const bitmap=await createImageBitmap(blob);
  const result={mime:blob.type,bytes:blob.size,width:bitmap.width,height:bitmap.height,elapsedMs:Math.round(performance.now()-started),stalledCallbackRecovered:true};
  bitmap.close();return result;
 });
 console.log(JSON.stringify(result));
 if(result.mime!=='image/jpeg'||result.width!==1600||result.height!==1200||result.bytes<1000)process.exitCode=1;
}finally{await browser.close();}
