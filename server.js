require('dotenv').config();
const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const TelegramBot=require('node-telegram-bot-api');
const path=require('path');
const app=express();const server=http.createServer(app);const io=new Server(server);
const PORT=process.env.PORT||3000;const WEBAPP_URL=process.env.WEBAPP_URL||`http://localhost:${PORT}`;
const BOT_TOKEN=process.env.BOT_TOKEN;const BOT_USERNAME=process.env.BOT_USERNAME||'YOUR_BOT_USERNAME';
app.use(express.static(path.join(__dirname,'public')));app.get('/health',(req,res)=>res.json({ok:true}));
const rooms=new Map();
function err(socket,message){socket.emit('room:error',{message})}
function publicState(room,playerId){return {room:room.code,playerId,players:room.players.map(p=>({id:p.id,name:p.name})),host:room.host===playerId,mode:room.mode,count:room.count,cats:room.cats,questions:room.questions,index:room.index,answers:room.answers,nightDone:room.nightDone,nightTurn:room.nightTurn,status:room.status}}
function emitRoom(room){for(const p of room.players){const s=io.sockets.sockets.get(p.socketId);if(s)s.emit('room:state',publicState(room,p.id))}}
function attach(socket,room,playerId){socket.join(room.code);const p=room.players.find(x=>x.id===playerId);if(p)p.socketId=socket.id;socket.emit('room:state',publicState(room,playerId));emitRoom(room)}
function makeCode(){let c;do{c=Math.random().toString(36).slice(2,7).toUpperCase()}while(rooms.has(c));return c}
io.on('connection',socket=>{
 socket.on('room:create',({name,playerId})=>{const code=makeCode();const room={code,host:playerId,players:[{id:playerId,name:(name||'Игрок 1').slice(0,24),socketId:socket.id}],mode:'who',count:10,cats:[],questions:[],index:0,answers:{},nightDone:{},nightTurn:0,status:'waiting'};rooms.set(code,room);socket.join(code);socket.emit('room:created',{room:code,playerId,players:room.players});});
 socket.on('room:join',({room:code,playerId,name})=>{const room=rooms.get(String(code||'').toUpperCase());if(!room)return err(socket,'Комната не найдена. Проверьте ссылку.');let p=room.players.find(x=>x.id===playerId);if(!p){if(room.players.length>=2)return err(socket,'В этой комнате уже два игрока.');p={id:playerId,name:(name||'Игрок 2').slice(0,24),socketId:socket.id};room.players.push(p)}p.socketId=socket.id;attach(socket,room,playerId)});
 socket.on('game:start',({room:code,playerId})=>{const r=rooms.get(code);if(!r||r.host!==playerId||r.players.length!==2)return err(socket,'Нужно дождаться второго игрока.');if(!r.questions.length)return err(socket,'Сначала настройте игру.');r.status='playing';emitRoom(r)});
 socket.on('game:answer',({room:code,playerId,answer,index})=>{const r=rooms.get(code);if(!r||r.status!=='playing'||r.index!==index||!r.players.some(p=>p.id===playerId))return;const a=r.answers[index]||(r.answers[index]={});if(a[playerId]!==undefined)return;a[playerId]=answer;emitRoom(r)});
 socket.on('game:skip',({room:code,playerId,index})=>{const r=rooms.get(code);if(!r||r.index!==index||!r.players.some(p=>p.id===playerId))return;if(r.mode==='who'){const a=r.answers[index]||(r.answers[index]={});a[playerId]='__skip__';if(Object.keys(a).length===2)emitRoom(r);else emitRoom(r)}else{r.nightDone[index]=r.nightDone[index]||{};r.nightDone[index][playerId]=true;emitRoom(r)}});
 socket.on('game:nightDone',({room:code,playerId,index})=>{const r=rooms.get(code);if(!r||r.index!==index||!r.players.some(p=>p.id===playerId))return;r.nightDone[index]=r.nightDone[index]||{};r.nightDone[index][playerId]=true;if(Object.keys(r.nightDone[index]).length===1)r.nightTurn=1-r.players.findIndex(p=>p.id===playerId);emitRoom(r)});
 socket.on('game:next',({room:code,playerId,index})=>{const r=rooms.get(code);if(!r||r.index!==index||!r.players.some(p=>p.id===playerId))return;if(r.mode==='who'&&Object.keys(r.answers[index]||{}).length<2)return;if(r.mode==='night'&&Object.keys(r.nightDone[index]||{}).length<2)return;r.index++;r.nightTurn=0;if(r.index>=r.questions.length)r.status='ended';emitRoom(r)});
 socket.on('disconnect',()=>{});
});
// Questions are sent by the web client during configuration; server validates basic structure.
io.on('connection',socket=>socket.on('room:configure',({room:code,playerId,mode,count,cats,questions})=>{const r=rooms.get(code);if(!r||r.host!==playerId||r.players.length!==2)return err(socket,'Дождитесь подключения второго игрока.');if(!Array.isArray(questions)||!questions.length)return err(socket,'Выберите хотя бы одну категорию.');r.questions=questions.filter(q=>q&&typeof q.t==='string'&&typeof q.c==='string').slice(0,300);r.mode=mode==='night'?'night':'who';r.count=count;r.cats=cats;r.status='waiting';emitRoom(r)}));
let bot;if(BOT_TOKEN){bot=new TelegramBot(BOT_TOKEN,{polling:true});bot.onText(/\/start(?:\s+(.+))?/,async(msg,match)=>{const payload=match?.[1]||'';const room=payload.startsWith('join_')?payload.slice(5):'';const url=room?`${WEBAPP_URL}/?room=${encodeURIComponent(room)}`:WEBAPP_URL;await bot.sendMessage(msg.chat.id,room?'Вас пригласили в игру! Нажмите, чтобы присоединиться ❤️':'Добро пожаловать! Запустите игру кнопкой ниже ❤️',{reply_markup:{inline_keyboard:[[{text:room?'Присоединиться к игре':'Открыть игру',web_app:{url}}]]}})});bot.on('polling_error',e=>console.error('Telegram polling:',e.message));}
server.listen(PORT,()=>console.log(`Server listening on ${PORT}`));
