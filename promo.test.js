import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPromoRequest,channelTarget,promoKeyboard,BOT_LINK} from './tgcloud/lib/promoModel.js';
test('group gateway responds only to explicit bot commands; private data is not processed',()=>{
 const m={chat:{type:'supergroup'},from:{id:123}};
 for(const text of ['/magic','/magic@Neuromagic_by13th_bot','/start@Neuromagic_by13th_bot promo'])assert.equal(groupPromoRequest({...m,text}),true);
 for(const text of ['/start','/start@OtherBot promo','/magic@OtherBot','привет','/gift 123 5','/publish_bot @testchannel'])assert.equal(groupPromoRequest({...m,text}),false);
 assert.equal(groupPromoRequest({...m,from:{is_bot:true},text:'/magic'}),false);
 assert.equal(groupPromoRequest({...m,chat:{type:'private'},text:'/magic'}),false);
 assert.equal(promoKeyboard().inline_keyboard[0][0].url,BOT_LINK+'?start=promo');
});
test('channel publication accepts only an explicit channel target',()=>{
 assert.equal(channelTarget('/publish_bot @testchannel'),'@testchannel');
 assert.equal(channelTarget('/publish_bot -1001234567890'),-1001234567890);
 for(const text of ['/publish_bot','/publish_bot 123','/publish_bot https://t.me/test','/publish_bot @testchannel extra'])assert.equal(channelTarget(text),null);
});
