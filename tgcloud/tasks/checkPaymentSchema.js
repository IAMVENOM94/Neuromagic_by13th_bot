import {db} from 'sdk';
export default async function(){
 const o=await db.get('SELECT count(*) AS n FROM payment_orders');
 const r=await db.get('SELECT count(*) AS n FROM payment_receipts');
 if(!Number.isSafeInteger(o?.n)||!Number.isSafeInteger(r?.n))throw Error('PAYMENT_SCHEMA_UNAVAILABLE');
 return {schemaReady:true};
}
