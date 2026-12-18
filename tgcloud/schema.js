import {table,text,integer,index} from 'sdk/db';
// Additive tables only. Existing portraits/accounts remain in KV.
export const galleryWorks = table('gallery_works', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), mid:text('mid').notNull(),
 createdAt:integer('created_at').notNull(), kind:text('kind').notNull(), style:text('style').notNull(),
 title:text('title').notNull(), searchTitle:text('search_title').notNull(), fileId:text('file_id').notNull(),
 rootMid:text('root_mid').notNull(), parentMid:text('parent_mid'), version:integer('version'),
 projectId:text('project_id'), favorite:integer('favorite').notNull(), hidden:integer('hidden').notNull(),
 payload:text('payload').notNull()
},t=>({
 order:index('gallery_works_order').on(t.userId,t.hidden,t.createdAt,t.mid),
 root:index('gallery_works_root').on(t.userId,t.rootMid,t.version),
 source:index('gallery_works_source').on(t.userId,t.fileId),
 project:index('gallery_works_project').on(t.userId,t.projectId,t.createdAt)
}));
export const galleryProjects = table('gallery_projects', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), name:text('name').notNull(), coverMid:text('cover_mid')
},t=>({userIdx:index('gallery_projects_user').on(t.userId,t.name)}));
export const galleryVersions = table('gallery_versions', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), rootMid:text('root_mid').notNull(), activeMid:text('active_mid').notNull()
},t=>({root:index('gallery_versions_root').on(t.userId,t.rootMid)}));
export const studioActivity = table('studio_activity', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), mid:text('mid').notNull(), parent:text('parent'),
 stage:text('stage').notNull(), code:text('code').notNull(), updatedAt:integer('updated_at').notNull()
},t=>({timeline:index('studio_activity_timeline').on(t.userId,t.parent,t.updatedAt)}));
export const supportTickets = table('support_tickets', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), mid:text('mid'), body:text('body').notNull(),
 reply:text('reply').notNull(), status:text('status').notNull(), createdAt:integer('created_at').notNull(),
 updatedAt:integer('updated_at').notNull(), agent:integer('agent')
},t=>({owner:index('support_tickets_owner').on(t.userId,t.updatedAt),queue:index('support_tickets_queue').on(t.status,t.updatedAt)}));
export const erasureRequests = table('erasure_requests', {
 id:text('id').primaryKey(), userId:integer('user_id').notNull(), scope:text('scope').notNull(), estimate:integer('estimate').notNull(),
 status:text('status').notNull(), createdAt:integer('created_at').notNull(), updatedAt:integer('updated_at').notNull()
},t=>({owner:index('erasure_requests_owner').on(t.userId,t.scope,t.createdAt)}));
export const studioOffers = table('studio_offers', {
 code:text('code').primaryKey(), kind:text('kind').notNull(), credits:integer('credits').notNull(), amount:integer('amount'),
 currency:text('currency'), maxUses:integer('max_uses').notNull(), expiresAt:integer('expires_at').notNull(),
 enabled:integer('enabled').notNull(), createdAt:integer('created_at').notNull()
});
export const generationCosts = table('generation_costs', {
 id:text('id').primaryKey(), rubMinor:integer('rub_minor').notNull(), source:text('source').notNull()
});
export const generationServices = table('generation_services', {
 id:text('id').primaryKey(), mode:text('mode').notNull()
});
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


export const promoCodes=table('promo_codes',{
 code:text('code').primaryKey(),credits:integer('credits').notNull(),maxUses:integer('max_uses').notNull(),expiresAt:integer('expires_at').notNull(),enabled:integer('enabled').notNull(),createdAt:integer('created_at').notNull(),adminId:integer('admin_id').notNull()
});
export const broadcastSubscribers=table('broadcast_subscribers',{
 userId:integer('user_id').primaryKey(),enabled:integer('enabled').notNull(),changedAt:integer('changed_at').notNull()
});
export const broadcastCampaigns=table('broadcast_campaigns',{
 id:text('id').primaryKey(),body:text('body').notNull(),createdAt:integer('created_at').notNull(),adminId:integer('admin_id').notNull()
});
export const broadcastDeliveries=table('broadcast_deliveries',{
 id:text('id').primaryKey(),campaignId:text('campaign_id').notNull(),userId:integer('user_id').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull()
},t=>({campaignIdx:index('broadcast_delivery_campaign_idx').on(t.campaignId),frequency:index('broadcast_delivery_frequency').on(t.userId,t.createdAt)}));
export const broadcastBatches=table('broadcast_batches',{
 id:text('id').primaryKey(),campaignId:text('campaign_id').notNull(),createdAt:integer('created_at').notNull()
});
export const generationMetrics=table('generation_metrics',{
 id:text('id').primaryKey(),style:text('style').notNull(),status:text('status').notNull(),baseTokens:integer('base_tokens').notNull(),imageTokens:integer('image_tokens').notNull(),createdAt:integer('created_at').notNull(),delivered:integer('delivered').notNull()
},t=>({dateIdx:index('generation_metrics_date_idx').on(t.createdAt)}));


