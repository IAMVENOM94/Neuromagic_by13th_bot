import {readAdminDashboard,readMemberCabinet,memberCabinetAction} from '../lib/nativeAdminData.js';
export default async function(input,ctx){if(input?.action==='member_profile')return readMemberCabinet(input,ctx);if(input?.action==='member_work'||input?.action==='member_menu')return memberCabinetAction(input,ctx);return readAdminDashboard(input,ctx);}
