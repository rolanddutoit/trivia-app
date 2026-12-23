// Shared Redis connection. Vercel's Upstash integration provides KV_URL or REDIS_URL.
const Redis=require('ioredis');
const url=()=>[process.env.REDIS_URL,process.env.KV_URL,process.env.UPSTASH_REDIS_URL].find(u=>/^rediss?:/.test(u||''));
const open=()=>{const u=url();if(!u)return null;const r=new Redis(u,{maxRetriesPerRequest:3,connectTimeout:8000,...(/upstash\.io/.test(u)?{tls:{}}:{})});r.on('error',e=>console.error('redis',e.message));return r};
let main;exports.db=()=>main??=open();exports.open=open;
