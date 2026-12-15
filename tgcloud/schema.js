import {table,text,integer,index} from 'sdk/db';
// Additive tables only. Existing portraits/accounts remain in KV.
export const paymentOrders=table('payment_orders',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),
 packageId:text('package_id').notNull(),credits:integer('credits').notNull(),
 stars:integer('stars').notNull(),createdAt:integer('created_at').notNull(),
 status:text('status').notNull()
},t=>({userIdx:index('payment_orders_user_idx').on(t.userId)}));
export const paymentReceipts=table('payment_receipts',{
 chargeId:text('charge_id').primaryKey(),orderId:text('order_id').notNull(),
 userId:integer('user_id').notNull(),currency:text('currency').notNull(),
 stars:integer('stars').notNull(),credits:integer('credits').notNull(),
 status:text('status').notNull(),receivedAt:integer('received_at').notNull()
},t=>({userIdx:index('payment_receipts_user_idx').on(t.userId),orderIdx:index('payment_receipts_order_idx').on(t.orderId)}));

export const externalOrders=table('external_orders',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),
 packageId:text('package_id').notNull(),credits:integer('credits').notNull(),
 amountMinor:integer('amount_minor').notNull(),currency:text('currency').notNull(),
 provider:text('provider').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull()
},t=>({userIdx:index('external_orders_user_idx').on(t.userId)}));
export const externalReceipts=table('external_receipts',{
 providerPaymentId:text('provider_payment_id').primaryKey(),orderId:text('order_id').notNull(),
 provider:text('provider').notNull(),amountMinor:integer('amount_minor').notNull(),
 currency:text('currency').notNull(),status:text('status').notNull(),receivedAt:integer('received_at').notNull()
},t=>({orderIdx:index('external_receipts_order_idx').on(t.orderId)}));

export const walletEvents=table('wallet_events',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),
 kind:text('kind').notNull(),delta:integer('delta').notNull(),
 source:text('source').notNull(),reference:text('reference').notNull(),
 createdAt:integer('created_at').notNull()
},t=>({userIdx:index('wallet_events_user_idx').on(t.userId)}));

export const orderRequests=table('order_requests',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),packageId:text('package_id').notNull(),credits:integer('credits').notNull(),amountMinor:integer('amount_minor').notNull(),currency:text('currency').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull()
},t=>({userIdx:index('order_requests_user_idx').on(t.userId)}));

export const archiveItems=table('archive_items',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),mid:text('mid').notNull(),kind:text('kind').notNull(),mime:text('mime').notNull(),fileId:text('file_id').notNull(),epoch:text('epoch').notNull(),status:text('status').notNull(),attempts:integer('attempts').notNull(),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull(),code:text('code').notNull()
},t=>({userIdx:index('archive_items_user_idx').on(t.userId)}));

// Referral attribution is independent of payment and generation ledgers.
export const referralUsers=table('referral_users',{
 userId:integer('user_id').primaryKey(),referrerId:integer('referrer_id').notNull(),createdAt:integer('created_at').notNull()
},t=>({referrerIdx:index('referral_users_referrer_idx').on(t.referrerId)}));


// Technical journal: additive, no image or prompt payloads.
export const generationErrors=table('generation_errors',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),
 mid:text('mid').notNull(),code:text('code').notNull(),createdAt:integer('created_at').notNull()
},t=>({createdIdx:index('generation_errors_created_idx').on(t.createdAt)}));
