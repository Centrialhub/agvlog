import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizePortalCnpj, validatePortalNewPassword } from '../_shared/portalCnpjCredentials.ts';
const unavailable = 'Primeiro acesso indisponível. Confira o CNPJ e a senha inicial. Se já criou sua senha, volte e entre com ela; caso contrário, procure a operação.';
export function createPortalCnpjActivationHandler(client: SupabaseClient, cors: Readonly<Record<string, string>>) {
  return async (request: Request): Promise<Response> => {
    const headers = { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const reply = (value: object, status = 200) => new Response(JSON.stringify(value), { status, headers });
    if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (request.method !== 'POST') return reply({ error: 'Método não permitido.' }, 405);
    const origin = request.headers.get('origin');
    if (origin && origin !== cors['Access-Control-Allow-Origin']) return reply({ error: 'Origem não permitida.' }, 403);
    if (Number(request.headers.get('content-length') || 0) > 2048) return reply({ error: 'Requisição inválida.' }, 400);
    let cnpj: string, initial: string, password: string;
    try {
      const text = await request.text();
      if (text.length > 2048) return reply({ error: 'Requisição inválida.' }, 400);
      const body = JSON.parse(text) as Record<string, unknown>;
      if (typeof body.cnpj !== 'string' || typeof body.initial_password !== 'string' || typeof body.new_password !== 'string') return reply({ error: 'Preencha os dados de acesso.' }, 400);
      cnpj = normalizePortalCnpj(body.cnpj); initial = body.initial_password; password = body.new_password;
      validatePortalNewPassword(password, cnpj);
    } catch (cause) {
      return reply({ error: cause instanceof SyntaxError ? 'Requisição inválida.' : cause instanceof Error ? cause.message : 'Dados inválidos.' }, 400);
    }
    const nonce = crypto.randomUUID();
    try {
      const claim = await client.rpc('claim_portal_cnpj_enrollment_v1', { _cnpj: cnpj, _initial: initial, _nonce: nonce });
      if (claim.error || claim.data?.ok !== true) return reply({ error: unavailable }, 400);
      const expectedEmail = `${cnpj}@cliente.agvlog.invalid`;
      if (claim.data.email !== expectedEmail) throw new Error('Invalid enrollment contract');
      const created = await client.auth.admin.createUser({
        email: expectedEmail, password, email_confirm: true,
        user_metadata: { full_name: `Cliente ${cnpj}`, agvlog_invite_nonce: nonce },
      });
      if (created.error || !created.data.user) return reply({ error: 'Não foi possível criar a senha. Confira os requisitos da senha e tente novamente. Se já salvou sua senha, volte e tente entrar com ela.' }, 400);
      // The existing invitation trigger attaches read-only access; the new AFTER
      // trigger consumes enrollment in that same Auth transaction. No bootstrap JWT.
      return reply({ success: true });
    } catch {
      return reply({ error: 'Não foi possível concluir o primeiro acesso. Tente entrar com a senha escolhida ou procure a operação.' }, 503);
    } finally {
      // Compare-and-swap cleanup cannot release another concurrent activation.
      try { await client.rpc('release_portal_cnpj_enrollment_v1', { _cnpj: cnpj, _nonce: nonce }); } catch { /* nonce expires without granting access */ }
    }
  };
}
