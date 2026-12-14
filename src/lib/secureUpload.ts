import { supabase } from '@/integrations/supabase/client';
import { getCorrelationId } from '@/lib/observability/correlation';
import { type UploadKind, validateUploadContent } from '@/lib/uploadPolicy';
import {requestWithDeadline} from '@/lib/requestWithDeadline';

interface SecureUploadRequest {
  tenantId: string;
  bucket: 'receipts' | 'occurrence-return-proofs' | 'pallet-return-proofs';
  folder: string;
  file: File;
  kind: UploadKind;
  evidence?: {
    requestId: string;
    slot: string;
    sha256: string;
  };
}

export async function uploadSecureFile(request: SecureUploadRequest): Promise<string> {
  await validateUploadContent(request.file, request.kind);
  const form = new FormData();
  form.set('tenant_id', request.tenantId);
  form.set('bucket', request.bucket);
  form.set('folder', request.folder);
  form.set('kind', request.kind);
  form.set('file', request.file, request.file.name);
  if (request.evidence) {
    form.set('request_id', request.evidence.requestId);
    form.set('file_slot', request.evidence.slot);
    form.set('sha256', request.evidence.sha256);
  }

  const { data, error } = await requestWithDeadline(signal=>supabase.functions.invoke('secure-upload', {
    headers: { 'x-correlation-id': getCorrelationId() },
    body: form,
    signal,
  }),request.evidence?60000:30000);
  if (error) {
    const source=error as {name?:unknown;message?:unknown;code?:unknown;status?:unknown;context?:Response|{status?:unknown}};
    let gatewayCode:unknown=source.code;
    if(!gatewayCode&&source.name==='FunctionsFetchError')gatewayCode='fetch_failed';
    if(!gatewayCode&&source.name==='FunctionsRelayError')gatewayCode='edge_relay_error';
    let retryAfterMs:number|undefined;
    if(source.context instanceof Response){
      const header=source.context.headers.get('retry-after');
      if(header){
        const seconds=/^\d+(?:\.\d+)?$/.test(header.trim())?Number(header):NaN;
        const wait=Number.isFinite(seconds)?seconds*1000:(/^[A-Z][a-z]{2},/.test(header.trim())&&/GMT$/.test(header.trim())?Date.parse(header):NaN)-Date.now();
        if(Number.isFinite(wait))retryAfterMs=Math.max(0,wait);
      }
      try{const body=await source.context.clone().json() as {error?:unknown};gatewayCode=body.error??gatewayCode;}catch{/* status remains available */}
    }
    const status=typeof source.status==='number'?source.status:source.context?.status??(source.name==='FunctionsRelayError'?503:undefined);
    const message=status===429?'O limite temporário de uploads foi atingido. Aguarde pelo menos um minuto e tente novamente.':'O upload seguro falhou. Tente novamente ou acione o suporte.';
    const wrapped=Object.assign(new Error(message),{
      code:typeof gatewayCode==='string'?gatewayCode:undefined,
      retryAfterMs,
      status,
    });
    throw wrapped;
  }
  if (!data || typeof data.path !== 'string') throw new Error('O gateway de upload retornou uma resposta inválida.');
  return data.path;
}

export async function removeSecureFiles(
  tenantId: string,
  bucket: SecureUploadRequest['bucket'],
  paths: string[],
) {
  if (paths.length === 0) return;
  const { error } = await supabase.functions.invoke('secure-upload', {
    headers: { 'x-correlation-id': getCorrelationId() },
    body: { action: 'cleanup', tenant_id: tenantId, bucket, paths },
  });
  if (error) throw new Error('Não foi possível remover os arquivos órfãos com segurança.');
}
