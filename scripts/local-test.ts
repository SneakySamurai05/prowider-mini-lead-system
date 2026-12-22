import EmbeddedPostgres from 'embedded-postgres';
import {mkdtempSync,appendFileSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {spawnSync} from 'child_process';
async function run(){const dir=mkdtempSync(join(tmpdir(),'prowider-pg-'));const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password:'local-fixture-only',port:55439,autoRehydrateSymlinks:true,persistent:false});await pg.initialise();appendFileSync(join(dir,'postgresql.conf'),"\nunix_socket_directories = ''\n");await pg.start();try{const child=spawnSync(process.execPath,['--import','tsx','--test','tests/logic.test.ts'],{stdio:'inherit',env:{...process.env,DATABASE_URL:'postgres://postgres:local-fixture-only@127.0.0.1:55439/postgres',WEBHOOK_SECRET:'synthetic-test-secret-01234567890'}});process.exitCode=child.status??1}finally{await pg.stop()}}
run().catch(e=>{console.error(e);process.exit(1)})
