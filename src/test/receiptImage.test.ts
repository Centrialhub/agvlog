import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {decodeReceiptImage,receiptCanvasBlob} from '@/lib/driver/receiptImage';
const images:Array<{onload:(()=>void)|null;onerror:(()=>void)|null;src:string;naturalWidth:number;naturalHeight:number}>=[];
beforeEach(()=>{
 vi.useFakeTimers();images.length=0;
 vi.stubGlobal('URL',{createObjectURL:vi.fn(()=> 'blob:receipt'),revokeObjectURL:vi.fn()});
 vi.stubGlobal('Image',class {onload=null;onerror=null;src='';naturalWidth=2400;naturalHeight=1800;constructor(){images.push(this);}});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
const file=new File(['image'],'camera.jpg',{type:'image/jpeg'});
it('falls back to the native decoder when ImageBitmap rejects a camera file',async()=>{
 vi.stubGlobal('createImageBitmap',vi.fn().mockRejectedValue(new Error('Unsupported bitmap')));
 const pending=decodeReceiptImage(file);await vi.advanceTimersByTimeAsync(0);expect(images).toHaveLength(1);
 images[0].onload!();expect(await pending).toBe(images[0]);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:receipt');
});
it('closes a late bitmap and uses the fallback rather than waiting forever',async()=>{
 let finish!:(value:ImageBitmap)=>void;const close=vi.fn();
 vi.stubGlobal('createImageBitmap',()=>new Promise(resolve=>{finish=resolve;}));
 const pending=decodeReceiptImage(file);await vi.advanceTimersByTimeAsync(8000);expect(images).toHaveLength(1);
 finish({close} as unknown as ImageBitmap);await vi.advanceTimersByTimeAsync(0);expect(close).toHaveBeenCalledOnce();
 images[0].onload!();expect(await pending).toBe(images[0]);
});
it('rejects a stalled native image and releases its object URL',async()=>{
 vi.stubGlobal('createImageBitmap',undefined);const pending=decodeReceiptImage(file);const assertion=expect(pending).rejects.toThrow('galeria');
 await vi.advanceTimersByTimeAsync(8000);await assertion;expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:receipt');expect(images[0].src).toBe('');
});
it('bounds canvas encoding without fabricating a prepared photo',async()=>{
 const pending=receiptCanvasBlob({toBlob:()=>{}} as unknown as HTMLCanvasElement);const assertion=expect(pending).rejects.toThrow('a tempo');
 await vi.advanceTimersByTimeAsync(8000);await assertion;
});
it('encodes the same canvas as JPEG if Android never returns its toBlob callback',async()=>{
 let late!:BlobCallback;const fallback=vi.fn(()=> 'data:image/jpeg;base64,/9j/');
 const pending=receiptCanvasBlob({toBlob:(callback:BlobCallback)=>{late=callback;},toDataURL:fallback} as unknown as HTMLCanvasElement);
 await vi.advanceTimersByTimeAsync(2000);const blob=await pending;expect(blob.type).toBe('image/jpeg');expect(blob.size).toBe(3);expect(fallback).toHaveBeenCalledWith('image/jpeg',.9);
 late(new Blob(['late']));expect(await pending).toBe(blob);expect(fallback).toHaveBeenCalledOnce();
});
it.each(['null','throw'])('uses the JPEG fallback when toBlob returns %s',async(kind)=>{
 const canvas={toBlob:(callback:BlobCallback)=>{if(kind==='throw')throw Error('Encoder unavailable');callback(null);},toDataURL:()=> 'data:image/jpeg;base64,/9j/'} as unknown as HTMLCanvasElement;
 const blob=await receiptCanvasBlob(canvas,.78);expect(blob.type).toBe('image/jpeg');expect(blob.size).toBe(3);
});
it('does not substitute an empty or wrong-format data URL as receipt evidence',async()=>{
 for(const data of ['data:,','data:image/png;base64,/9j/','data:image/jpeg;base64,']){
  await expect(receiptCanvasBlob({toBlob:(callback:BlobCallback)=>callback(null),toDataURL:()=>data} as unknown as HTMLCanvasElement)).rejects.toThrow('preparar a foto');
 }
});
