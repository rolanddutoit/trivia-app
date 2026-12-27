/* The shared list of questions a host has flagged as bad. Every phone leaves these out. */
const store=require('../lib-store.js');
module.exports=async(q,s)=>{s.setHeader('content-type','application/json');s.setHeader('access-control-allow-origin','*');s.setHeader('cache-control','no-store');
  if(q.method!=='GET'){s.statusCode=405;return s.end('{}')}
  try{const h=await store.db().hgetall('tb:bad');s.end(JSON.stringify({bad:Object.entries(h).map(([k,v])=>({k,...JSON.parse(v)}))}))}catch{s.statusCode=503;s.end('{"bad":[]}')}};
