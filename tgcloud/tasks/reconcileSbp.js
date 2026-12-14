// Private task entrypoint; no public Telegram callback or unauthenticated webhook.
// A trusted worker can retry using only the provider payment ID.
import {syncSbp} from '../lib/externalPayments.js';
export default async function({paymentId}={}){return syncSbp(paymentId);}
