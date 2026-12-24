/** Complete reads use bounded requests; abort/error never returns a partial report. */
export async function readTraceabilityPages<T extends {id:string}>(
  fetchPage:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>,
  signal:AbortSignal,onProgress?:(loaded:number)=>void,pageSize=200,
):Promise<T[]>{
  if(!Number.isInteger(pageSize)||pageSize<1||pageSize>1000)throw new Error('Tamanho de lote inválido.');
  const rows:T[]=[],seen=new Set<string>();
  for(let from=0;;from+=pageSize){
    signal.throwIfAborted();
    const {data,error}=await fetchPage(from,from+pageSize-1);
    signal.throwIfAborted();if(error)throw error;
    const page=data??[];
    for(const row of page){
      if(seen.has(row.id))throw new Error('Os dados mudaram durante a consulta. Atualize a pesquisa antes de exportar.');
      seen.add(row.id);rows.push(row);
    }
    onProgress?.(rows.length);
    if(page.length<pageSize)return rows;
  }
}

export async function readTraceabilityRelated<T extends {id:string}>(ids:string[],
  fetchPage:(ids:string[],from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>,signal:AbortSignal):Promise<T[]>{
  const rows:T[]=[];
  for(let index=0;index<ids.length;index+=50){
    rows.push(...await readTraceabilityPages((from,to)=>fetchPage(ids.slice(index,index+50),from,to),signal));
  }
  return rows;
}
