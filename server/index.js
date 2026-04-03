const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  maxHttpBufferSize: 1e6
});

// Хранилище в памяти
const waitingUsers = new Set();        // Пользователи в поиске
const activeSessions = new Map();      // Активные сессии: sessionId -> { user1, user2 }
const userSessions = new Map();        // socketId -> sessionId
const userPairs = new Map();           // socketId -> partnerSocketId
const blacklists = new Map();          // socketId -> Set(blacklistedSocketIds)

let onlineCount = 0;
let searchingCount = 0;

function generateSessionId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

function broadcastStats() {
  io.emit('stats:update', {
    online: onlineCount,
    searching: searchingCount
  });
}

io.on('connection', (socket) => {
  console.log(`Пользователь подключился: ${socket.id}`);
  onlineCount++;
  broadcastStats();

  // Начало поиска собеседника
  socket.on('search:start', () => {
    // Проверяем, не в сессии ли уже пользователь
    if (userSessions.has(socket.id)) {
      return;
    }

    // Проверяем, не в очереди ли уже
    if (waitingUsers.has(socket.id)) {
      return;
    }

    // Получаем blacklist пользователя
    const userBlacklist = blacklists.get(socket.id) || new Set();

    // Ищем подходящего собеседника
    let foundPartner = null;
    for (const waitingId of waitingUsers) {
      if (waitingId === socket.id) continue;
      
      // Проверяем взаимные blacklist'ы
      const partnerBlacklist = blacklists.get(waitingId) || new Set();
      if (userBlacklist.has(waitingId) || partnerBlacklist.has(socket.id)) {
        continue;
      }

      foundPartner = waitingId;
      break;
    }

    if (foundPartner) {
      // Создаем сессию
      waitingUsers.delete(foundPartner);
      searchingCount = waitingUsers.size;
      
      const sessionId = generateSessionId();
      activeSessions.set(sessionId, {
        user1: foundPartner,
        user2: socket.id,
        createdAt: Date.now()
      });

      userSessions.set(foundPartner, sessionId);
      userSessions.set(socket.id, sessionId);
      userPairs.set(foundPartner, socket.id);
      userPairs.set(socket.id, foundPartner);

      // Уведомляем обоих пользователей
      io.to(foundPartner).emit('search:found', { sessionId });
      socket.emit('search:found', { sessionId });

      console.log(`Сессия создана: ${sessionId} между ${foundPartner} и ${socket.id}`);
    } else {
      // Добавляем в очередь
      waitingUsers.add(socket.id);
      searchingCount = waitingUsers.size;
      socket.emit('search:waiting');
    }

    broadcastStats();
  });

  // Отмена поиска
  socket.on('search:cancel', () => {
    if (waitingUsers.has(socket.id)) {
      waitingUsers.delete(socket.id);
      searchingCount = waitingUsers.size;
      socket.emit('search:cancelled');
      broadcastStats();
    }
  });

  // Отправка сообщения
  socket.on('message:send', (data) => {
    const sessionId = userSessions.get(socket.id);
    if (!sessionId) return;

    const partnerId = userPairs.get(socket.id);
    if (!partnerId) return;

    const message = {
      id: Date.now() + Math.random(),
      text: data.text.substring(0, 1000), // Ограничение длины
      sender: socket.id,
      timestamp: Date.now()
    };

    // Отправляем отправителю
    socket.emit('message:received', message);

    // Отправляем получателю
    io.to(partnerId).emit('message:received', message);

    console.log(`Сообщение в сессии ${sessionId}: ${message.text}`);
  });

  // Прерывание сессии
  socket.on('session:end', () => {
    endSession(socket.id);
  });

  // Добавление в черный список
  socket.on('blacklist:add', (data) => {
    const partnerId = data.partnerId;
    if (!blacklists.has(socket.id)) {
      blacklists.set(socket.id, new Set());
    }
    blacklists.get(socket.id).add(partnerId);
    console.log(`Пользователь ${socket.id} добавил ${partnerId} в черный список`);
  });

  // Отключение
  socket.on('disconnect', () => {
    console.log(`Пользователь отключился: ${socket.id}`);
    onlineCount--;
    
    endSession(socket.id);
    
    // Удаляем из очереди поиска
    waitingUsers.delete(socket.id);
    searchingCount = waitingUsers.size;
    
    // Очищаем blacklist (они временные)
    blacklists.delete(socket.id);
    
    broadcastStats();
  });
});

function endSession(socketId) {
  const sessionId = userSessions.get(socketId);
  if (!sessionId) return;

  const session = activeSessions.get(sessionId);
  if (!session) return;

  const partnerId = session.user1 === socketId ? session.user2 : session.user1;

  // Удаляем сессию
  activeSessions.delete(sessionId);
  userSessions.delete(socketId);
  userSessions.delete(partnerId);
  userPairs.delete(socketId);
  userPairs.delete(partnerId);

  // Уведомляем партнера
  io.to(partnerId).emit('session:ended', { reason: 'partner_disconnected' });

  console.log(`Сессия ${sessionId} завершена`);
}

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`🕳️  VOID Chat Server запущен на порту ${PORT}`);
});