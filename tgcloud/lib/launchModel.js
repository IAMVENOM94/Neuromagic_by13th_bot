export function hasStudioAccess(cfg,p,id){
 return !!cfg?.openaiKey&&Number.isSafeInteger(id)&&id>0&&(p?.publicAccess===true||cfg?.allowedIds?.includes(id)||p?.pilotIds?.includes(id));
}
// Administrators may voluntarily buy a real package to verify checkout.
// Their generation quota and free-processing privileges are independent.
export function canBuyStars(cfg,p,id){
 return p?.starsEnabled===true&&p?.creditMode===true&&p?.paused!==true&&hasStudioAccess(cfg,p,id);
}
export function launchSettings(p,mode){
 if(!['pilot','public','pause'].includes(mode))throw Error('INVALID_LAUNCH_MODE');
 if(mode==='pause')return {...p,starsEnabled:false};
 return {...p,starsEnabled:true,paidLaunch:true,creditMode:true,publicAccess:p.publicAccess===true||mode==='public'};
}

// One-time production activation; later deploys must never override an operator pause.
export function initialPublicLaunch(p){
 if(p.publicLaunchVersion===1)return p;
 if(p.cap<1)throw Error('STUDIO_CAP_ZERO');
 return {...launchSettings(p,'public'),paused:false,publicLaunchVersion:1};
}
