import { test as it, expect, chromium, type Browser } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { renderRomaneioRoutes, type RomaneioDoc, type RomaneioRoute } from '@/lib/romaneioPrint';
let browser:Browser;
it.beforeAll(async()=>{browser=await chromium.launch({headless:true});});
it.afterAll(async()=>{await browser?.close();});
const doc:RomaneioDoc={city:'CIDADE A',state:'MG',remetente:'Fornecedor QA',destinatario:'Cliente QA',bairro:'Centro',nfNumber:'1',emissao:'18/12/2026',valor:10,peso:1,volumes:1};
async function pages(routes:RomaneioRoute[]){const page=await browser.newPage();try{await page.setContent(renderRomaneioRoutes(routes));return (await PDFDocument.load(await page.pdf({preferCSSPageSize:true}))).getPageCount();}finally{await page.close();}}
it('prints two short cities of one load on one sheet, and a different load on the next sheet',async()=>{
 const first={routeName:'Rota A',loadNumber:'1001',docs:[doc,{...doc,city:'CIDADE B',nfNumber:'2'}]};
 expect(await pages([first])).toBe(1);
 expect(await pages([first,{routeName:'Rota B',loadNumber:'1002',docs:[doc]}])).toBe(2);
});
it('separates different load numbers even when their route and municipality are the same, without a trailing blank sheet',async()=>{
 expect(await pages(['1001','1002','1003'].map(loadNumber=>({routeName:'Rota QA',loadNumber,docs:[doc]})))).toBe(3);
});
it('lets a long municipality flow and the next short municipality use remaining space within the same load',async()=>{
 const long=Array.from({length:70},(_,i)=>({...doc,nfNumber:String(i+1),destinatario:'Cliente QA '+i}));
 const base={routeName:'Rota QA',loadNumber:'1001',docs:long};const count=await pages([base]);expect(count).toBeGreaterThan(1);
 expect(await pages([{...base,docs:[...long,{...doc,city:'CIDADE B',nfNumber:'999'}]}])).toBe(count);
 expect(await pages([base,{routeName:'Rota QA',loadNumber:'1002',docs:[doc]}])).toBe(count+1);
});
it('separates loads visually on screen and hides the guidance and card decoration in print',async()=>{
 const page=await browser.newPage();try{
  await page.setContent(renderRomaneioRoutes(['1001','1002'].map(loadNumber=>({routeName:'Rota QA',loadNumber,docs:[doc]}))));
  expect(await page.locator('.romaneio-route').first().evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('1px');
  await page.emulateMedia({media:'print'});
  expect(await page.locator('.print-guide').evaluate(el=>getComputedStyle(el).display)).toBe('none');
  expect(await page.locator('.romaneio-route').nth(1).evaluate(el=>getComputedStyle(el).breakBefore)).toBe('page');
  expect(await page.locator('.city-section').first().evaluate(el=>getComputedStyle(el).breakInside)).toBe('auto');
 }finally{await page.close();}
});
