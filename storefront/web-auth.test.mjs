import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {beginLogin,verifyLoginToken} from './web-auth.mjs';
test('Telegram OIDC PKCE uses state and nonce with profile scope',()=>{
 const f=beginLogin('https://example.com','123');const u=new URL(f.url);
 assert.equal(u.origin,'https://oauth.telegram.org');assert.equal(u.searchParams.get('state'),f.state);assert.equal(u.searchParams.get('nonce'),f.nonce);assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('scope'),'openid profile');
});
test('only signed fresh Telegram ID with matching audience and nonce passes',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const k={...publicKey.export({format:'jwk'}),kid:'k',alg:'RS256'},now=1700000000000;
 const base={iss:'https://oauth.telegram.org',aud:'123',sub:'opaque',id:42,iat:now/1000,exp:now/1000+60,nonce:'n'};
 const jwt=(p,header={alg:'RS256',kid:'k'})=>{const b=[header,p].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return b+'.'+sign('RSA-SHA256',Buffer.from(b),privateKey).toString('base64url');};
 assert.deepEqual(verifyLoginToken(jwt(base),[k],'123','n',now),{userId:42});
 for(const patch of [{aud:'other'},{nonce:'other'},{iss:'https://example.com'},{exp:now/1000},{iat:now/1000-601},{id:'42'},{id:0}])assert.equal(verifyLoginToken(jwt({...base,...patch}),[k],'123','n',now),null);
 assert.equal(verifyLoginToken(jwt(base,{alg:'none',kid:'k'}),[k],'123','n',now),null);
 assert.equal(verifyLoginToken(jwt(base),[],'123','n',now),null);
});
