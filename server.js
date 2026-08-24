// server.js
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-change-this-in-production';

// Настройка папки для загружаемых файлов
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});
const upload = multer({ storage: storage });

// Вспомогательная функция проверки колонок
function getUserTableColumns() {
  try {
    return db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
  } catch (e) {
    return [];
  }
}

// Инициализация таблицы базы знаний
try {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS kb_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      material_type TEXT NOT NULL,
      description TEXT,
      file_path_or_url TEXT,
      author_id INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
} catch (e) {
  console.error("Ошибка инициализации таблицы kb_materials:", e.message);
}

// Проверка и добавление колонки explanation в таблицу questions
try {
  const tableInfo = db.prepare("PRAGMA table_info(questions)").all();
  const hasExplanation = tableInfo.some(col => col.name === 'explanation');
  if (!hasExplanation) {
    db.prepare("ALTER TABLE questions ADD COLUMN explanation TEXT").run();
  }
} catch (e) {
  console.error("Ошибка проверки/добавления колонки explanation:", e.message);
}

// Гарантированное создание/обновление аккаунта администратора/преподавателя
try {
  const hash = bcrypt.hashSync('11111111', 10);
  const userCols = getUserTableColumns();

  let adminExists = null;
  if (userCols.includes('username')) {
    adminExists = db.prepare("SELECT id FROM users WHERE LOWER(email) = 'admin' OR LOWER(username) = 'admin'").get();
  } else {
    adminExists = db.prepare("SELECT id FROM users WHERE LOWER(email) = 'admin'").get();
  }

  if (!adminExists) {
    if (userCols.includes('username')) {
      db.prepare("INSERT INTO users (email, username, password_hash, role, full_name) VALUES ('admin', 'admin', ?, 'teacher', 'Преподаватель')").run(hash);
    } else {
      db.prepare("INSERT INTO users (email, password_hash, role, full_name) VALUES ('admin', ?, 'teacher', 'Преподаватель')").run(hash);
    }
    console.log('>>> [INIT] Учётная запись администратора admin / 11111111 успешно создана!');
  } else {
    db.prepare("UPDATE users SET password_hash = ?, role = 'teacher' WHERE id = ?").run(hash, adminExists.id);
    console.log('>>> [INIT] Учётная запись admin найдена, пароль сброшен на 11111111, роль: teacher');
  }
} catch (e) {
  console.error("Ошибка проверки/создания аккаунта преподавателя:", e.message);
}

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Middleware для отключения кэширования динамических API запросов
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// ==========================================
// MIDDLEWARE ДЛЯ ЗАЩИТЫ РОЛЕЙ
// ==========================================

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Сессия истекла или токен недействителен' });
    req.user = user;
    next();
  });
}

function requireTeacher(req, res, next) {
  if (req.user && req.user.role === 'teacher') {
    next();
  } else {
    res.status(403).json({ error: 'Доступ разрешен только преподавателям' });
  }
}

// Защищенная отдача HTML-страницы панели преподавателя
app.get('/index_admin_home.html', (req, res, next) => {
  const authHeader = req.headers['authorization'] || req.query.token;
  const token = authHeader ? (authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : authHeader) : null;

  if (!token) {
    return res.redirect('/admin-auth.html');
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err || decoded.role !== 'teacher') {
      return res.redirect('/admin-auth.html');
    }
    next();
  });
});

// Статические файлы
app.use(express.static('.'));
app.use('/uploads', express.static(UPLOADS_DIR));

// Глушение 404 ошибки favicon
app.get('/favicon.ico', (req, res) => res.status(204).end());

