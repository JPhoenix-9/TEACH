import {createHash} from 'node:crypto';

const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PRIVATE_LIBRARY='841710';
const TTL_SECONDS=60*60;

export function playbackEnabled(env=process.env){
  return Boolean(env.TEACH_BLUEPRINT_BUNNY_VIDEO_MAP && env.TEACH_BLUEPRINT_BUNNY_TOKEN_KEY);
}

export function signBlueprintEmbed(videoId,key,now=Date.now()){
  if(!UUID.test(videoId) || typeof key!=='string' || !key.trim()) throw new Error('Invalid Blueprint playback configuration');
  const expires=Math.floor(now/1000)+TTL_SECONDS;
  const token=createHash('sha256').update(key+videoId+String(expires)).digest('hex');
  const url=new URL('https://player.mediadelivery.net/embed/'+PRIVATE_LIBRARY+'/'+videoId);
  url.search=new URLSearchParams({token,expires:String(expires),autoplay:'false'});
  return url.toString();
}

export function createBlueprintPlaybackHandler({authorizeLesson,env=process.env,now=Date.now}){
  return async function POST(request){
    const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Vary':'Authorization'};
    const reply=(status,error)=>error?Response.json({error},{status,headers}):new Response(null,{status,headers});
    if(request.headers.get('sec-fetch-site')==='cross-site') return reply(403,'Open the lesson from TEACH.');
    if(!playbackEnabled(env)) return reply(204);
    const bearer=request.headers.get('authorization')?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];
    if(!bearer) return reply(401,'Sign in to watch this lesson.');
    const body=await request.json().catch(()=>null);
    const lessonId=typeof body?.lessonId==='string'?body.lessonId.toLowerCase():'';
    if(!UUID.test(lessonId)) return reply(400,'Choose a valid lesson.');
    try{
      const access=await authorizeLesson(bearer,lessonId);
      if(access==='signed-out') return reply(401,'Sign in to watch this lesson.');
      if(access!=='allowed') return reply(404,'This lesson is not available on your account.');
      const map=JSON.parse(env.TEACH_BLUEPRINT_BUNNY_VIDEO_MAP);
      if(!map || typeof map!=='object' || Array.isArray(map)) throw new Error('Invalid video map');
      if(!Object.hasOwn(map,lessonId)) return reply(204);
      const src=signBlueprintEmbed(map[lessonId],env.TEACH_BLUEPRINT_BUNNY_TOKEN_KEY,now());
      return Response.json({src},{headers});
    }catch{
      return reply(503,'Private video is temporarily unavailable.');
    }
  };
}
