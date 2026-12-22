import {Pool,PoolClient} from 'pg';
const globalPool=globalThis as typeof globalThis & {prowiderPool?:Pool};
export function pool(){if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL not configured');return globalPool.prowiderPool??=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:10000});}
export async function transaction<T>(f:(c:PoolClient)=>Promise<T>):Promise<T>{const c=await pool().connect();try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(20261221)");const result=await f(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
export const periodSQL="date_trunc('month',CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date";
