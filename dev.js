// Run it on your own computer: REDIS_URL=redis://127.0.0.1:6379 node dev.js 3000
const fs=require('fs'),path=require('path'),server=require('./api/room.js'),clip=require('./api/clip.js');
const own=server.listeners('request')[0];server.removeAllListeners('request');
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm','.gz':'application/gzip'};
server.on('request',(q,s)=>{const p=new URL(q.url,'http://x').pathname;if(p==='/api/room')return own(q,s);if(p==='/api/clip')return clip(q,s);if(p==='/api/bad')return require('./api/bad.js')(q,s);
  const f=path.join(__dirname,path.normalize(p==='/'?'/index.html':p));fs.readFile(f,(e,b)=>{if(e||!f.startsWith(__dirname)){s.statusCode=404;return s.end()}s.setHeader('content-type',T[path.extname(f)]||'text/plain');s.end(b)})});
server.listen(+process.argv[2]||3000,()=>console.log('http://localhost:'+(+process.argv[2]||3000)));
