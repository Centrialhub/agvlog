export type PasswordLink={kind:'none'}|{kind:'error';code:string}|{kind:'otp';token:string;type:'invite'|'recovery'}|
  {kind:'session';accessToken:string;refreshToken:string};
const fields=['token_hash','type','access_token','refresh_token','code','error','error_code','error_description','expires_at','expires_in','token_type'];

export function readPasswordLink(href:string):PasswordLink{
  const url=new URL(href),hash=new URLSearchParams(url.hash.slice(1));
  const get=(key:string)=>hash.get(key)||url.searchParams.get(key)||'';
  const type=get('type');
  if(url.pathname!=='/set-password'&&!['invite','recovery'].includes(type)
    &&!(['/','/auth'].includes(url.pathname)&&(get('error')||get('error_code'))))return {kind:'none'};
  if(fields.some(key=>new Set([...hash.getAll(key),...url.searchParams.getAll(key)]).size>1))return {kind:'error',code:'ambiguous_link'};
  if(get('error')||get('error_code')||get('error_description'))return {kind:'error',code:get('error_code')||'invalid_link'};
  if(type==='invite'||type==='recovery'){
    const token=get('token_hash');
    if(token&&token.length>=20&&token.length<=512&&/^[A-Za-z0-9_-]+$/.test(token))return {kind:'otp',token,type};
    const accessToken=get('access_token'),refreshToken=get('refresh_token');
    if(accessToken&&refreshToken&&accessToken.length<=16384&&refreshToken.length<=4096)return {kind:'session',accessToken,refreshToken};
    return {kind:'error',code:'incomplete_link'};
  }
  return get('code')||get('token_hash')||get('access_token')?{kind:'error',code:'unsupported_link'}:{kind:'none'};
}

// Capture before the shared Auth SDK initializes. Credentials stay in memory,
// never in localStorage or telemetry URLs. Only /set-password uses isolation.
export const initialPasswordLink:PasswordLink=typeof window==='undefined'?{kind:'none'}:readPasswordLink(window.location.href);
export function preparePasswordLinkRoute(){
  if(typeof window==='undefined')return false;
  const url=new URL(window.location.href);
  const handled=url.pathname==='/set-password'||initialPasswordLink.kind!=='none';
  if(!handled)return false;
  url.pathname='/set-password';for(const field of fields)url.searchParams.delete(field);url.hash='';
  window.history.replaceState(window.history.state,'',url.pathname+url.search);
  return true;
}
