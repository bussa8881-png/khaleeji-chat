// ============================================================
// خليجِي — خادم دردشة مجهولة يربط غريبين حقيقيين معًا
// مطابقة عشوائية بلا فلاتر (أي شخص، أي دولة، بلا أسماء، بلا ملصقات اهتمامات)
// ============================================================
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  maxHttpBufferSize: 1e5, // 100KB per message
});

// خدمة الواجهة الثابتة
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ============================================================
// منطق المطابقة — FIFO بسيط: أول منتظِر يُطابَق مع التالي مباشرة
// ============================================================
const waiting = new Map();   // socketId -> socket
const partners = new Map();  // socketId -> partnerSocketId

function nowOnline() {
  return io.engine.clientsCount;
}

// ربط غريبين (بلا بيانات شخصية إطلاقًا — لا اسم، لا دولة، لا ملصقات)
function pairThem(a, b) {
  waiting.delete(a.id);
  waiting.delete(b.id);
  partners.set(a.id, b.id);
  partners.set(b.id, a.id);
  a.emit('matched', { onlineCount: nowOnline() });
  b.emit('matched', { onlineCount: nowOnline() });
  console.log(`[MATCH] ${a.id} ⇄ ${b.id} | online: ${nowOnline()}`);
}

// فصل غريبين (عند التخطّي أو الانقطاع)
function disconnectPair(socketId, reason) {
  const partnerId = partners.get(socketId);
  if (partnerId) {
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('partner_left', { reason });
    }
    partners.delete(partnerId);
  }
  partners.delete(socketId);
  waiting.delete(socketId);
}

// ============================================================
// اتصالات Socket.io
// ============================================================
io.on('connection', (socket) => {
  console.log(`[CONNECT] ${socket.id} | online: ${nowOnline()}`);
  io.emit('online_count', nowOnline());

  // بدء البحث عن غريب (بلا بيانات — المطابقة عشوائية مع أي شخص)
  socket.on('start_search', (data, ack) => {
    // إن كان في غرفة سابقة، افصلها أولًا
    disconnectPair(socket.id, 'new_search');

    // ابحث عن أي منتظِر آخر (FIFO)
    let match = null;
    for (const [id, sock] of waiting) {
      if (id !== socket.id) { match = sock; break; }
    }
    if (match) {
      pairThem(socket, match);
    } else {
      waiting.set(socket.id, socket);
      socket.emit('searching', { position: waiting.size, onlineCount: nowOnline() });
      console.log(`[WAIT] ${socket.id} | queue: ${waiting.size}`);
    }
    if (ack) ack({ ok: true });
  });

  // إلغاء البحث
  socket.on('cancel_search', () => {
    waiting.delete(socket.id);
    console.log(`[CANCEL] ${socket.id}`);
  });

  // رسالة نصية
  socket.on('chat_message', (data, ack) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) { if (ack) ack({ ok: false, error: 'no_partner' }); return; }
    const text = String((data && data.text) || '').slice(0, 1000);
    if (!text.trim()) { if (ack) ack({ ok: false, error: 'empty' }); return; }
    const ts = Date.now();
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('chat_message', { text, ts });
    }
    if (ack) ack({ ok: true, ts });
  });

  // ملصق GIF
  socket.on('sticker', (data, ack) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) { if (ack) ack({ ok: false, error: 'no_partner' }); return; }
    const url = String((data && data.url) || '').slice(0, 500);
    if (!url) { if (ack) ack({ ok: false, error: 'empty' }); return; }
    const ts = Date.now();
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('sticker', { url, ts });
    }
    if (ack) ack({ ok: true, ts });
  });

  // مؤشر الكتابة
  socket.on('typing', (data) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit('typing', { isTyping: !!(data && data.isTyping) });
  });

  // تخطّي / غريب جديد
  socket.on('skip', () => {
    console.log(`[SKIP] ${socket.id}`);
    disconnectPair(socket.id, 'skip');
  });

  // انقطاع الاتصال
  socket.on('disconnect', () => {
    console.log(`[DISCONNECT] ${socket.id} | online: ${nowOnline()}`);
    disconnectPair(socket.id, 'disconnect');
    io.emit('online_count', nowOnline());
  });
});

// ============================================================
// تشغيل الخادم
// ============================================================
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`\n  خليجِي يعمل على http://${HOST}:${PORT}\n  دردشة مجهولة حقيقية — مطابقة عشوائية\n`);
});