// Searchable last-known Telegram username, never a public user directory.
export const adminIdentityIndex=table('admin_identity_index',{
 userId:integer('user_id').primaryKey(),username:text('username').notNull(),updatedAt:integer('updated_at').notNull()
},t=>({usernameIdx:index('admin_identity_username_idx').on(t.username)}));


export const qualityCases=table('quality_cases',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),mid:text('mid').notNull(),style:text('style').notNull(),rating:integer('rating').notNull(),reason:text('reason').notNull(),comment:text('comment').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull(),adminId:integer('admin_id').notNull(),decision:text('decision').notNull()
},t=>({statusIdx:index('quality_cases_status_idx').on(t.status),userIdx:index('quality_cases_user_idx').on(t.userId)}));


export const adminQualityOpened=table('admin_quality_opened',{
 id:text('id').primaryKey(),openedAt:integer('opened_at').notNull()
});
export const adminNoticeState=table('admin_notice_state',{
 id:text('id').primaryKey(),readAt:integer('read_at').notNull(),pushStatus:text('push_status').notNull(),pushAt:integer('push_at').notNull()
});

export const staffRoleEvents=table('staff_role_events',{
 id:text('id').primaryKey(),targetId:integer('target_id').notNull(),role:text('role').notNull(),version:integer('version').notNull(),actorId:integer('actor_id').notNull(),requestId:text('request_id').notNull(),createdAt:integer('created_at').notNull()
},t=>({targetIdx:index('staff_target_idx').on(t.targetId)}));
export const adminActionAudit=table('admin_action_audit',{
 id:text('id').primaryKey(),actorId:integer('actor_id').notNull(),action:text('action').notNull(),target:text('target').notNull(),createdAt:integer('created_at').notNull()
},t=>({dateIdx:index('admin_action_date_idx').on(t.createdAt)}));


export const studioSettingsBackups=table('studio_settings_backups',{
 version:integer('version').primaryKey(),payload:text('payload').notNull(),
 createdAt:integer('created_at').notNull(),actorId:integer('actor_id').notNull(),kind:text('kind').notNull()
});

// AI quality checks are independent of user generation credits and complaints.
export const qualityReviewSettings=table('quality_review_settings',{
 id:text('id').primaryKey(),mode:text('mode').notNull(),dailyLimit:integer('daily_limit').notNull(),version:integer('version').notNull()
});
export const qualityAutoReviews=table('quality_auto_reviews',{
 id:text('id').primaryKey(),day:text('day').notNull(),status:text('status').notNull(),
 createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull(),
 flags:text('flags').notNull(),baseTokens:integer('base_tokens').notNull()
},t=>({dayIdx:index('quality_auto_day_idx').on(t.day),dateIdx:index('quality_auto_date_idx').on(t.createdAt)}));

// A single table, no additional Serverless task or endpoint modules.
export const personalStyles=table('personal_styles',{
 key:text('key').primaryKey(),userId:integer('user_id').notNull(),id:text('id').notNull(),name:text('name').notNull(),
 prompt:text('prompt').notNull(),version:integer('version').notNull(),updatedAt:integer('updated_at').notNull()
},t=>({owner:index('personal_styles_owner').on(t.userId)}));

// Short-lived batch intake. Source identifiers are scoped to the chat owner.
export const batchInputs=table('batch_inputs',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),batchId:text('batch_id').notNull(),
 mid:text('mid').notNull(),fileId:text('file_id').notNull(),mime:text('mime').notNull(),createdAt:integer('created_at').notNull()
},t=>({owner:index('batch_inputs_owner').on(t.userId,t.batchId),dateIdx:index('batch_inputs_date').on(t.createdAt)}));

// Variant attribution for terminal jobs. Legacy rows remain unattributed.
export const generationVariants=table('generation_variants',{
 id:text('id').primaryKey(),preset:text('preset').notNull()
});

// Short-lived upload chunks, erased on seal/discard/expiry.
export const studioUploadChunks=table('studio_upload_chunks',{
 id:text('id').primaryKey(),userId:integer('user_id').notNull(),sessionId:text('session_id').notNull(),slot:integer('slot').notNull(),offset:integer('offset').notNull(),body:text('body').notNull(),createdAt:integer('created_at').notNull()
},t=>({owner:index('studio_upload_owner').on(t.userId,t.sessionId,t.slot,t.offset),date:index('studio_upload_date').on(t.createdAt)}));
