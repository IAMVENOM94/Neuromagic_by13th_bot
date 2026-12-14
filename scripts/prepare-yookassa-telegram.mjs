import {writeFileSync} from 'node:fs';
import {rubConfig,CONFIG_KEY} from '../tgcloud/lib/rubTelegramModel.js';
const config=rubConfig({providerToken:process.env.YOOKASSA_PROVIDER_TOKEN,receiptMode:process.env.YOOKASSA_RECEIPT_MODE,vatCode:Number(process.env.YOOKASSA_VAT_CODE),paymentMode:process.env.YOOKASSA_PAYMENT_MODE,enabled:true});
if(!config)throw Error('Set live YOOKASSA_PROVIDER_TOKEN and explicit receipt settings');
writeFileSync('tgcloud/tasks/setupYookassaTelegram.js',"import {kv} from 'sdk';\nexport default async function(){await kv.set("+JSON.stringify(CONFIG_KEY)+","+JSON.stringify(config)+");return {configured:true};}\n",{mode:0o600});
