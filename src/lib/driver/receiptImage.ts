const IMAGE_TIMEOUT_MS=8000;
const imageError=()=>new Error('O navegador não conseguiu abrir a foto. Tente novamente ou use uma foto da galeria.');

/** Some Android browsers expose ImageBitmap but reject camera images. Retain the original file. */
export async function decodeReceiptImage(file:File):Promise<ImageBitmap|HTMLImageElement>{
 if(typeof createImageBitmap==='function'){
  let expired=false;let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([
   Promise.resolve().then(()=>createImageBitmap(file,{imageOrientation:'from-image'})).then(bitmap=>{
    if(expired){bitmap.close();throw imageError();}return bitmap;
   }),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(imageError());},IMAGE_TIMEOUT_MS);}),
  ]);}catch{/* Fall back to the browser's native image decoder. */}finally{clearTimeout(timer);}
 }
 return new Promise((resolve,reject)=>{
  const image=new Image(),url=URL.createObjectURL(file);let settled=false;
  const clean=()=>{clearTimeout(timer);image.onload=null;image.onerror=null;URL.revokeObjectURL(url);};
  const fail=()=>{if(settled)return;settled=true;clean();image.src='';reject(imageError());};
  const timer=setTimeout(fail,IMAGE_TIMEOUT_MS);
  image.onload=()=>{if(settled)return;if(!image.naturalWidth||!image.naturalHeight){fail();return;}settled=true;clean();resolve(image);};
  image.onerror=fail;image.src=url;
 });
}

export function receiptCanvasBlob(canvas:HTMLCanvasElement,quality=.9):Promise<Blob>{
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Não foi possível preparar a foto a tempo. Tente novamente ou use a galeria.')),IMAGE_TIMEOUT_MS);
  try{canvas.toBlob(blob=>{clearTimeout(timer);if(blob)resolve(blob);else reject(imageError());},'image/jpeg',quality);}
  catch(error){clearTimeout(timer);reject(error);}
 });
}
