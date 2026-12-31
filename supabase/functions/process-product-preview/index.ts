import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Worker Edge Function: processa fila background_jobs (job_type = 'generate_preview')
 * Grava exclusivamente no bucket product-previews usando service_role e registra em product_media.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const { storeId, productId, previewBytesBase64, mimeType } = (await req.json()) as {
      storeId: string;
      productId: string;
      previewBytesBase64: string;
      mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    };

    if (!storeId || !productId || !previewBytesBase64) {
      return new Response(JSON.stringify({ error: 'Parâmetros obrigatórios ausentes' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png';
    const previewPath = `${storeId}/${productId}/preview-${Date.now()}.${ext}`;
    const binary = Uint8Array.from(atob(previewBytesBase64), (c) => c.charCodeAt(0));

    // Remove prévias anteriores do mesmo produto para evitar acúmulo no bucket e duplicidade na vitrine
    const { data: existingPreviews } = await admin
      .from('product_media')
      .select('id, storage_path')
      .eq('store_id', storeId)
      .eq('product_id', productId)
      .eq('media_kind', 'preview');

    const { error: upErr } = await admin.storage
      .from('product-previews')
      .upload(previewPath, binary, { contentType: mimeType, upsert: false });

    if (upErr) throw new Error(upErr.message);

    if (existingPreviews && existingPreviews.length > 0) {
      const oldPaths = existingPreviews.map((m) => m.storage_path).filter(Boolean);
      if (oldPaths.length > 0) {
        await admin.storage.from('product-previews').remove(oldPaths);
      }
      const oldIds = existingPreviews.map((m) => m.id);
      await admin.from('product_media').delete().in('id', oldIds).eq('store_id', storeId);
    }

    const { data: media, error: dbErr } = await admin
      .from('product_media')
      .insert({
        store_id: storeId,
        product_id: productId,
        storage_path: previewPath,
        media_kind: 'preview',
        mime_type: mimeType,
        processing_status: 'ready',
        sort_order: 0,
      })
      .select()
      .single();

    if (dbErr) throw new Error(dbErr.message);

    return new Response(JSON.stringify({ media }), {
      status: 201,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erro interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
