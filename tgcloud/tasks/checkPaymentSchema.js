import {db} from 'sdk';
export default async function(){
 const o=await db.get('SELECT count(*) AS n FROM payment_orders');
 const r=await db.get('SELECT count(*) AS n FROM payment_receipts');
 const e=await db.get('SELECT count(*) AS n FROM external_orders');
 const er=await db.get('SELECT count(*) AS n FROM external_receipts');
 if(!Number.isSafeInteger(e?.n)||!Number.isSafeInteger(er?.n)||!Number.isSafeInteger(o?.n)||!Number.isSafeInteger(r?.n))throw Error('PAYMENT_SCHEMA_UNAVAILABLE');
 return {schemaReady:true};
}
