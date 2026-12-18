'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {validInput,guestCan} = require('./night.cjs');
const rooms = require('./rooms.cjs');
const files = {
  '/':['app/index.html','text/html'],
  '/toss.png':['app/toss.png','image/png'],
  '/tokens.css':['app/tokens.css','text/css'],
  '/style.css':['app/style.css','text/css'],
  '/seongsu.woff2':['app/seongsu.woff2','font/woff2'],
  '/qrcode.js':['app/qrcode.js','text/javascript'],
  '/map.js':['app/map.js','text/javascript'],
  '/map.css':['app/map.css','text/css'],
  '/app.js':['app/app.js','text/javascript'],
  '/estimate.js':['estimate.cjs','text/javascript'],
  '/insights.js':['app/insights.js','text/javascript'],
  '/data/insights.json':['data/insights.json','application/json'],
  '/demand.js':['app/demand.js','text/javascript'],
  '/data/cliff.json':['data/cliff.json','application/json'],
  '/data/hourly.json':['data/hourly.json','application/json'],
  '/data/forecast.json':['data/forecast.json','application/json']
};
const meals = new Set(require('./data/shops.json').flatMap(s=>s.menu.flatMap(d=>[d.id,s.id+'-'+d.id])));
function photoList(folder) {
  const available = [];
  for (const id of meals) {
    const route=folder+id+'.webp';
    if (fs.existsSync(path.join(__dirname,'app'+route))) {
      files[route]=['app'+route,'image/webp'];
      available.push(id);
    }
  }
  return available.join(' ');
}
const photos=photoList('/food/'), large=photoList('/food/800/');
function server(now) {
  const sessions = rooms(now);
  const sweep = setInterval(sessions.expire,60_000).unref();
  const app = http.createServer(async (req,res) => {
    function send(status, data='', type='text/plain') {
      if (process.env.SERVED_COMMIT) res.setHeader('X-Commit',process.env.SERVED_COMMIT);
      res.writeHead(status,{
        'Content-Type':type.startsWith('image/') ? type : type+'; charset=utf-8',
        'Cache-Control':type==='image/webp' ? 'private, max-age=3600' : 'no-store',
        'Content-Security-Policy':"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'
      });
      res.end(data);
    }
    try {
      const route = req.url.split('?')[0];
      if (['GET','HEAD'].includes(req.method) && Object.hasOwn(files,route)) {
        const [name,type] = files[route];
        const file = fs.readFileSync(path.join(__dirname,name));
        if (route === '/') {
          const map = fs.readFileSync(path.join(__dirname,'app/map.html'),'utf8')
            .replace('<!-- food-photos -->',photos).replace('<!-- food-large -->',large);
          return send(200,file.toString().replace('<!-- guest-map -->',()=>map),type);
        }
        return send(200,file,type);
      }
      if (route !== '/state') return send(404);
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return send(403);
      const guest = 'x-scene-guest' in req.headers;
      const id = req.headers[guest ? 'x-scene-guest' : 'x-scene-view'];
      if (!/^[a-f0-9]{32}$/.test(id || '')) return send(400);
      let input;
      if (req.method === 'POST') {
        if (req.headers['content-type'] !== 'application/json') return send(415);
        let s = '';
        for await (const chunk of req) {
          s += chunk;
          if (s.length > 2048) return send(413);
        }
        input = JSON.parse(s);
        if (!validInput(input)) return send(400);
      } else if (req.method !== 'GET') return send(405);
      if (guest && input && !guestCan(input.action)) return send(403);
      const state = sessions.visit(id,guest,input);
      if (!state) return send(410);
      send(200,JSON.stringify(state),'application/json');
    } catch { send(400); }
  });
  return app.on('close',()=>clearInterval(sweep));
}
if (require.main === module) {
  const app = server();
  app.listen(Number(process.argv[2] || process.env.PORT || 8080),process.env.HOST || '127.0.0.1',()=>console.log('Listening on port',app.address().port));
}
module.exports = server;
