// Read-only per-tariff audit; no user IDs, charge IDs or other personal data
// are included in deployment logs. A missing purchase is not a failed payment.
import {starsPackages,STARS_TEST_PACKAGE} from './paymentModel.js';
export const auditPackages=[STARS_TEST_PACKAGE,...starsPackages];
export const STARS_AUDIT_SQL= "SELECT o.package_id,count(*) AS receipts,coalesce(sum(CASE WHEN r.status='verified' AND o.status='paid' AND w.kind='purchase' AND w.source='stars' AND w.user_id=o.user_id AND w.reference=r.charge_id AND w.delta=o.credits AND r.user_id=o.user_id AND r.currency='XTR' AND r.stars=o.stars AND r.credits=o.credits THEN 1 ELSE 0 END),0) AS credited FROM payment_receipts r JOIN payment_orders o ON o.id=r.order_id LEFT JOIN wallet_events w ON w.id='purchase:stars:'||o.id GROUP BY o.package_id";
export function summarizeStarsAudit(rows){
 return auditPackages.map(p=>{
  const r=rows.find(x=>x.package_id===p.id);
  return {package:p.id,stars:p.stars,credits:p.credits,receipts:r?.receipts??0,credited:r?.credited??0,review:(r?.receipts??0)-(r?.credited??0)};
 });
}
