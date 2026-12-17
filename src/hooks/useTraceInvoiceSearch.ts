import {useEffect,useState} from 'react';
/** Batch typing, but submit pasted/finished numbers immediately on Enter. */
export function useTraceInvoiceSearch(input:string){
 const [value,setValue]=useState(input.trim());
 useEffect(()=>{const timer=setTimeout(()=>setValue(input.trim()),200);return()=>clearTimeout(timer);},[input]);
 return {value,pending:value!==input.trim(),flush:()=>setValue(input.trim())};
}
