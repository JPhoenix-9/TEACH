import {packSize,packCheckout,settlePack} from './packs.mjs';
import {availablePlans, plans, subscriptionCheckout, billingPortal, processSubscriptionEvent} from './recurring.mjs';
export const ACCOUNT_ID='acct_1UTS0sEH2BoIIOEO';
const privateCouponId='teach_private_blueprint_gap_fulfillment_test';
const privateProduct='gap-bundle-k2';
const privateAmount=19899;
const origins=new Set(['https://teachforlove.com','https://www.teachforlove.com','https://teach-mocha.vercel.app']);
export function verifyPaidOrder(session,items,order,livemode=true,privateTestUser){
 if(livemode&&order.product_key.startsWith('gap-bundle-')&&!session.metadata?.teach_private_coupon)return false;
 return session.livemode===livemode&&session.mode==='payment'&&session.status==='complete'&&(session.metadata?.teach_private_coupon ? isPrivateFreeCheckout(session,order,privateTestUser) : session.payment_status==='paid')
  &&session.client_reference_id===order.id&&session.metadata?.teach_order_id===order.id
  &&session.metadata?.teach_user_id===order.user_id&&session.metadata?.teach_product_key===order.product_key
  &&session.currency===order.currency&&session.amount_subtotal===order.amount
  &&(!order.checkout_session_id||session.id===order.checkout_session_id)
  &&items.length===1&&items[0].quantity===1&&items[0].price?.id===order.price_id;
}
function isPrivateFreeCheckout(session,order,userId){
 return !!userId&&session.livemode===true&&order.user_id===userId&&order.product_key===privateProduct
  &&order.amount===privateAmount&&!!order.checkout_session_id&&session.id===order.checkout_session_id
  &&session.metadata?.teach_private_coupon===privateCouponId&&['no_payment_required','paid'].includes(session.payment_status)
  &&session.amount_total===0&&session.total_details?.amount_tax===0
  &&session.total_details?.amount_discount===order.amount;
}
export function createHandler({admin,Stripe,env, sandbox=null}){
 const livemode=sandbox===null;
 const privatePreviews=livemode?(env('TEACH_PRIVATE_CHECKOUT_PREVIEW')||'').split(',').filter(Boolean):[];
 const allowedOrigins=livemode?new Set([...origins,...privatePreviews]):new Set([sandbox.origin]);
 const accountId=livemode?ACCOUNT_ID:sandbox.accountId;
 const privateTestUser=livemode?env('TEACH_PRIVATE_CHECKOUT_USER_ID'):undefined;
 return async request=>{
  const origin=request.headers.get('origin');
  const cors=allowedOrigins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Vary':'Origin'}:{};
  const json=(body,status=200)=>Response.json(body,{status,headers:{...cors,'Cache-Control':'no-store'}});
  const action=new URL(request.url).pathname.split('/').pop();
  if(request.method==='OPTIONS')return new Response(null,{status:allowedOrigins.has(origin)?204:403,headers:cors});
  if(origin&&!allowedOrigins.has(origin))return json({error:'This website is not connected to checkout.'},403);
  let checkoutStage='start';
  try{
   if(!['status','checkout','cancel','webhook'].includes(action))return json({error:'Not found'},404);
   if(['checkout','cancel'].includes(action)&&request.method!=='POST'||action==='webhook'&&request.method!=='POST'||action==='status'&&request.method!=='GET')return json({error:'Method not allowed'},405);
   if(privatePreviews.includes(origin)&&action==='cancel')return json({error:'Open TEACH to manage an existing order.'},403);
   let user;
   if(['checkout','cancel'].includes(action)){
    if(!allowedOrigins.has(origin))return json({error:'Open checkout from TEACH.'},403);
    const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'');
    if(!token)return json({error:'Please sign in before purchasing.'},401);
    const auth=await admin.auth.getUser(token);
    if(auth.error||!auth.data.user?.email_confirmed_at)return json({error:'Sign in with a confirmed email before purchasing.'},401);
    user=auth.data.user;
   }
   let key, signing;
   if(livemode){
    const config=await admin.rpc('teach_billing_configuration');
    if(config.error)throw new Error('configuration_unavailable');
    key=env('STRIPE_SECRET_KEY')||config.data?.teach_stripe_secret_key;
    signing=env('STRIPE_WEBHOOK_SECRET')||config.data?.teach_stripe_webhook_secret;
   }else{
    key=env('TEACH_SANDBOX_STRIPE_KEY');
    signing=env('TEACH_SANDBOX_WEBHOOK_SECRET');
    if(!/^(sk|rk)_test_/.test(key||''))key=null;
   }
   if(!key||!signing)return action==='status'?json({ready:false}):json({error:'Checkout is being connected. No payment has been taken.'},503);
   const stripe=new Stripe(key,{apiVersion:'2026-09-30.endive',httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:2});
   if(action==='webhook'){
    let event;
    try{event=await stripe.webhooks.constructEventAsync(await request.text(),request.headers.get('stripe-signature')||'',signing,300,Stripe.createSubtleCryptoProvider());}
    catch{return json({error:'Invalid webhook signature.'},400);}
    if(event.livemode!==livemode||event.account&&event.account!==accountId)return json({error:'Wrong Stripe account or environment.'},400);
    if (['invoice.paid','customer.subscription.deleted'].includes(event.type)) {
      await processSubscriptionEvent({event,admin,stripe});
      return json({received:true});
    }
    if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type))return json({received:true});
    const session=await stripe.checkout.sessions.retrieve(event.data.object.id);
    if(session.metadata?.teach_pack){await settlePack({session,admin,stripe,livemode});return json({received:true});}
    if(session.metadata?.teach_order_id==null)return json({received:true});
    const result=await admin.from('teach_orders').select('*').eq('id',session.metadata.teach_order_id).maybeSingle();
    if(result.error||!result.data)throw new Error('order_unavailable');
    const order=result.data;
    if(['checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type)){
     if(session.id===order.checkout_session_id&&session.payment_status!=='paid'){
      const changed=await admin.from('teach_orders').update({state:event.type.endsWith('expired')?'expired':'failed'}).eq('id',order.id).eq('state','reserved');
      if(changed.error)throw new Error('order_update_failed');
     }
     return json({received:true});
    }
    if(session.payment_status!=='paid'&&!session.metadata?.teach_private_coupon)return json({received:true});
    const lineItems=await stripe.checkout.sessions.listLineItems(session.id,{limit:2});
    if(!verifyPaidOrder(session,lineItems.data,order,livemode,privateTestUser))return json({error:'Paid order validation failed.'},400);
    const fulfilled=await admin.rpc('fulfill_teach_order',{p_order:order.id,p_session:session.id,p_price:order.price_id,p_amount:order.amount,p_event:event.id});
    if(fulfilled.error)throw new Error('fulfillment_failed');
    return json({received:true});
   }
   const account=await stripe.accounts.retrieve();
   if(account.id!==accountId||!account.charges_enabled)return action==='status'?json({ready:false}):json({error:'TEACH payment setup needs attention. No payment has been taken.'},503);
   if(action==='status')return json({ready:true,...(packSize(env)?{packCredits:packSize(env)}:{}),plans:availablePlans(env),manageSubscriptions:!!env('TEACH_PORTAL_CONFIG'),transcriptReady:env('TRANSCRIPT_CHECKOUT_ENABLED')==='true'});
   if(action==='cancel'){
    const pending=await admin.from('teach_orders').select('*').eq('user_id',user.id).eq('state','reserved').like('product_key','gap-%').limit(1).maybeSingle();
    if(pending.error)throw new Error('pending_order_unavailable');
    if(!pending.data)return json({cancelled:true});
    if(!pending.data.checkout_session_id)return json({error:'Checkout is still being prepared. Please try again in a moment.'},409);
    const existing=await stripe.checkout.sessions.retrieve(pending.data.checkout_session_id);
    if(existing.status==='complete')return json({error:'That payment is already processing. Please wait for confirmation rather than purchasing again.'},409);
    if(existing.status==='open')await stripe.checkout.sessions.expire(existing.id);
    const updated=await admin.from('teach_orders').update({state:'expired',checkout_url:null}).eq('id',pending.data.id).eq('state','reserved');
    if(updated.error)throw new Error('cancel_order_failed');
    return json({cancelled:true});
   }
   const body=await request.json();
   if(typeof body.product!=='string'||Object.keys(body).some(k=>k!=='product'))return json({error:'Choose a valid TEACH product.'},400);
   const privateCheckout=livemode&&body.product===privateProduct&&!!privateTestUser&&user.id===privateTestUser;
   if(privatePreviews.includes(origin)&&!privateCheckout)return json({error:'This preview is only for the private checkout test.'},403);
   if(body.product==='activity-pack')return await packCheckout({admin,stripe,user,json,env});
   if (plans.has(body.product)) {
     return await subscriptionCheckout({stripe, admin, user, env, name:body.product, json});
   }
   if (['manage-planner','manage-activity-generator'].includes(body.product)) {
     return await billingPortal({stripe, admin, user, env, product:body.product.slice(7), json});
   }
   if(body.product.startsWith('gap-bundle-')&&livemode&&!privateCheckout)return json({error:'The combined offer is still being tested.'},503);
   if(body.product==='transcript-architect'&&env('TRANSCRIPT_CHECKOUT_ENABLED')!=='true')return json({error:'Transcript Architect purchases are being prepared. No payment has been taken.'},503);
   const reserved=await admin.rpc('reserve_teach_order',{p_user:user.id,p_key:body.product,p_origin:origin});
   if(reserved.error){
    const messages={profile_required:'Complete your family profile before purchasing.',already_owned:'This product is already in your Resources.',unknown_product:'Choose a valid TEACH product.',finish_pending_blueprint_gap_order:'Finish or cancel your open Blueprint and GAP checkout before starting another purchase.',bundle_requires_first_gap:'This offer is for your first GAP package when you buy the complete Blueprint.',finish_pending_gap_order:'You have another unfinished GAP checkout. Return to that grade band to finish it, or wait for that checkout to expire before switching.'};
    const reason=Object.keys(messages).find(k=>reserved.error.message?.includes(k));
    return json({error:messages[reason]||'We couldn’t prepare your order. Please try again.',code:reason},409);
   }
   const order=Array.isArray(reserved.data)?reserved.data[0]:reserved.data;
   if(order.checkout_url){
    if(privateCheckout){
     const existing=await stripe.checkout.sessions.retrieve(order.checkout_session_id);
     if(existing.status!=='open'||existing.amount_total!==0||
       existing.metadata?.teach_private_coupon!==privateCouponId)throw new Error('invalid_private_checkout');
    }
    return json({url:order.checkout_url});
   }
   if(privateCheckout){
    if(order.amount!==privateAmount||order.product_key!==privateProduct)throw new Error('invalid_private_order');
    const coupon=await stripe.coupons.retrieve(privateCouponId);
    if(!coupon.valid||coupon.livemode!==true||coupon.percent_off!==100||coupon.max_redemptions!==1||
      coupon.times_redeemed!==0||coupon.duration!=='once')throw new Error('invalid_private_coupon');
   }
   const catalog=await admin.from('teach_price_catalog').select('*').eq('product_key',order.product_key).single();
   const price=await stripe.prices.retrieve(order.price_id,{expand:['product']});
   if(catalog.error||price.product?.id!==catalog.data.product_id||!price.product.active||!price.active||price.type!=='one_time'||price.currency!==order.currency||price.unit_amount!==order.amount)throw new Error('price_mismatch');
   if(!livemode&&price.livemode!==false)throw new Error('stripe_environment_mismatch');
   const metadata={teach_order_id:order.id,teach_user_id:user.id,teach_product_key:order.product_key,...(order.product_key==='transcript-architect'?{}:{teach_refund_policy:'seven_day_v1'})};
   if(privateCheckout)metadata.teach_private_coupon=privateCouponId;
   checkoutStage=privateCheckout?'private_session_create':'session_create';
   const session=await stripe.checkout.sessions.create({
    ...(privateCheckout?{managed_payments:{enabled:false},discounts:[{coupon:privateCouponId}]}:{}),
    ...(order.product_key==='transcript-architect'?{}:{custom_text:{submit:{message:'7-day money-back guarantee: request a full refund within 7 days of purchase through TEACH Contact & Help, even after downloading or starting lessons.'}}}),
    mode:'payment',line_items:[{price:order.price_id,quantity:1}],client_reference_id:order.id,customer_email:user.email,
    metadata,expires_at:privateCheckout?Math.floor(Date.now()/1000)+31*60:Math.floor(new Date(order.expires_at).getTime()/1000),
    ...(privateCheckout?{}:{payment_intent_data:{metadata},integration_identifier:'teach_web_'+order.id.replaceAll('-','').slice(-8).replace(/[0-9]/g,d=>String.fromCharCode(97+Number(d)))}),
    success_url:`${order.return_origin}/purchase-complete?order=${order.id}`,
    cancel_url:order.product_key==='transcript-architect'?`${order.return_origin}/generators/transcript`:order.product_key.startsWith('gap-')?`${order.return_origin}/curriculum/gap/enroll?product=${order.product_key.replace(/^gap-bundle-/,'gap-')}`:`${order.return_origin}/blueprint/enroll?product=${order.product_key}`
   },{idempotencyKey:(privateCheckout?'teach_private_v2_':'teach_order_')+order.id});
   checkoutStage=privateCheckout?'private_session_validate':'session_save';
   if(privateCheckout&&(session.amount_total!==0||session.total_details?.amount_discount!==order.amount)){
    if(session.status==='open')await stripe.checkout.sessions.expire(session.id);
    throw new Error('private_checkout_not_free');
   }
   if(!livemode&&session.livemode!==false)throw new Error('stripe_environment_mismatch');
   const saved=await admin.from('teach_orders').update({checkout_session_id:session.id,checkout_url:session.url}).eq('id',order.id).eq('state','reserved');
   if(saved.error||!session.url)throw new Error('session_save_failed');
   return json({url:session.url});
  }catch(error){
   // Do not log request headers, tokens, raw webhook bodies or provider errors.
   console.error('TEACH commerce request failed:',action,checkoutStage,error instanceof Error?error.name:'error',typeof error?.code==='string'&&/^[a-z_]+$/.test(error.code)?error.code:'none');
   return json({error:'We couldn’t complete that request. Please try again or contact TEACH.'},500);
  }
 };
}
