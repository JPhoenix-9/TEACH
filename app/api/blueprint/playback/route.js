import {createClient} from '@supabase/supabase-js';
import {supabaseProjectUrl,supabasePublishableKey} from '../../../lib/supabase-config.mjs';
import {createBlueprintPlaybackHandler} from '../../../lib/blueprint-playback.mjs';

export const runtime='nodejs';

async function authorizeLesson(bearer,lessonId){
  const client=createClient(supabaseProjectUrl,supabasePublishableKey,{
    global:{headers:{Authorization:'Bearer '+bearer}},
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  });
  const {data,error}=await client.auth.getUser(bearer);
  if(error && ![401,403].includes(error.status)) throw error;
  if(error || !data.user || data.user.is_anonymous) return 'signed-out';
  // The query uses the caller’s JWT, so the existing module-specific RLS still applies.
  const lesson=await client.from('teach_blueprint_lessons').select('source_step_id')
    .eq('source_step_id',lessonId).eq('published',true).maybeSingle();
  if(lesson.error) throw lesson.error;
  return lesson.data?'allowed':'denied';
}

export const POST=createBlueprintPlaybackHandler({authorizeLesson});
