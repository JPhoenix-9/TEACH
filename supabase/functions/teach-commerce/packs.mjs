// No quantity default. Enable only after metering and cost review.
export function packSize(env) {
 const n=Number(env('ACTIVITY_PACK_CREDITS'));
 return env('ACTIVITY_METERING_READY')==='true' && env('ACTIVITY_PACK_PRICE') &&
  Number.isSafeInteger(n) && n>0 && n<=2147483647 ? n : null;
}
const table='activity_pack_orders';
async function data(result){if(result.error)throw Error('pack database');return result.data;}
export async function packCheckout({admin,stripe,user,json,env}) {
 const credits=packSize(env);
 if(!credits)return json({error:'Expansion packs are not available yet.'},409);
 const access=await data(await admin.from('product_access').select('paid_until').eq('user_id',user.id).eq('product_key','activity-generator').is('revoked_at',null).maybeSingle());
 if(!access || (access.paid_until && Date.parse(access.paid_until)<=Date.now()))return json({error:'An active Activity Generator subscription is required.'},403);
 const price=await stripe.prices.retrieve(env('ACTIVITY_PACK_PRICE'),{expand:['product']});
 if(!price.active||!price.product.active||price.type!=='one_time'||price.unit_amount!==149||price.currency!=='usd')throw Error('pack price');
 let order=await data(await admin.from(table).select('*').eq('user_id',user.id).is('paid_at',null).is('expired_at',null).maybeSingle());
 if(order && Date.parse(order.created_at)<Date.now()-3600000){
  const prior=order.session_id && await stripe.checkout.sessions.retrieve(order.session_id);
  if(prior && prior.status!=='expired')return json({error:'Your previous checkout is still processing.'},409);
  await data(await admin.from(table).update({expired_at:new Date().toISOString()}).eq('id',order.id).is('paid_at',null));
  order=null;
 }
 if(!order)order=await data(await admin.from(table).insert({user_id:user.id,credits,price_id:price.id}).select().single());
 if(order.credits!==credits||order.price_id!==price.id)return json({error:'Your previous offer is expiring. Please try later.'},409);
 const session=order.session_id?await stripe.checkout.sessions.retrieve(order.session_id):await stripe.checkout.sessions.create({
  mode:'payment',customer_email:user.email,payment_method_types:['card'],client_reference_id:order.id,
  expires_at:Math.floor(Date.parse(order.created_at)/1000)+3600,
  metadata:{teach_pack:order.id,owner:user.id,credits:String(credits)},
  line_items:[{price:price.id,quantity:1}],success_url:'https://teachforlove.com/generators/activity',cancel_url:'https://teachforlove.com/generators'
 },{idempotencyKey:'teach-pack-'+order.id});
 if(!order.session_id)await data(await admin.from(table).update({session_id:session.id}).eq('id',order.id));
 if(session.status!=='open')return json({error:'Please check your pack balance before purchasing again.'},409);
 return json({url:session.url});
}
export async function settlePack({session,admin,stripe,livemode}) {
 const order=await data(await admin.from(table).select('*').eq('id',session.metadata.teach_pack).single());
 if(session.id!==order.session_id||session.livemode!==livemode||session.mode!=='payment'||session.client_reference_id!==order.id||
    session.metadata.owner!==order.user_id||session.metadata.credits!==String(order.credits))throw Error('pack mismatch');
 if(order.paid_at)return;
 if(session.status==='expired'){
  await data(await admin.from(table).update({expired_at:new Date().toISOString()}).eq('id',order.id).is('paid_at',null));
  return;
 }
 if(session.status!=='complete'||session.payment_status!=='paid')return;
 const items=await stripe.checkout.sessions.listLineItems(session.id);
 if(session.currency!=='usd'||session.amount_total!==149||session.amount_subtotal!==149||items.has_more||items.data.length!==1||
    items.data[0].quantity!==1||items.data[0].price.id!==order.price_id)throw Error('pack amount');
 await data(await admin.from(table).update({paid_at:new Date().toISOString()}).eq('id',order.id).is('paid_at',null));
}
