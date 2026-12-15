import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminApi} from './admin-api.mjs';
import {snapshotUser,validateSnapshot,adminBridgeConfig} from '../tgcloud/lib/adminSnapshotModel.js';
const now=1000000,secret='a'.repeat(64),s={owner:42,generatedAt:now,userCount:1,paused:false,stars:1,rubMinor:14900,starsPurchases:1,rubPurchases:1,users:[snapshotUser({user_id:11,paid:3},{testCredits:4,completed:2},{username:'test'},false,true)]};
test('admin snapshots are authenticated, isolated by Telegram owner and time limited',()=>{
 let time=now;const api=createAdminApi({adminIds:[42,43],syncSecret:secret,now:()=>time});
 assert.equal(api.publish('wrong',s).status,403);
 assert.equal(api.publish('Bearer '+secret,{...s,owner:11}).status,400);
 assert.equal(api.publish('Bearer '+secret,s).status,200);
 assert.equal(api.read(null).status,401);
 assert.equal(api.read({userId:11}).status,403);
 assert.equal(api.read({userId:43}).status,409);
 const out=api.read({userId:42});assert.equal(out.status,200);assert.equal(out.data.users[0].total,7);assert.equal(out.data.owner,undefined);
 assert.equal(api.publish('Bearer '+secret,s).status,409);
 time+=300001;assert.equal(api.read({userId:42}).status,409);
 assert.equal(api.publish('Bearer '+secret,s).status,400);
});
test('bridge configuration and data validation fail closed',()=>{
 assert.ok(adminBridgeConfig({origin:'https://admin.example.com',secret}));
 assert.equal(adminBridgeConfig({origin:'http://admin.example.com',secret}),null);
 assert.equal(adminBridgeConfig({origin:'https://admin.example.com',secret:'short'}),null);
 assert.equal(validateSnapshot({...s,users:[{...s.users[0],total:999}]},now),null);
 assert.equal(validateSnapshot({...s,users:[{...s.users[0],username:'<script>'}]},now),null);
 assert.equal(snapshotUser({user_id:11,paid:3},undefined,null,false,null).total,null);
});
