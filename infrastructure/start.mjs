import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { existsSync,readFileSync,statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { get } from 'node:https';
import { isIPv4 } from 'node:net';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=resolve(root,'.env');
const env={...process.env};
for(const key of ['POSTGRES_PASSWORD','DATABASE_URL','APP_DATABASE_URL','LAN_BIND_ADDRESS','LOCAL_CERTS_DIR','LOCAL_SETUP_CODE_FILE']) delete env[key];
function fail(message){ console.error(message); process.exit(1); }
function compose(args,message){
  const result=spawnSync('docker',['compose','--env-file',file,...args],{cwd:root,env,encoding:'utf8',maxBuffer:16*1024*1024});
  if(result.status!==0){
    if(result.stderr?.includes('port is already allocated'))fail('HTTPS port 8443 is already allocated.');
    if(result.stderr?.includes('address pools'))fail('Docker network address pools exhausted. Check the project network override.');
    fail(message);
  }
  return result.stdout.trim();
}
function health(address,ca,port=8443){
  return new Promise(resolveCheck=>{
    const req=get({hostname:address,port,path:'/healthz',ca,rejectUnauthorized:true,timeout:3000},res=>{
      let body='';
      res.on('data',chunk=>{body+=chunk;});
      res.on('end',()=>resolveCheck(res.statusCode===200&&body.includes('"status":"ok"')&&(port!==8444||body.includes('"developmentMode":true'))));
    });
    req.on('timeout',()=>req.destroy());
    req.on('error',()=>resolveCheck(false));
  });
}
try{
  if(!existsSync(file))fail('No local dotenv configuration found.');
  const context = spawnSync('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {
    cwd: root, env, encoding: 'utf8', stdio: 'pipe'
  });
  const endpoint = (!env.DOCKER_CONTEXT && env.DOCKER_HOST) || context.stdout?.trim();
  if (!endpoint?.startsWith('unix://')) fail('Use a local Docker context to start Skwelahan-Balay.');
  const config=JSON.parse(compose(['config','--format','json'],'Check Compose and the required local dotenv variables.'));
  const address=config.services.https.ports[0].host_ip;
  if(!isIPv4(address)||!/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))fail('Use a private or loopback LAN_BIND_ADDRESS.');
  const demo = parseEnv(readFileSync(file,'utf8')).DEVELOPMENT_MODE === 'true';
  const certs=config.services.https.volumes.find(v=>v.target==='/certs').source;
  const practice=(...args)=>spawnSync('docker',['compose','--env-file','/dev/null','-p','skwelahan-practice','-f','compose.development.yaml',...args],{
    cwd:root,stdio:'pipe',env:{...env,DEMO_ADMIN:randomBytes(32).toString('hex'),DEMO_PASSWORD:randomBytes(32).toString('hex'),DEMO_BIND:address,DEMO_CERTS:certs}
  });
  if(demo){
    const ca=readFileSync(resolve(certs,'../ca.crt'));
    console.log('Development Mode • shared synthetic data only. Restart resets practice records.');
    if(practice('up','--force-recreate','--build','-d','--wait').status!==0)fail('Development Mode failed to start. Check local Docker capacity and port 8444.');
    for(let i=0;i<8;i++){
      if(await health(address,ca,8444)){
        console.log('Development Mode ready on HTTPS port 8444. Household service unchanged.');
        process.exit(0);
      }
      await new Promise(done=>setTimeout(done,1000));
    }
    practice('stop');
    fail('Development HTTPS verification failed.');
  }
  if(practice('stop').status!==0)fail('Could not confirm the practice service stopped.');
  const db=new URL(config.services.api.environment.DATABASE_URL);
  const migration=new URL(config.services.migrate.environment.DATABASE_URL);
  if(db.hostname!=='db'||db.username!=='homelearn_app'||db.pathname!==migration.pathname||migration.hostname!=='db'||db.searchParams.has('user'))fail('APP_DATABASE_URL must use homelearn_app and the Compose database.');
  const setup=config.secrets.setup_code.file;
  if(!existsSync(setup)||!statSync(setup).isFile())fail('Missing setup code. Check LOCAL_SETUP_CODE_FILE.');
  const dir=config.services.https.volumes.find(v=>v.target==='/certs').source;
  if(!['server.crt','server.key'].every(f=>existsSync(resolve(dir,f))))fail('Missing TLS files. Check LOCAL_CERTS_DIR.');
  if(!compose(['ps','-aq','db'],'Check Docker Desktop and Compose.'))fail('No database container. Run approved migrations first.');
  if(!compose(['ps','-q','db'],'Check Docker Desktop and Compose.')){
    compose(['start','db'],'Could not start the existing database container.');
  }
  let ready=false;
  for(let attempt=0;attempt<30;attempt++){
    const state=compose(['ps','--format','{{.Health}}','db'],'Cannot inspect database health.');
    if(state==='healthy'){ready=true;break;}
    await new Promise(done=>setTimeout(done,1000));
  }
  if(!ready)fail('Database health check timed out. Check the existing PostgreSQL service.');
  console.log('Building the API and checking readiness…');
  compose(['up','-d','--wait','--build','--no-deps','api'],'API not ready. Check the restricted database role, setup file permissions and API startup diagnostic.');
  compose(['up','-d','--wait','--no-deps','https'],'HTTPS proxy failed. Check the local bind address, TLS files and port 8443.');
  const authority=resolve(dir,'../ca.crt');
  if(existsSync(authority)){
    const ca=readFileSync(authority);
    for(let i=0;i<8;i++){
      if(await health(address,ca)){
        console.log('Skwelahan-Balay HTTPS health check passed on port 8443.');
        if (process.argv.includes('--pair')) await import('./pair.mjs');
        process.exit(process.exitCode ?? 0);
      }
      await new Promise(done=>setTimeout(done,1000));
    }
    fail('HTTPS verification failed. Check certificate trust and address matching.');
  }
  console.log('API container healthy. Verify HTTPS separately using your local CA.');
}catch{fail('Cannot validate runtime configuration. Check dotenv values and private file permissions.');}
