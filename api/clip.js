/* Short-lived files: answer recordings (10 minutes) and the host's own pictures (6 hours). Names are random and unguessable. */
const store=require('../lib-store.js');
module.exports=async(q,s)=>{
  if(/^https:\/\/rolanddutoit\.github\.io$/.test(q.headers.origin||'')){s.setHeader('access-control-allow-origin',q.headers.origin);s.setHeader('vary','origin');s.setHeader('access-control-allow-headers','content-type');if(q.method==='OPTIONS'){s.statusCode=204;return s.end()}} // the same game is also served from GitHub Pages
  const u=new URL(q.url,'http://x'),k=u.searchParams.get('k')||'',code=u.searchParams.get('room')||'',db=store.db(),bad=(n,m)=>{s.statusCode=n;s.end(m)};
  if(!/^[a-z0-9]{20}$/.test(k))return bad(400,'bad name');if(!db)return bad(503,'no database');
  if(q.method==='GET'){const b=await db.getBuffer('tb:file:'+k);if(!b)return bad(404,'gone');const jpg=b[0]===0xff&&b[1]===0xd8;s.setHeader('content-type',jpg?'image/jpeg':'application/octet-stream');s.setHeader('x-content-type-options','nosniff');s.setHeader('cache-control','private, max-age=3600');return s.end(b)}
  if(q.method!=='POST')return bad(405,'no');
  const parts=[];let n=0;for await(const c of q){n+=c.length;if(n>1e6)return bad(413,'too big');parts.push(c)}
  const b=Buffer.concat(parts),pic=b[0]===0xff&&b[1]===0xd8;if(!n)return bad(400,'empty');
  if(!(/^[A-Z]{4}$/.test(code)&&await db.exists('tb:room:'+code)))return bad(403,'no room');
  const ok=await db.set('tb:file:'+k,b,'EX',pic?6*3600:600,'NX');s.statusCode=ok?200:409;s.end(ok?'ok':'taken')};
