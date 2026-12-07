/** Keep background trip prefetches from starving the active delivery and Auth. */
let active=0;
const waiting:Array<()=>void>=[];
async function limited<R>(read:()=>Promise<R>,signal?:AbortSignal):Promise<R>{
  await new Promise<void>(resolve=>{if(active<2){active++;resolve();}else waiting.push(resolve);});
  try {if(signal?.aborted)throw new DOMException('Delivery prefetch cancelled','AbortError');return await read();}
  finally {const next=waiting.shift();if(next)next();else active--;}
}
export async function mapDeliveryReads<T, R>(values: readonly T[], read: (value: T) => Promise<R>, signal?:AbortSignal): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let next = 0, failed = false;
  await Promise.all(Array.from({length: Math.min(2, values.length)}, async () => {
    while (!failed && next < values.length) {
      const index = next++;
      try { results[index] = await limited(()=>read(values[index]),signal); } catch (error) { failed = true; throw error; }
    }
  }));
  return results;
}
