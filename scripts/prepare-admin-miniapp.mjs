import {writeFileSync} from 'node:fs';
import {adminBridgeConfig} from '../tgcloud/lib/adminSnapshotModel.js';
const cfg=adminBridgeConfig({origin:process.env.ADMIN_MINIAPP_ORIGIN,secret:process.env.ADMIN_MINIAPP_SYNC_SECRET});
if(!cfg)throw Error('Set ADMIN_MINIAPP_ORIGIN to an HTTPS origin and ADMIN_MINIAPP_SYNC_SECRET to 64 lowercase hex characters.');
writeFileSync('tgcloud/tasks/setupAdminMiniApp.js',"import {kv} from 'sdk';\nexport default async function(){await kv.set('private:admin-miniapp',"+JSON.stringify(cfg)+");return {configured:true};}\n",{mode:0o600});
