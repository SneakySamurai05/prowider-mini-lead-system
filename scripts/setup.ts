import {readFileSync} from 'node:fs';import {pool} from '../lib/db';
async function main(){await pool().query(readFileSync('lib/schema.sql','utf8'));console.log('Schema and seed ready');await pool().end();}
main().catch(e=>{console.error('Setup failed:',e.message);process.exit(1)});
