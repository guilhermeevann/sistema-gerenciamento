import { supabase } from '@/lib/supabase';

// Chamada pelo cron da Vercel (vercel.json) todo domingo às 00:00 de Brasília (03:00 UTC).
// Apaga só as tarefas avulsas (type = 'extra'); rotinas diárias e fixas semanais continuam.
// A Vercel envia "Authorization: Bearer <CRON_SECRET>" quando a variável existe no projeto.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'não autorizado' }, { status: 401 });
  }

  const { data, error } = await supabase.from('tasks').delete().eq('type', 'extra').select('id');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ removidas: data?.length ?? 0 });
}
