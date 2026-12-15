// Edge Function: supabase-monitor
// Devuelve métricas de uso de Supabase (DB, Auth, Storage, conexiones)
// Acceso: solo Rector o Admin General activo y con doble factor (AAL2)
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

/** Lee el claim `aal` del JWT (ya validado por auth.getUser). */
function jwtAal(jwt: string): string {
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return String(payload.aal ?? '');
  } catch {
    return '';
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace('Bearer ', '').trim();

    // Verificar sesión con anon key + JWT del usuario
    const anonClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await anonClient.auth.getUser(jwt);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'No autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verificar que el usuario tenga perfil activo en GestiNOVA (tabla: profiles, campo: activo)
    const { data: profile, error: profileError } = await anonClient
      .from('profiles')
      .select('role, activo')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return new Response(JSON.stringify({ error: 'Perfil de usuario no encontrado' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!profile.activo || jwtAal(jwt) !== 'aal2' || !['admin', 'rector'].includes(profile.role)) {
      return new Response(JSON.stringify({ error: 'Solo el Rector o el Admin General, con doble factor, pueden ver el monitoreo' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Usar service role para llamar las funciones RPC de monitoreo
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const [dbSizeRes, tableSizeRes, connRes, usersRes, storageRes] = await Promise.all([
      adminClient.rpc('monitor_get_db_size'),
      adminClient.rpc('monitor_get_table_sizes'),
      adminClient.rpc('monitor_get_active_connections'),
      adminClient.rpc('monitor_get_auth_users_count'),
      adminClient.rpc('monitor_get_storage_stats'),
    ]);
    const { data: bucketsRpc } = await adminClient.rpc('monitor_get_buckets');

    return new Response(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        database: {
          total_size_bytes: dbSizeRes.data?.size_bytes ?? 0,
          total_size_pretty: dbSizeRes.data?.size_pretty ?? '0 bytes',
        },
        tables: tableSizeRes.data ?? [],
        connections: {
          active: connRes.data?.active_count ?? 0,
          idle:   connRes.data?.idle_count   ?? 0,
          total:  connRes.data?.total_count  ?? 0,
        },
        auth: {
          total_users:       usersRes.data?.total_users       ?? 0,
          confirmed_users:   usersRes.data?.confirmed_users   ?? 0,
          unconfirmed_users: usersRes.data?.unconfirmed_users ?? 0,
        },
        storage: {
          total_files:       storageRes.data?.total_files       ?? 0,
          total_size_bytes:  storageRes.data?.total_size_bytes  ?? 0,
          total_size_pretty: storageRes.data?.total_size_pretty ?? '0 bytes',
          buckets: bucketsRpc ?? [],
        },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error interno';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
