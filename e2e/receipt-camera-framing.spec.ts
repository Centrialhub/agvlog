import {test,expect} from '@playwright/test';
import {createServer,type ViteDevServer} from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// An owned, synthetic camera. No login, upload, OCR provider or database request.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const fixture=`import '@/index.css';import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import Scanner from '@/components/driver/DeliveryReceiptScanner';
import{BASELINE_RECEIPT_SCAN_QUALITY_THRESHOLDS as thresholds}from'@/lib/driver/receiptQualityPolicy';
const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1800;
const ctx=canvas.getContext('2d');ctx.fillStyle='#777';ctx.fillRect(0,0,2400,1800);
if(new URLSearchParams(location.search).has('narrow')){ctx.fillStyle='#eee';ctx.fillRect(100,600,2200,600);ctx.fillStyle='#222';for(let y=625;y<1170;y+=12)ctx.fillRect(140,y,2100,2);}
window.__testReceiptPhoto=canvas.toDataURL('image/png');
function App(){const[value,setValue]=useState(null),[error,setError]=useState('');return <div style={{maxWidth:480,margin:'auto',padding:12}}>
<Scanner value={value} qualityPolicy={{source:'baseline',policy_id:null,version:1,tenant_id:'10000000-0000-4000-8000-000000000001',client_id:null,thresholds,resolved_at:'2026-11-13T00:00:00Z'}}
onChange={next=>{setValue(next);window.__receiptFrame=next?{crop:next.crop,corners:next.corners,width:next.quality.processedWidth,height:next.quality.processedHeight,accepted:next.quality.accepted,processingMs:next.quality.processingMs}:null;}} onError={setError}/><p role="alert">{error}</p></div>}
createRoot(document.getElementById('root')).render(<App/>);`;
let server:ViteDevServer,origin:string;
test.beforeAll(async()=>{
  server=await createServer({root,configFile:false,logLevel:'error',plugins:[react(),{
    name:'receipt-camera-fixture',configureServer(s){s.middlewares.use((req,res,next)=>{
      if(req.url?.split('?')[0]==='/'){res.setHeader('content-type','text/html');void s.transformIndexHtml('/','<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/receipt-fixture.tsx"></script>').then(html=>res.end(html));}
      else if(req.url?.startsWith('/receipt-fixture.tsx'))void s.transformRequest('/receipt-virtual.tsx').then(result=>{res.setHeader('content-type','text/javascript');res.end(result?.code??'');});
      else next();
    });},resolveId(id){if(id==='/receipt-virtual.tsx'||id==='/receipt-fixture.tsx')return '\0receipt-fixture.tsx';if(id==='@/integrations/supabase/client')return '\0receipt-supabase';},
    load(id){if(id==='\0receipt-fixture.tsx')return fixture;if(id==='\0receipt-supabase')return 'export const supabase={};';},
  }],resolve:{alias:[{find:/^@\/(?!integrations\/supabase\/client$)(.*)/,replacement:path.join(root,'src')+'/$1'}]},server:{host:'127.0.0.1',port:0,fs:{allow:[root]}}});
  await server.listen();const address=server.httpServer!.address();if(!address||typeof address==='string')throw Error('No owned camera fixture port');origin='http://127.0.0.1:'+address.port;
});
test.afterAll(async()=>{await server?.close();});
test('native receipt photo preserves the complete image and offers a simple retake @critical',async({page},info)=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort('blockedbyclient'));
 await page.goto(origin);
 const data=await page.evaluate(()=> (window as unknown as {__testReceiptPhoto:string}).__testReceiptPhoto);
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Tirar foto do canhoto',exact:true}).click();
 await (await chooser).setFiles({name:'canhoto-sintetico.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
 await expect(page.getByAltText('Prévia do canhoto digitalizado')).toBeVisible({timeout:20000});
 const result=await page.evaluate(()=> (window as unknown as {__receiptFrame:unknown}).__receiptFrame);
 expect(result).toMatchObject({accepted:false,width:2400,height:1800,corners:{topLeft:{x:0,y:0},bottomRight:{x:1,y:1}}});
 await expect(page.getByRole('button',{name:'Tirar outra foto',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/scanner|cantos|Capturar agora/i})).toHaveCount(0);
 await expect(page.getByText('O papel foi cortado pela borda da foto. Afaste o celular e fotografe novamente.',{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
 await info.attach('synthetic-native-photo',{body:JSON.stringify(result),contentType:'application/json'});
 await info.attach('simple-photo-screen',{body:await page.screenshot(),contentType:'image/png'});
});

test('a narrow receipt is prepared automatically without cropping away its full camera context @critical',async({page},info)=>{
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort('blockedbyclient'));
 await page.goto(origin+'/?narrow=1');
 const data=await page.evaluate(()=> (window as unknown as {__testReceiptPhoto:string}).__testReceiptPhoto);
 await page.getByLabel('Fotografar canhoto pela câmera nativa').setInputFiles({name:'canhoto-estreito.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
 await expect(page.getByText('Foto preparada. Confira a prévia e confirme a entrega.')).toBeVisible({timeout:20000});
 const result=await page.evaluate(()=> (window as unknown as {__receiptFrame:unknown}).__receiptFrame);
 expect(result).toMatchObject({accepted:true,width:2400,height:1800,corners:{topLeft:{x:0,y:0},bottomRight:{x:1,y:1}}});
 await expect(page.getByRole('button',{name:/cantos|Aplicar|confirmo que está legível/i})).toHaveCount(0);
 await info.attach('narrow-receipt-result',{body:JSON.stringify(result),contentType:'application/json'});
});
test('prepares a camera photo through the native decoder when ImageBitmap is unsupported @critical',async({page})=>{
 await page.addInitScript(()=>{window.createImageBitmap=()=>Promise.reject(new Error('Synthetic unsupported camera bitmap'));});
 await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort('blockedbyclient'));
 await page.goto(origin+'/?narrow=1');
 const data=await page.evaluate(()=> (window as unknown as {__testReceiptPhoto:string}).__testReceiptPhoto);
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Usar foto já tirada',exact:true}).click();
 await (await chooser).setFiles({name:'canhoto-camera.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
 await expect(page.getByText('Foto preparada. Confira a prévia e confirme a entrega.')).toBeVisible({timeout:20000});
 await expect(page.getByAltText('Prévia do canhoto digitalizado')).toBeVisible();
});
