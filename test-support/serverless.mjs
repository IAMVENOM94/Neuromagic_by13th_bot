import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const stores = () => {
 const values = new Map();
 return {
  get: async key => structuredClone(values.get(key)),
  set: async (key,value) => { values.set(key,structuredClone(value)); },
  delete: async key => values.delete(key),
  add: async (key,value) => {
   if (values.has(key)) return false;
   values.set(key,structuredClone(value));
   return true;
  }
 };
};

function column(name,type){
 return {
  name,type, options:[],
  primaryKey(){this.options.push('PRIMARY KEY');return this;},
  notNull(){this.options.push('NOT NULL');return this;}
 };
}
export const text=name=>column(name,'TEXT');
export const integer=name=>column(name,'INTEGER');
export const index=name=>({on:(...columns)=>({name,columns})});
export const table=(name,columns,indices)=>({name,columns,indices:indices?.(columns)});
export function sql(parts,...values){
 return {sql:parts.map((part,i)=>part+(i<values.length?':p'+i:'')).join(''),params:Object.fromEntries(values.map((v,i)=>[':p'+i,v]))};
}

export async function serverless(){
 const runtimeUrl=import.meta.url;
 const hooks=registerHooks({
  resolve(specifier,context,next){
   if(specifier==='sdk'||specifier==='sdk/db')return {url:runtimeUrl,shortCircuit:true};
   return next(specifier,context);
  }
 });
 const database=new DatabaseSync(':memory:');
 const schema=await import('../tgcloud/schema.js');
 for(const {name,columns,indices} of Object.values(schema)){
  database.exec('CREATE TABLE '+name+' ('+Object.values(columns).map(c=>[c.name,c.type,...c.options].join(' ')).join(',')+')');
  for(const idx of Object.values(indices||{}))database.exec('CREATE INDEX '+idx.name+' ON '+name+' ('+idx.columns.map(c=>c.name).join(',')+')');
 }
 const statements=(op,query,params={})=>{
  if(typeof query==='object'){params=query.params;query=query.sql;}
  return database.prepare(query)[op](params);
 };
 const docs=[],jobs=[],messages=[];
 db={
  get: async (...args)=>statements('get',...args),
  all: async (...args)=>statements('all',...args),
  run: async (...args)=>({rowsAffected:statements('run',...args).changes})
 };
 kv=stores();cache=stores();
 fetch=async()=>{throw Error('NETWORK_CALL_IN_TEST');};
 api={
  async sendDocument(input){docs.push(input);return {message_id:docs.length,document:{file_id:'telegram-'+docs.length}};},
  async sendMessage(input){messages.push(input);return {message_id:messages.length};}
 };
 tasks={async enqueue(name,input){jobs.push({name,input});}};
 await kv.set('private:config',{openaiKey:'fixture',allowedIds:[31,32]});
 const route=(await import('../tgcloud/endpoints/adminDashboard.js')).default;
 const account=await import('../tgcloud/lib/accounts.js');
 return {database,db,kv,cache,docs,messages,jobs,account,network(handler){fetch=handler;},call:(id,input)=>route(input,{initData:{user:{id}}}),
  close:()=>{database.close();hooks.deregister();}};
}

export let db,kv,cache,api,fetch,tasks;
export const FormData=globalThis.FormData;
export class InputFile {
 constructor(bytes,name,options){Object.assign(this,{bytes,name,options});}
}
export class EndpointError extends Error {
 constructor(message,parameters){super(message);this.parameters=parameters;}
}
