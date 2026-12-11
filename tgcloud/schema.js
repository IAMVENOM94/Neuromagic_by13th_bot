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