// ==========================================
// 0. АУТЕНТИФИКАЦИЯ И РЕГИСТРАЦИЯ (AUTH)
// ==========================================

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, username } = req.body;
    const loginTarget = (email || username || '').trim();

    if (!loginTarget || !password) {
      return res.status(400).json({ error: 'Введите логин/email и пароль' });
    }

    const userCols = getUserTableColumns();
    const hasUsername = userCols.includes('username');
    const hasFullName = userCols.includes('full_name');

    let query = 'SELECT * FROM users WHERE LOWER(email) = LOWER(?)';
    let queryParams = [loginTarget];

    if (hasUsername && hasFullName) {
      query = 'SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?) OR LOWER(full_name) = LOWER(?)';
      queryParams = [loginTarget, loginTarget, loginTarget];
    } else if (hasUsername) {
      query = 'SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)';
      queryParams = [loginTarget, loginTarget];
    } else if (hasFullName) {
      query = 'SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(full_name) = LOWER(?)';
      queryParams = [loginTarget, loginTarget];
    }

    const user = db.prepare(query).get(...queryParams);

    if (!user) {
      return res.status(400).json({ error: 'Пользователь не найден' });
    }

    const storedPass = user.password_hash || user.password;
    let isValid = false;

    if (storedPass) {
      if (storedPass.startsWith('$2a$') || storedPass.startsWith('$2b$')) {
        isValid = bcrypt.compareSync(password, storedPass);
      } else {
        isValid = (password === storedPass);
      }
    }

    if (!isValid) {
      return res.status(400).json({ error: 'Неверный пароль' });
    }

    const userRole = user.role || 'student';
    const fullName = user.full_name || (userCols.includes('username') ? user.username : null) || user.email || 'Пользователь';
    const token = jwt.sign({ id: user.id, email: user.email, role: userRole }, JWT_SECRET, { expiresIn: '24h' });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: fullName,
        group_name: user.group_name || null,
        role: userRole
      }
    });
  } catch (err) {
    console.error('ERROR POST /api/auth/login:', err);
    res.status(500).json({ error: 'Ошибка сервера при авторизации' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, full_name, group_name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email и пароль обязательные' });
    }

    const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Пользователь с таким email уже существует' });
    }

    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync(password, salt);
    const role = 'student';
    
    const nameToSave = (full_name && full_name.trim() !== '') ? full_name.trim() : email.split('@')[0];

    const userCols = getUserTableColumns();
    
    let insertQuery = 'INSERT INTO users (email, password_hash, role';
    let placeholders = '?, ?, ?';
    let values = [email, passwordHash, role];

    if (userCols.includes('full_name')) {
      insertQuery += ', full_name';
      placeholders += ', ?';
      values.push(nameToSave);
    } else if (userCols.includes('username')) {
      insertQuery += ', username';
      placeholders += ', ?';
      values.push(nameToSave);
    }

    if (userCols.includes('group_name') && group_name) {
      insertQuery += ', group_name';
      placeholders += ', ?';
      values.push(group_name);
    }

    insertQuery += `) VALUES (${placeholders})`;

    const stmt = db.prepare(insertQuery);
    const result = stmt.run(...values);
    const userId = result.lastInsertRowid;

    const token = jwt.sign({ id: userId, email, role }, JWT_SECRET, { expiresIn: '24h' });

    res.status(201).json({
      ok: true,
      token,
      user: {
        id: userId,
        email,
        full_name: nameToSave,
        group_name: group_name || null,
        role
      }
    });

  } catch (err) {
    console.error('ERROR POST /api/auth/register:', err);
    res.status(500).json({ error: 'Ошибка сервера при регистрации' });
  }
});

// ==========================================
// 1. РАБОТА С ТЕСТАМИ (QUIZZES)
// ==========================================

