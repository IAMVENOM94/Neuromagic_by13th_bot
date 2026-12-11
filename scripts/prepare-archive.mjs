import {writeFileSync} from 'node:fs';
const token=process.env.YANDEX_DISK_TOKEN;
if(typeof token!=='string'||token.length<10||/\s/.test(token))throw Error('Set YANDEX_DISK_TOKEN in GitHub Secrets');
// Verify access to the application folder; never print token or response.
const r=await fetch('https://cloud-api.yandex.net/v1/disk/resources?path=app%3A%2F',{headers:{Authorization:'OAuth '+token}});
if(!r.ok)throw Error('Yandex Disk app folder check failed: HTTP '+r.status);
writeFileSync('tgcloud/tasks/setupArchive.js',"import {kv} from 'sdk';\nexport default async function(){await kv.set('private:archive',"+JSON.stringify({token})+");return {configured:true};}\n",{mode:0o600});
