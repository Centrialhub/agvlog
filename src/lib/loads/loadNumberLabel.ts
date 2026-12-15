/** Compact visual label only. Keep the complete number in storage and commands. */
export function formatLoadNumber(value:string|null|undefined):string {
 const full=value??'';
 return /^20\d{2}\d{4}$/.test(full)?full.slice(4):full;
}
