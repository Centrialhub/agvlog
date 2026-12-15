import {webcrypto} from 'node:crypto';
import {File as NodeFile,Blob as NodeBlob} from 'node:buffer';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {processReceiptScan} from '@/lib/driver/receiptScan';
let failMain=false,rejectedPixels=false;
beforeEach(()=>{
 failMain=false;rejectedPixels=false;vi.stubGlobal('File',NodeFile);vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('crypto',webcrypto);
 vi.stubGlobal('createImageBitmap',async()=>({width:1600,height:1400,close:()=>{}}));
 // Synthetic pixels exercise the real quality evaluator and image preparation.
 // JPEG encoding itself is covered separately in an isolated Chromium fixture.
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){return {
  drawImage:()=>{},translate:()=>{},rotate:()=>{},getImageData:(_x:number,_y:number,width:number,height:number)=>{
   const data=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4,inside=x>=width*.12&&x<width*.88&&y>=height*.12&&y<height*.88,value=rejectedPixels?0:inside?((Math.floor(x/4)+Math.floor(y/4))%2?70:230):25;data[index]=value;data[index+1]=value;data[index+2]=value;data[index+3]=255;
   }return {data,width,height};
  },
 } as unknown as CanvasRenderingContext2D;});
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,callback:BlobCallback){callback(failMain||this.width<=480?null:new Blob([new Uint8Array([255,216,255,0])],{type:'image/jpeg'}));});
 vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockImplementation(()=>{throw Error('Encoder unavailable');});
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
it('keeps the assessed receipt, original file and secure hashes when only the optional thumbnail fails',async()=>{
 const original=new File([new Uint8Array([255,216,255,1])],'camera.jpg',{type:'image/jpeg'});
 const scan=await processReceiptScan(original,{preserveFullFrame:true});expect(scan.original).toBe(original);expect(scan.processed.type).toBe('image/jpeg');
 expect(scan.quality).toEqual(expect.objectContaining({accepted:true,rejectionReasons:[]}));expect(scan.originalHash).toMatch(/^[a-f0-9]{64}$/);expect(scan.processedHash).toMatch(/^[a-f0-9]{64}$/);
 expect(scan.thumbnail).toBeUndefined();expect(scan.thumbnailHash).toBeUndefined();
});
it('preserves validated full-frame original bytes and accurate mode/hash when both encoders fail',async()=>{
 failMain=true;const original=new File([new Uint8Array([255,216,255,1])],'camera.jpg',{type:'image/jpeg'});
 const scan=await processReceiptScan(original,{preserveFullFrame:true});expect(scan.original).toBe(original);expect(scan.processed).toBe(original);
 expect(scan.scanMode).toBe('native_document_scan');expect(scan.originalHash).toBe(scan.processedHash);expect(scan.quality.accepted).toBe(true);
 expect(scan.quality.requiresConfirmation).toBe(true);expect(scan.quality.warnings).toContain('Foto original preservada. Confira se o canhoto está legível.');expect(scan.qualityConfirmed).toBe(false);
});
it('does not retain an invalid original file as receipt evidence',async()=>{
 failMain=true;const original=new File(['invalid'],'camera.jpg',{type:'image/jpeg'});
 await expect(processReceiptScan(original,{preserveFullFrame:true})).rejects.toThrow('conteúdo do arquivo');
});
it('does not use original fallback for a required rotation or rejected image quality',async()=>{
 failMain=true;const original=new File([new Uint8Array([255,216,255,1])],'camera.jpg',{type:'image/jpeg'});
 await expect(processReceiptScan(original,{preserveFullFrame:true,rotation:90})).rejects.toThrow('preparar a foto');
 rejectedPixels=true;await expect(processReceiptScan(original,{preserveFullFrame:true})).rejects.toThrow('preparar a foto');
});
