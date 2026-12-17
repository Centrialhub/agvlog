/** Independent evidence reads run together; stop lookup depends only on trips. */
export async function hydrateTraceabilityEvidence<P,E,T extends {id:string},S>(input:{
 documentIds:string[];loadIds:string[];
 proofs:(ids:string[])=>Promise<P[]>;events:(ids:string[])=>Promise<E[]>;
 trips:(ids:string[])=>Promise<T[]>;stops:(ids:string[])=>Promise<S[]>;
}){
 const trips=input.loadIds.length?input.trips(input.loadIds):Promise.resolve([] as T[]);
 const [proofs,events,tripRows,stops]=await Promise.all([
  input.documentIds.length?input.proofs(input.documentIds):Promise.resolve([] as P[]),
  input.loadIds.length?input.events(input.loadIds):Promise.resolve([] as E[]),
  trips,
  trips.then(rows=>rows.length?input.stops([...new Set(rows.map(row=>row.id))]):Promise.resolve([] as S[])),
 ]);
 return {proofs,events,trips:tripRows,stops};
}
