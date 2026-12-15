import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createBlueprintPlaybackHandler,signBlueprintEmbed} from '../app/lib/blueprint-playback.mjs';

const lesson='11111111-2222-4333-8444-555555555555';
const video='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const key='only-a-synthetic-test-key';
const now=1800000000000;
const env={TEACH_BLUEPRINT_BUNNY_TOKEN_KEY:key,TEACH_BLUEPRINT_BUNNY_VIDEO_MAP:JSON.stringify({[lesson]:video})};
const request=(headers={},body={lessonId:lesson})=>new Request('https://test.invalid/api/blueprint/playback',{method:'POST',headers,body:JSON.stringify(body)});

test('signs only the fixed private library using Bunny’s documented SHA256 format',()=>{
  const url=new URL(signBlueprintEmbed(video,key,now)),expires=(now/1000)+3600;
  assert.equal(url.origin,'https://player.mediadelivery.net');
  assert.equal(url.pathname,'/embed/841710/'+video);
  assert.equal(url.searchParams.get('expires'),String(expires));
  assert.equal(url.searchParams.get('token'),createHash('sha256').update(key+video+expires).digest('hex'));
  assert.equal(url.href.includes(key),false);
});

test('requires the caller’s authorization and never signs a client-supplied video',async()=>{
  let checks=0;
  const handler=createBlueprintPlaybackHandler({env,now:()=>now,authorizeLesson:async(token,id)=>{
    checks++;
    assert.equal(id,lesson);
    return token==='owner'?'allowed':token==='expired'?'signed-out':'denied';
  }});
  assert.equal((await handler(request())).status,401);
  assert.equal((await handler(request({authorization:'Bearer owner','sec-fetch-site':'cross-site'}))).status,403);
  assert.equal((await handler(request({authorization:'Bearer owner'},{lessonId:'invalid'}))).status,400);
  assert.equal(checks,0);
  assert.equal((await handler(request({authorization:'Bearer expired'}))).status,401);
  assert.equal((await handler(request({authorization:'Bearer other-module'}))).status,404);
  const ok=await handler(request({authorization:'Bearer owner'},{lessonId:lesson,videoId:'client-video'}));
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get('cache-control'),'private, no-store');
  assert.equal((await ok.json()).src,signBlueprintEmbed(video,key,now));
});

test('unconfigured and unmapped lessons keep legacy playback; errors fail closed',async()=>{
  const authorizeLesson=async()=> 'allowed';
  const auth={authorization:'Bearer owner'};
  assert.equal((await createBlueprintPlaybackHandler({env:{},authorizeLesson})(request(auth))).status,204);
  assert.equal((await createBlueprintPlaybackHandler({env:{...env,TEACH_BLUEPRINT_BUNNY_VIDEO_MAP:'{}'},authorizeLesson})(request(auth))).status,204);
  assert.equal((await createBlueprintPlaybackHandler({env:{...env,TEACH_BLUEPRINT_BUNNY_VIDEO_MAP:'{'},authorizeLesson})(request(auth))).status,503);
  assert.equal((await createBlueprintPlaybackHandler({env,authorizeLesson:async()=>{throw Error('db unavailable');}})(request(auth))).status,503);
});
