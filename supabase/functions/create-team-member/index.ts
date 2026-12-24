import { createClient } from "@supabase/supabase-js";
import { appOrigin, corsHeaders } from "../_shared/cors.ts";
import {assertPendingInternalAccount,findPendingInternalAccount} from './pending-link.ts';
declare const Deno:{env:{get:(name:string)=>string|undefined};serve:(handler:(req:Request)=>Promise<Response>)=>void};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if(req.method!=="POST")return new Response(JSON.stringify({error:"Método não permitido."}),{status:405,headers:{...corsHeaders,"Content-Type":"application/json"}});

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify the calling user via their JWT
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Client with caller's JWT to verify identity
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
    } = await callerClient.auth.getUser();
    if (!caller) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const {
      tenant_id,
      email,
      full_name,
      role,
      client_id,
      access_type,
      permissions,
      delivery,
    } = body;
    const manualLink=delivery==='activation_link';
    if((delivery!==undefined&&!['email','activation_link'].includes(delivery))||body.password!==undefined||body.new_password!==undefined)
      return new Response(JSON.stringify({error:"Cada colaborador deve definir a própria senha pelo link de ativação."}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});
    if(manualLink&&(role==='client'||typeof full_name!=='string'||full_name.trim().length<2||full_name.trim().length>200))
      return new Response(JSON.stringify({error:"Informe o nome completo e um perfil interno para criar o link de acesso."}),{status:400,headers:{...corsHeaders,"Content-Type":"application/json"}});

    if (!tenant_id || !email || !role) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: tenant_id, email, role" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (role === "driver" || (typeof email === "string" && email.trim().toLowerCase().endsWith("@usuario.com"))) {
      return new Response(JSON.stringify({ error: "Crie o acesso por usuário na tela de Motoristas." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!["admin", "operator", "client"].includes(role)) {
      return new Response(
        JSON.stringify({ error: "Invalid role" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const portalAccessTypes = ["full", "remitter", "recipient", "payer", "financial", "documents_only", "viewer"];
    if (role === "client" && (!client_id || !portalAccessTypes.includes(access_type))) {
      return new Response(
        JSON.stringify({ error: "Client portal invitation requires client_id and a valid access_type" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return new Response(
        JSON.stringify({ error: "Invalid email" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Admin client to verify caller is tenant admin and create user
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Verify caller is admin of this tenant
    const { data: membership } = await adminClient
      .from("tenant_memberships")
      .select("role")
      .eq("user_id", caller.id)
      .eq("tenant_id", tenant_id)
      .eq("active", true)
      .in("role", ["owner", "admin"])
      .maybeSingle();

    if (!membership) {
      return new Response(
        JSON.stringify({ error: "Not authorized. Admin invitation requires owner or admin role." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (role === "client") {
      const { data: portalClient } = await adminClient
        .from("clients")
        .select("id")
        .eq("id", client_id)
        .eq("tenant_id", tenant_id)
        .eq("active", true)
        .maybeSingle();
      if (!portalClient) {
        return new Response(
          JSON.stringify({ error: "Client not found in the selected tenant" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    if (!appOrigin) {
      return new Response(
        JSON.stringify({ error: "AGVLOG_APP_ORIGIN is required to send secure invitations" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Authorize exactly one auth.users insertion. The database trigger rejects
    // public signups and only accepts this short-lived, unguessable invite nonce.
    let existing:Awaited<ReturnType<typeof findPendingInternalAccount>>=null;
    if(manualLink){
      try{existing=await findPendingInternalAccount(adminClient,normalizedEmail,tenant_id,role);}
      catch(error){return new Response(JSON.stringify({error:(error as Error).message}),{status:409,headers:{...corsHeaders,"Content-Type":"application/json"}});}
    }
    const inviteNonce = crypto.randomUUID();
    const { error: authorizationError } = await adminClient.rpc("prepare_auth_invite_v2", {
      _email: normalizedEmail,
      _tenant_id: tenant_id,
      _invited_by: caller.id,
      _nonce: inviteNonce,
      _role: role,
      _client_id: role === "client" ? client_id : null,
      _access_type: role === "client" ? access_type : null,
      _permissions: role==='client'?Object.fromEntries(['can_view_financial','can_download_documents','can_open_occurrences','can_request_pickup','can_view_vehicle_live','can_view_driver_contact']
        .map(key=>[key,permissions?.[key]===true])):{},
    });

    if (authorizationError) {
      return new Response(
        JSON.stringify({ error: "Unable to authorize invitation" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Both delivery methods preserve invite-only creation and the atomic access
    // trigger. The activation link is verified only on the recipient's submit.
    const inviteOptions={
        data: {
          full_name: String(full_name || normalizedEmail).trim(),
          agvlog_invite_nonce: inviteNonce,
        },
        redirectTo: new URL("/set-password", appOrigin).toString(),
      };
    const generated=manualLink?await adminClient.auth.admin.generateLink({type:'invite',email:normalizedEmail,options:inviteOptions}):null;
    const { data: newUser, error: createError } =generated??await adminClient.auth.admin.inviteUserByEmail(normalizedEmail,inviteOptions);

    // This is a no-op when the trigger consumed the nonce. It closes the
    // authorization window immediately when Auth failed before inserting.
    await adminClient.rpc("cancel_auth_invite", {
      _email: normalizedEmail,
      _nonce: inviteNonce,
    });

    if (createError) {
      return new Response(
        JSON.stringify({ error: createError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if(!newUser?.user)return new Response(JSON.stringify({error:'A conta não foi confirmada. Atualize a equipe antes de tentar novamente.'}),{status:503,headers:{...corsHeaders,'Content-Type':'application/json'}});

    // The auth.users AFTER INSERT trigger creates the tenant membership or
    // portal access in the same database transaction as the invited account.
    const { data: linkedAccess, error: linkError } = role === "client"
      ? await adminClient.from("client_portal_access").select("id").eq("tenant_id", tenant_id).eq("user_id", newUser.user.id).maybeSingle()
      : await adminClient.from("tenant_memberships").select("id").eq("tenant_id", tenant_id).eq("user_id", newUser.user.id).maybeSingle();

    if (linkError || !linkedAccess) {
      // Never delete an existing identity as compensation for a read failure.
      return new Response(
        JSON.stringify({ error: linkError?.message || "Invitation access was not created atomically" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if(manualLink){
      try{
        if(!newUser.user||newUser.user.email?.toLowerCase()!==normalizedEmail)throw new Error('A identidade criada não foi confirmada.');
        await assertPendingInternalAccount(adminClient,newUser.user,tenant_id,role);
        const token=generated?.data.properties?.hashed_token;
        if(!token)throw new Error('O link de ativação não foi confirmado. Tente gerar novamente.');
        const activation=new URL('/set-password',appOrigin);
        activation.hash=new URLSearchParams({token_hash:token,type:'invite'}).toString();
        return new Response(JSON.stringify({success:true,invited:false,access_kind:'tenant_member',user_id:newUser.user.id,email:normalizedEmail,
          activation_url:activation.toString(),pending_existing:!!existing}),{status:200,headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}});
      }catch(error){return new Response(JSON.stringify({error:(error as Error).message}),{status:409,headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}});}
    }

    return new Response(
      JSON.stringify({
        success: true,
        invited: true,
        access_kind: role === "client" ? "client_portal" : "tenant_member",
        user_id: newUser.user.id,
        email: newUser.user.email,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error?err.message:'Não foi possível preparar o acesso.' }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
