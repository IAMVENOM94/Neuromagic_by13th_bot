import {createReadClient} from '../payments/yookassa.mjs';
try {
 const c=createReadClient({shopId:process.env.YOOKASSA_SHOP_ID,secret:process.env.YOOKASSA_SECRET_KEY});
 await c.check();
 console.log('YOOKASSA_AUTH_OK: read-only API check succeeded; no payment created.');
} catch(e) {
 const code=/^YOOKASSA_(?:CONFIG_INVALID|NETWORK|RESPONSE|HTTP_[1-5]\d\d)$/.test(e?.message||'')?e.message:'YOOKASSA_CHECK_FAILED';
 console.error(code);
 process.exitCode=1;
}
