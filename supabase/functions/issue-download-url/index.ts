import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const { grantId, guestAccessToken } = (await req.json()) as {
      grantId: string;
      guestAccessToken?: string;
    };

    if (!grantId) {
      return new Response(JSON.stringify({ error: 'grantId obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Valida posse por guest token ou JWT autenticado antes de consumir grant
    const { data: grantInfo } = await admin
      .from('download_grants')
      .select('id, store_id, order_item_id, commission_deliverable_id, customer_id')
      .eq('id', grantId)
      .maybeSingle();

    if (!grantInfo) {
      return new Response(JSON.stringify({ error: 'Grant não encontrado' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let authorized = false;
    if (guestAccessToken && grantInfo.order_item_id) {
      const tokenHash = await sha256Hex(guestAccessToken);
      const { data: orderItem } = await admin
        .from('order_items')
        .select('order_id')
        .eq('id', grantInfo.order_item_id)
        .maybeSingle();

      if (orderItem?.order_id) {
        const { data: orderObj } = await admin
          .from('orders')
          .select('guest_access_token_hash, guest_access_expires_at')
          .eq('id', orderItem.order_id)
          .maybeSingle();

        if (
          orderObj?.guest_access_token_hash === tokenHash &&
          orderObj?.guest_access_expires_at &&
          new Date(orderObj.guest_access_expires_at) > new Date()
        ) {
          authorized = true;
        }
      }
    } else if (guestAccessToken && grantInfo.commission_deliverable_id) {
      const tokenHash = await sha256Hex(guestAccessToken);
      const { data: deliv } = await admin
        .from('commission_deliverables')
        .select('commission_request_id')
        .eq('id', grantInfo.commission_deliverable_id)
        .maybeSingle();

      if (deliv?.commission_request_id) {
        const { data: reqObj } = await admin
          .from('commission_requests')
          .select('guest_access_token_hash, guest_access_expires_at')
          .eq('id', deliv.commission_request_id)
          .maybeSingle();

        if (
          reqObj?.guest_access_token_hash === tokenHash &&
          reqObj?.guest_access_expires_at &&
          new Date(reqObj.guest_access_expires_at) > new Date()
        ) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (authHeader.startsWith('Bearer ')) {
        const userClient = createClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: userData } = await userClient.auth.getUser();
        const authEmail = userData.user?.email?.trim().toLowerCase();
        if (userData.user) {
          const { data: cust } = await admin
            .from('customers')
            .select('id, user_id, email_normalized')
            .eq('id', grantInfo.customer_id)
            .maybeSingle();
          if (
            cust &&
            (cust.user_id === userData.user.id || (authEmail && cust.email_normalized === authEmail))
          ) {
            authorized = true;
          }
        }
      }
    }

    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Não autorizado para este download' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let bucketName = 'product-originals';
    let fileRows: Array<{ storage_path: string; file_name: string }> = [];

    if (grantInfo.commission_deliverable_id) {
      bucketName = 'commission-deliverables';
      const { data: delivFile } = await admin
        .from('commission_deliverables')
        .select('storage_path, file_name')
        .eq('id', grantInfo.commission_deliverable_id)
        .maybeSingle();
      if (delivFile) fileRows = [delivFile];
    } else {
      // Busca arquivo original privado do item ANTES de consumir o contador
      const { data: item } = await admin
        .from('order_items')
        .select('product_id, metadata_snapshot')
        .eq('id', grantInfo.order_item_id)
        .maybeSingle();

      if (!item?.product_id) {
        return new Response(JSON.stringify({ error: 'Item do pedido não encontrado' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const snapFiles = (item.metadata_snapshot as { bundle_items_snapshot?: Array<{ id?: string; product_id?: string }> } | null)?.bundle_items_snapshot;

      if (Array.isArray(snapFiles) && snapFiles.length > 0) {
        const fileIds = snapFiles.map((s) => s.id).filter(Boolean) as string[];
        if (fileIds.length > 0) {
          const { data: bundleFiles } = await admin
            .from('product_files')
            .select('storage_path, file_name')
            .in('id', fileIds);
          fileRows = bundleFiles ?? [];
        }
      } else {
        const { data: activeFiles } = await admin
          .from('product_files')
          .select('storage_path, file_name, file_role, version')
          .eq('product_id', item.product_id)
          .eq('status', 'ready')
          .order('version', { ascending: false });

        // Seleciona o arquivo ativo mais recente para cada papel ('main' e 'psd')
        const seenRoles = new Set<string>();
        for (const f of activeFiles ?? []) {
          const role = (f as { file_role?: string }).file_role ?? 'main';
          if (!seenRoles.has(role)) {
            seenRoles.add(role);
            fileRows.push({ storage_path: f.storage_path, file_name: f.file_name });
          }
        }
      }
    }

    if (fileRows.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Nenhum arquivo original foi enviado para este item ainda.' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Consome atomicamente no PostgreSQL
    const { data: consumed, error: consumeErr } = await admin.rpc('consume_download_grant', {
      p_grant_id: grantId,
    });

    if (consumeErr || !consumed) {
      return new Response(JSON.stringify({ error: consumeErr?.message ?? 'Download negado' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const publicBaseUrl = Deno.env.get('PUBLIC_SUPABASE_URL') ?? 'http://127.0.0.1:54321';
    const signedFiles: Array<{ fileName: string; signedUrl: string }> = [];

    for (const f of fileRows) {
      const { data: signed, error: signErr } = await admin.storage
        .from(bucketName)
        .createSignedUrl(f.storage_path, 60, { download: f.file_name });
      if (!signErr && signed) {
        const browserUrl = signed.signedUrl.startsWith('http://kong:8000')
          ? signed.signedUrl.replace('http://kong:8000', publicBaseUrl)
          : signed.signedUrl;
        signedFiles.push({ fileName: f.file_name, signedUrl: browserUrl });
      }
    }

    if (signedFiles.length === 0) {
      return new Response(JSON.stringify({ error: 'Erro ao gerar URL de download' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        signedUrl: signedFiles[0].signedUrl,
        files: signedFiles,
        expiresInSeconds: 60,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
