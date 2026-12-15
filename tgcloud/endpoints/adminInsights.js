import {readAdminInsights,readAnalytics,exportAnalytics} from '../lib/nativeAdminOps.js';
export default async function(input,ctx){if(input?.action==='analytics')return readAnalytics(input,ctx);if(input?.action==='export')return exportAnalytics(input,ctx);return readAdminInsights(input,ctx);}
