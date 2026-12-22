import { NextRequest,NextResponse } from 'next/server';
import { createHmac,randomInt,randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createLead,dashboard,subscribe,webhook,sign,equal,retryPending,retryNotifications } from '../../../lib/logic';
export const runtime='nodejs';export const dynamic='force-dynamic';
const json=(x:unknown,s=200)=>NextResponse.json(x,{status:s,headers:{'Cache-Control':'no-store'}});
function sessionSecret(){const s=process.env.SESSION_SECRET;if(!s||s.length<20)throw new Error('Session not configured');return s;}
function token(exp:number){return exp+'.'+createHmac('sha256',sessionSecret()).update(String(exp)).digest('hex')}
function auth(req:NextRequest){const t=req.cookies.get('prowider_session')?.value;if(!t)return false;const exp=Number(t.split('.')[0]);return Number.isSafeInteger(exp)&&exp>Date.now()&&equal(t,token(exp));}
async function handle(req:NextRequest,{params}:{params:Promise<{path:string[]}>}){try{
 const route=(await params).path.join('/');const method=req.method;
 if(method==='POST'&&route==='auth/login'){const {password}=await req.json();const expected=process.env.TEST_ADMIN_PASSWORD;if(!expected||expected.length<12||typeof password!=='string'||!equal(password,expected))return json({error:'Invalid password'},401);const response=json({ok:true});response.cookies.set('prowider_session',token(Date.now()+8*3600*1000),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:28800});return response;}
 if(method==='POST'&&route==='leads'){const result=await createLead(await req.json());return json(result,'duplicate' in result?409:201);}
 if(method==='POST'&&route==='webhook/payment-success'){const result=await webhook(await req.text(),req.headers.get('x-webhook-signature')??'');return json(result,'invalid' in result?401:'missing' in result?404:200);}
 if(!auth(req))return json({error:'Login required'},401);
 if(method==='GET'&&route==='dashboard'){const q=req.nextUrl.searchParams;return json(await dashboard(q.get('search')??'',Number(q.get('service')??0),Number(q.get('page')??1)));}
 if(method==='POST'&&route==='subscribe'){const body=await req.json();return json(await subscribe(Number(body.providerId)),201);}
 if(method==='POST'&&route==='test-tools'){
 const a=z.object({action:z.string(),providerId:z.number().int().optional(),serviceId:z.number().int().optional()}).parse(await req.json());
 if(['lead','ten','twenty','failed-notification'].includes(a.action)){const n=a.action==='ten'?10:a.action==='twenty'?20:1;const results=await Promise.all(Array.from({length:n},(_,i)=>createLead({customerName:'Demo customer '+(i+1),mobile:'9'+String(randomInt(100000000,999999999)),city:'Demo City',serviceId:a.serviceId??1,description:'Synthetic evaluator enquiry '+randomUUID().slice(0,8)},a.action==='failed-notification')));return json({results});}
 if(a.action==='retry-pending')return json({results:await retryPending()});
 if(a.action==='retry-notifications')return json({results:await retryNotifications()});
 if(['payment-success','payment-failed','duplicate','invalid-signature'].includes(a.action)){const payment=await subscribe(a.providerId??1);const body=JSON.stringify({eventId:randomUUID(),paymentId:payment.paymentId,status:a.action==='payment-failed'?'failed':'success'});const result=await webhook(body,a.action==='invalid-signature'?'invalid':sign(body));return json({payment,result,...(a.action==='duplicate'?{repeat:await webhook(body,sign(body))}:{})});}
 return json({error:'Unknown action'},400);
 }
 return json({error:'Not found'},404);
 }catch(error){if(error instanceof z.ZodError)return json({error:'Validation failed',details:error.issues.map(i=>i.message)},400);console.error('Request failed:',error instanceof Error?error.name:'Unknown');return json({error:'Request failed. Check configuration or try again.'},500);}}
export const GET=handle;export const POST=handle;
