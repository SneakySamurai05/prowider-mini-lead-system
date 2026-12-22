import { PoolClient } from 'pg';
import { pool,transaction,periodSQL } from './db';
import { randomUUID,createHmac,timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
export const rules:Record<number,{mandatory:number[],rotate:number[],count:number}>={
 1:{mandatory:[1],rotate:[2,3,4],count:2},
 2:{mandatory:[5],rotate:[6,7,8],count:2},
 3:{mandatory:[1,4],rotate:[2,3,5,6,7,8],count:1}
};
export const leadSchema=z.object({customerName:z.string().trim().min(2).max(100),mobile:z.string().transform(x=>x.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'')).refine(x=>/^\d{10}$/.test(x),'Enter a 10-digit mobile'),city:z.string().trim().min(2).max(100),serviceId:z.coerce.number().int().min(1).max(3),description:z.string().trim().min(3).max(1000)});
export async function allocate(c:PoolClient,id:string,service:number,failNotification=false){
 const rule=rules[service];await c.query(`INSERT INTO quotas(provider_id,period) SELECT id,${periodSQL} FROM providers ON CONFLICT DO NOTHING`);
 const eligibleRows=(await c.query(`SELECT p.id,p.active,q.used FROM providers p JOIN quotas q ON q.provider_id=p.id AND q.period=${periodSQL} JOIN provider_services ps ON p.id=ps.provider_id AND ps.service_id=$1 ORDER BY p.id`,[service])).rows;
 const eligible=new Set(eligibleRows.filter(r=>r.active&&r.used<10).map(r=>r.id));
 const pending=async(reason:string)=>{await c.query("UPDATE leads SET status='pending',reason=$2 WHERE id=$1",[id,reason]);return {id,status:'pending',reason,providers:[]};};
 if(rule.mandatory.some(x=>!eligible.has(x)))return pending('Mandatory provider inactive or quota exhausted');
 const {rows:[rot]}=await c.query('SELECT cursor FROM rotations WHERE service_id=$1',[service]);
 let cursor=rot.cursor, chosen:number[]=[];
 for(let n=0;n<rule.rotate.length&&chosen.length<rule.count;n++){const idx=(cursor+n)%rule.rotate.length,p=rule.rotate[idx];if(eligible.has(p))chosen.push(p);}
 if(chosen.length<rule.count)return pending('Insufficient eligible rotating providers');
 const last=rule.rotate.indexOf(chosen[chosen.length-1]);const providers=[...rule.mandatory,...chosen];
 for(const p of providers){await c.query('INSERT INTO assignments(lead_id,provider_id) VALUES($1,$2)',[id,p]);const result=await c.query(`UPDATE quotas SET used=used+1 WHERE provider_id=$1 AND period=${periodSQL} AND used<10`,[p]);if(result.rowCount!==1)throw new Error('Quota constraint');await c.query('INSERT INTO notifications(lead_id,provider_id,status,last_error) VALUES($1,$2,$3,$4)',[id,p,failNotification?'failed':'sent',failNotification?'Simulated transport failure':null]);}
 await c.query('UPDATE rotations SET cursor=$2 WHERE service_id=$1',[service,(last+1)%rule.rotate.length]);
 await c.query("UPDATE leads SET status='allocated',reason=NULL WHERE id=$1",[id]);return {id,status:'allocated',providers};
}
export async function createLead(raw:unknown,failNotification=false){const a=leadSchema.parse(raw);return transaction(async c=>{const result=await c.query('INSERT INTO leads(customer_name,mobile,city,service_id,description) VALUES($1,$2,$3,$4,$5) ON CONFLICT(mobile,service_id) DO NOTHING RETURNING id',[a.customerName,a.mobile,a.city,a.serviceId,a.description]);if(!result.rowCount)return {duplicate:true,status:'duplicate'};return allocate(c,result.rows[0].id,a.serviceId,failNotification);});}
export async function retryPending(){return transaction(async c=>{const rows=(await c.query("SELECT id,service_id FROM leads WHERE status='pending' ORDER BY id LIMIT 100")).rows;const output=[];for(const l of rows)output.push(await allocate(c,l.id,l.service_id));return output});}
export async function retryNotifications(){return (await pool().query("UPDATE notifications SET status='sent',attempts=attempts+1,last_error=NULL,updated_at=now() WHERE status='failed' RETURNING lead_id,provider_id")).rows;}
export async function subscribe(providerId:number){if(!Number.isInteger(providerId)||providerId<1||providerId>8)throw new Error('Invalid provider');const id=randomUUID();await pool().query('INSERT INTO payments(id,provider_id) VALUES($1,$2)',[id,providerId]);return {paymentId:id,status:'pending'};}
function secret(){const s=process.env.WEBHOOK_SECRET;if(!s||s.length<20)throw new Error('WEBHOOK_SECRET not configured');return s}
export function sign(body:string){return createHmac('sha256',secret()).update(body).digest('hex')}
export function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export async function webhook(raw:string,signature:string){if(!equal(signature,sign(raw)))return {invalid:true};const e=z.object({eventId:z.string().min(1).max(100),paymentId:z.string().uuid(),status:z.enum(['success','failed'])}).parse(JSON.parse(raw));
 return transaction(async c=>{const p=(await c.query('SELECT * FROM payments WHERE id=$1',[e.paymentId])).rows[0];if(!p)return {missing:true};const inserted=await c.query('INSERT INTO webhook_events(event_id,payment_id,outcome) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event_id',[e.eventId,e.paymentId,e.status]);if(!inserted.rowCount)return {duplicate:true};if(p.status!=='pending')return {duplicate:true};await c.query('UPDATE payments SET status=$2,completed_at=now() WHERE id=$1',[e.paymentId,e.status]);if(e.status==='success'){await c.query('UPDATE providers SET active=true WHERE id=$1',[p.provider_id]);await c.query(`INSERT INTO quotas(provider_id,period,used) VALUES($1,${periodSQL},0) ON CONFLICT(provider_id,period) DO UPDATE SET used=0`,[p.provider_id]);}return {status:e.status,providerId:p.provider_id};});
}
export async function dashboard(search='',service=0,page=1){page=Number.isFinite(page)?Math.max(1,Math.min(1000,Math.floor(page))):1;const p=pool();const providers=(await p.query(`SELECT p.id,p.name,p.active,p.monthly_quota AS quota,COALESCE(q.used,0)::int AS received,(10-COALESCE(q.used,0))::int AS remaining,array_agg(ps.service_id ORDER BY ps.service_id) services FROM providers p JOIN provider_services ps ON ps.provider_id=p.id LEFT JOIN quotas q ON q.provider_id=p.id AND q.period=${periodSQL} GROUP BY p.id,q.used ORDER BY p.id`)).rows;
 const leads=(await p.query(`SELECT a.provider_id,l.id,l.customer_name,l.mobile,l.city,l.service_id,l.description,a.assigned_at, count(*) OVER(PARTITION BY a.provider_id) AS total,row_number() OVER(PARTITION BY a.provider_id ORDER BY a.assigned_at DESC,l.id DESC) AS rn FROM assignments a JOIN leads l ON l.id=a.lead_id WHERE ($1='' OR l.customer_name ILIKE '%'||$1||'%' OR l.mobile LIKE '%'||$1||'%' OR l.city ILIKE '%'||$1||'%') AND ($2=0 OR l.service_id=$2)`,[search.slice(0,100),[1,2,3].includes(service)?service:0])).rows;
 const pending=(await p.query("SELECT id,customer_name,service_id,reason,created_at FROM leads WHERE status='pending' ORDER BY id DESC LIMIT 50")).rows;
 const failed=(await p.query("SELECT count(*)::int AS count FROM notifications WHERE status='failed'")).rows[0].count;
 return {providers:providers.map(x=>({...x,leads:leads.filter(l=>l.provider_id===x.id&&+l.rn>(page-1)*5&&+l.rn<=page*5),totalMatching:Number(leads.find(l=>l.provider_id===x.id)?.total??0)})),pending,failedNotifications:failed,page};
}
