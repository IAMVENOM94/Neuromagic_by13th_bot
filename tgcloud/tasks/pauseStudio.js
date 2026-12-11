import {pauseStudio} from '../lib/economy.js';
export default async function(){const paused=await pauseStudio();if(!paused)throw Error('PAUSE_NOT_CONFIRMED');return {paused:true,newGenerationAllowed:false};}
