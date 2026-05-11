'use server';
import { revalidatePath } from 'next/cache';
import { getServerSupabase } from '@/lib/supabase-server';

export async function setDisabled(id: string, disabled: boolean) {
  const sb = getServerSupabase();
  const { error } = await sb.from('songs').update({ disabled }).eq('id', id);
  if (error) throw error;
  revalidatePath('/admin/songs');
}