app.get('/api/quizzes', (req, res) => {
  try {
    const quizzes = db.prepare('SELECT * FROM quizzes ORDER BY id DESC').all();
    res.json(quizzes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/quizzes/:id', (req, res) => {
  try {
    const quizId = req.params.id;
    const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId);
    
    if (!quiz) return res.status(404).json({ error: 'Тест не найден' });

    const qCols = db.prepare("PRAGMA table_info(questions)").all().map(c => c.name);
    const quizIdCol = qCols.includes('quiz_id') ? 'quiz_id' : 'quizId';

    const questions = db.prepare(`SELECT * FROM questions WHERE ${quizIdCol} = ?`).all(quizId);
    const optionStmt = db.prepare('SELECT * FROM options WHERE question_id = ?');

    const formattedQuestions = questions.map(q => ({
      ...q,
      explanation: q.explanation || '',
      options: optionStmt.all(q.id)
    }));

    res.json({ ...quiz, questions: formattedQuestions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/quizzes', authenticateToken, requireTeacher, (req, res) => {
  try {
    const { title, time_limit_minutes, questions } = req.body;
    let teacherId = req.user.id;

    const qCols = db.prepare("PRAGMA table_info(questions)").all().map(c => c.name);
    const quizIdCol = qCols.includes('quiz_id') ? 'quiz_id' : 'quizId';
    const hasPoints = qCols.includes('points');
    const hasExplanation = qCols.includes('explanation');

    const insertTransaction = db.transaction(() => {
      const quizStmt = db.prepare('INSERT INTO quizzes (title, time_limit_minutes, author_id) VALUES (?, ?, ?)');
      const quizResult = quizStmt.run(title, Number(time_limit_minutes) || 30, Number(teacherId));
      const quizId = quizResult.lastInsertRowid;

      if (!questions || !Array.isArray(questions)) return quizId;

      let qSql = `INSERT INTO questions (${quizIdCol}, question_text`;
      if (hasPoints) qSql += `, points`;
      if (hasExplanation) qSql += `, explanation`;
      qSql += `) VALUES (${quizId}, ?${hasPoints ? ', ?' : ''}${hasExplanation ? ', ?' : ''})`;

      const questionStmt = db.prepare(qSql);
      const optionStmt = db.prepare('INSERT INTO options (question_id, option_text, is_correct) VALUES (?, ?, ?)');

      for (const q of questions) {
        const qText = q.question_text || q.question || '';
        const qPoints = Number(q.points) || 1;
        const qExplanation = q.explanation || '';

        const qParams = [String(qText)];
        if (hasPoints) qParams.push(qPoints);
        if (hasExplanation) qParams.push(String(qExplanation));

        const qResult = questionStmt.run(...qParams);
        const questionId = qResult.lastInsertRowid;

        const opts = q.options || q.answers || [];
        if (Array.isArray(opts)) {
          opts.forEach((opt, idx) => {
            let optText = typeof opt === 'string' ? opt : (opt.option_text || opt.text || opt.answer || '');
            let isCorrect = 0;

            if (typeof opt === 'object' && opt.is_correct !== undefined) {
              isCorrect = opt.is_correct ? 1 : 0;
            } else if (q.correctIndex !== undefined) {
              isCorrect = (q.correctIndex === idx + 1 || q.correctIndex === idx) ? 1 : 0;
            } else if (idx === 0) {
              isCorrect = 1;
            }

            optionStmt.run(questionId, String(optText), isCorrect);
          });
        }
      }
      return quizId;
    });

    const quizId = insertTransaction();
    res.status(201).json({ ok: true, message: 'Тест успешно сохранён', quiz_id: quizId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/quizzes/:id', authenticateToken, requireTeacher, (req, res) => {
  try {
    const quizId = req.params.id;
    const { title, time_limit_minutes, questions } = req.body;

    const existing = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(quizId);
    if (!existing) return res.status(404).json({ error: 'Тест не найден' });

    const qCols = db.prepare("PRAGMA table_info(questions)").all().map(c => c.name);
    const quizIdCol = qCols.includes('quiz_id') ? 'quiz_id' : 'quizId';
    const hasPoints = qCols.includes('points');
    const hasExplanation = qCols.includes('explanation');

    const updateTransaction = db.transaction(() => {
      db.prepare('UPDATE quizzes SET title = ?, time_limit_minutes = ? WHERE id = ?')
        .run(title, Number(time_limit_minutes) || 30, quizId);

      if (questions && Array.isArray(questions)) {
        db.prepare(`DELETE FROM options WHERE question_id IN (SELECT id FROM questions WHERE ${quizIdCol} = ?)`).run(quizId);
        db.prepare(`DELETE FROM questions WHERE ${quizIdCol} = ?`).run(quizId);

        let qSql = `INSERT INTO questions (${quizIdCol}, question_text`;
        if (hasPoints) qSql += `, points`;
        if (hasExplanation) qSql += `, explanation`;
        qSql += `) VALUES (${quizId}, ?${hasPoints ? ', ?' : ''}${hasExplanation ? ', ?' : ''})`;

        const questionStmt = db.prepare(qSql);
        const optionStmt = db.prepare('INSERT INTO options (question_id, option_text, is_correct) VALUES (?, ?, ?)');

        for (const q of questions) {
          const qText = q.question_text || q.question || '';
          const qPoints = Number(q.points) || 1;
          const qExplanation = q.explanation || '';

          const qParams = [String(qText)];
          if (hasPoints) qParams.push(qPoints);
          if (hasExplanation) qParams.push(String(qExplanation));

          const qResult = questionStmt.run(...qParams);
          const questionId = qResult.lastInsertRowid;

          const opts = q.options || q.answers || [];
          if (Array.isArray(opts)) {
            opts.forEach((opt, idx) => {
              let optText = typeof opt === 'string' ? opt : (opt.option_text || opt.text || opt.answer || '');
              let isCorrect = 0;

              if (typeof opt === 'object' && opt.is_correct !== undefined) {
                isCorrect = opt.is_correct ? 1 : 0;
              } else if (q.correctIndex !== undefined) {
                isCorrect = (q.correctIndex === idx + 1 || q.correctIndex === idx) ? 1 : 0;
              } else if (idx === 0) {
                isCorrect = 1;
              }

              optionStmt.run(questionId, String(optText), isCorrect);
            });
          }
        }
      }
    });

    updateTransaction();
    res.json({ ok: true, message: 'Тест успешно обновлен' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/quizzes/:id', authenticateToken, requireTeacher, (req, res) => {
  try {
    const quizId = req.params.id;
    const existing = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(quizId);
    if (!existing) return res.status(404).json({ error: 'Тест не найден' });

    const qCols = db.prepare("PRAGMA table_info(questions)").all().map(c => c.name);
    const quizIdCol = qCols.includes('quiz_id') ? 'quiz_id' : 'quizId';

    const deleteTransaction = db.transaction(() => {
      db.prepare(`DELETE FROM options WHERE question_id IN (SELECT id FROM questions WHERE ${quizIdCol} = ?)`).run(quizId);
      db.prepare(`DELETE FROM questions WHERE ${quizIdCol} = ?`).run(quizId);
      db.prepare('DELETE FROM results WHERE quiz_id = ?').run(quizId);
      db.prepare('DELETE FROM quizzes WHERE id = ?').run(quizId);
    });

    deleteTransaction();
    res.json({ ok: true, message: 'Тест успешно удален' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. БАЗА ЗНАНИЙ (KNOWLEDGE BASE)
// ==========================================

app.post('/api/kb', authenticateToken, requireTeacher, upload.single('file'), async (req, res) => {
  try {
    const { title, description, material_type, url } = req.body;
    let filePathOrUrl = url;
    if (req.file) {
      filePathOrUrl = `/uploads/${req.file.filename}`;
    }

    if (!filePathOrUrl) {
      return res.status(400).json({ error: 'Необходимо указать ссылку или загрузить файл' });
    }

    const query = `
      INSERT INTO kb_materials (author_id, title, description, material_type, file_path_or_url)
      VALUES (?, ?, ?, ?, ?)
    `;
    
    const stmt = db.prepare(query);
    const info = stmt.run(req.user.id, title, description || '', material_type, filePathOrUrl);

    res.status(201).json({ success: true, id: info.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/kb', (req, res) => {
  try {
    const materials = db.prepare('SELECT * FROM kb_materials ORDER BY created_at DESC').all();
    res.json(materials);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. РЕЗУЛЬТАТЫ ТЕСТИРОВАНИЯ (RESULTS)
// ==========================================

app.get('/api/results', authenticateToken, (req, res) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;

    const userCols = getUserTableColumns();
    const nameField = userCols.includes('full_name') 
      ? 'users.full_name' 
      : (userCols.includes('username') ? 'users.username' : 'NULL');

    let query = `
      SELECT 
        results.id,
        results.quiz_id,
        results.user_id,
        results.score,
        results.score AS percentage,
        results.created_at AS passed_at,
        COALESCE(${nameField}, users.email, 'Пользователь #' || results.user_id) AS student_name,
        users.group_name,
        quizzes.title AS quiz_title
      FROM results
      LEFT JOIN users ON results.user_id = users.id
      LEFT JOIN quizzes ON results.quiz_id = quizzes.id
    `;

    if (userRole !== 'teacher') {
      query += ` WHERE results.user_id = ?`;
    }

    query += ` ORDER BY results.created_at DESC`;

    const stmt = db.prepare(query);
    const results = (userRole === 'teacher') ? stmt.all() : stmt.all(userId);

    const requester = userRole === 'teacher' ? 'Преподаватель' : `Студент (ID: ${userId})`;
    console.log(`>>> [RESULTS GET] ${requester} запросил результаты. Всего записей: ${results.length}`);
    
    res.json(results);
  } catch (err) {
    console.error('ERROR GET /api/results:', err);
    res.status(500).json({ error: 'Ошибка сервера при получении результатов' });
  }
});

app.post('/api/results', authenticateToken, (req, res) => {
  try {
    const activeUserId = req.user.id;
    const { quiz_id, score, score_obtained, total_score } = req.body;

    if (!quiz_id || score === undefined) {
      return res.status(400).json({ error: 'Недостаточно данных (quiz_id и score обязательны)' });
    }

    const resultCols = db.prepare("PRAGMA table_info(results)").all().map(c => c.name);

    let query = 'INSERT INTO results (quiz_id, user_id, score';
    let placeholders = '?, ?, ?';
    let params = [quiz_id, activeUserId, score];

    if (resultCols.includes('score_obtained') && score_obtained !== undefined) {
      query += ', score_obtained';
      placeholders += ', ?';
      params.push(score_obtained);
    }

    if (resultCols.includes('total_score') && total_score !== undefined) {
      query += ', total_score';
      placeholders += ', ?';
      params.push(total_score);
    }

    query += `) VALUES (${placeholders})`;

    const stmt = db.prepare(query);
    const info = stmt.run(...params);

    console.log(`>>> [RESULTS] Успешно сохранен результат для user_id: ${activeUserId}, quiz_id: ${quiz_id}`);
    res.status(201).json({ success: true, id: info.lastInsertRowid });

  } catch (err) {
    console.error('ERROR POST /api/results:', err);
    res.status(500).json({ error: 'Ошибка базы данных при сохранении результата: ' + err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
});
