const http = require('http');
const WebSocket = require('ws');
const rooms = new Map();
const server = http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,service:'razlom-winter-race'}));}
  res.writeHead(200,{'content-type':'text/plain'});res.end('РАЗЛОМ Winter Race WebSocket server');
});
const wss = new WebSocket.Server({server});
function send(ws,data){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));}
function state(room){return {type:'state',state:room.state,players:[...room.players.values()].map(p=>({id:p.id,name:p.name,ready:p.ready,lap:p.lap})),startedAt:room.startedAt};}
function broadcast(room){const data=state(room);for(const p of room.players.values())send(p.ws,data);}
function clean(room){if(room.players.size===0)rooms.delete(room.id);}
function finish(room){if(room.state!=='racing')return;room.state='finished';broadcast(room);}
wss.on('connection',ws=>{
 let player=null,room=null;
 ws.on('message',raw=>{
  let d;try{d=JSON.parse(raw)}catch{return}
  if(d.type==='join'){
   if(player)return;
   const id=String(d.roomId||'').replace(/[^A-Z0-9_-]/gi,'').slice(0,12);
   if(!id)return send(ws,{type:'error',message:'Некорректный код комнаты.'});
   room=rooms.get(id);if(!room){room={id,players:new Map(),state:'waiting',startedAt:0,timer:null};rooms.set(id,room)}
   if(room.players.size>=2)return send(ws,{type:'error',message:'Комната уже заполнена. Создайте другой код.'});
   player={id:Math.random().toString(36).slice(2,10),name:String(d.name||'Гонщик').slice(0,16),ws,ready:false,lap:0};
   room.players.set(player.id,player);send(ws,{type:'joined',id:player.id});broadcast(room);return;
  }
  if(!player||!room)return;
  if(d.type==='state_request'){broadcast(room);return}
  if(d.type==='ready'){
   if(room.state==='racing')return;
   player.ready=true;broadcast(room);
   if(room.players.size===2&&[...room.players.values()].every(p=>p.ready)&&room.state==='waiting'){
    room.state='countdown';broadcast(room);
    room.timer=setTimeout(()=>{if(room.players.size===2){room.state='racing';room.startedAt=Date.now();broadcast(room);for(const p of room.players.values())send(p.ws,{type:'start',startedAt:room.startedAt})}},3200);
   }return;
  }
  if(d.type==='move'&&room.state==='racing'){
   const c=d.car||{};player.lap=Math.max(player.lap,Math.min(3,Number(d.lap)||0));
   for(const p of room.players.values())if(p.id!==player.id)send(p.ws,{type:'player',id:player.id,name:player.name,car:{x:Number(c.x)||0,y:Number(c.y)||0,a:Number(c.a)||0,v:Number(c.v)||0},lap:player.lap});
   return;
  }
  if(d.type==='lap'&&room.state==='racing'){player.lap=Math.max(player.lap,Math.min(3,Number(d.lap)||0));broadcast(room);return}
  if(d.type==='finish'&&room.state==='racing'){player.lap=3;player.finishTime=Number(d.time)||0;room.finishers=(room.finishers||0)+1;if(room.finishers>=2)finish(room);else broadcast(room);return}
 });
 ws.on('close',()=>{if(player&&room){room.players.delete(player.id);if(room.timer)clearTimeout(room.timer);if(room.state!=='finished')room.state='waiting';broadcast(room);clean(room)}});
});
const port=process.env.PORT||10000;server.listen(port,'0.0.0.0',()=>console.log('Winter Race server listening on '+port));