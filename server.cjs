'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {departures} = require('./night.cjs');
const rooms = require('./rooms.cjs');
const types = {'/':'text/html','/tokens.css':'text/css','/style.css':'text/css','/seongsu.woff2':'font/woff2','/qrcode.js':'text/javascript','/app.js':'text/javascript'};
function server(now) {
  const sessions = rooms(now);
  const sweep = setInterval(sessions.expire,60_000).unref();
  const app = http.createServer(async (req,res) => {
    function send(status, data='', type='text/plain') {
      if (process.env.SERVED_COMMIT) res.setHeader('X-Commit',process.env.SERVED_COMMIT);
      res.writeHead(status,{
        'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data:; base-uri 'none'; form-action 'none'",
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'
      });
      res.end(data);
    }
    try {
      const route = req.url.split('?')[0];
      if (['GET','HEAD'].includes(req.method) && Object.hasOwn(types,route)) {
        const name = route === '/' ? 'index.html' : route.slice(1);
        return send(200,fs.readFileSync(path.join(__dirname,'app',name)),types[route]);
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
          if (s.length > 512) return send(413);
        }
        input = JSON.parse(s);
        if (!['depart','request','decline','extend','withdraw','soldout','reset'].includes(input.action)) return send(400);
        if (input.action === 'depart' && (typeof input.at !== 'string' || !Object.hasOwn(departures,input.at))) return send(400);
      } else if (req.method !== 'GET') return send(405);
      if (guest && input && !['request','depart'].includes(input.action)) return send(403);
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
