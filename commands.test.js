import test from 'node:test';
import assert from 'node:assert/strict';
import {commandsFor,commandText,disposableCommand} from './tgcloud/lib/commandModel.js';
test('command lists are role-specific and valid for Telegram',()=>{
 const visitor=commandsFor('visitor'),member=commandsFor('member'),admin=commandsFor('admin');
 for(const list of [visitor,member,admin]){
  assert.equal(new Set(list.map(c=>c.command)).size,list.length);
  assert.ok(list.every(c=>/^[a-z0-9_]{1,32}$/.test(c.command)&&c.description.length<=256));
 }
 assert.ok(!visitor.some(c=>c.command==='photo'));
 assert.ok([visitor,member,admin].every(list=>list.some(c=>c.command==='guide')));
 assert.ok(member.some(c=>c.command==='photo'));
 assert.ok(member.some(c=>c.command==='batch'));assert.ok(!visitor.some(c=>c.command==='batch'));
 assert.ok(!member.some(c=>c.command==='admin'));
 assert.ok(admin.some(c=>c.command==='admin'));
 assert.ok(!commandText('member').includes('/gift'));
 assert.ok(commandText('admin').includes('/gift'));
});
test('only exact disposable commands are removed; user data is protected',()=>{
 const m={chat:{type:'private'},message_id:123};
 assert.equal(disposableCommand({...m,text:'/start'}),true);
 assert.equal(disposableCommand({...m,text:'/commands@Neuromagic_by13th_bot'}),true);
 for(const text of ['/payhelp problem','/gift 123 3','/reset','/delete_files','мой запрос','/menu extra'])assert.equal(disposableCommand({...m,text}),false);
 assert.equal(disposableCommand({...m,text:'/start',photo:[{}]}),false);
 assert.equal(disposableCommand({...m,text:'/start',document:{}}),false);
 assert.equal(disposableCommand({...m,text:'/start',successful_payment:{}}),false);
 assert.equal(disposableCommand({...m,text:'/start',chat:{type:'group'}}),false);
});

