// ====================================================
// 1. СОСТОЯНИЕ И РЕНДЕР
// ====================================================

let teacherQuizzes = [];
let kbMaterials = [];
let editingQuizId = null; 

const navStats = document.getElementById("nav-stats");
const navQuizzes = document.getElementById("nav-quizzes");
const navCreate = document.getElementById("nav-create");
const navKb = document.getElementById("nav-kb");

const secStats = document.getElementById("section-stats");
const secQuizzes = document.getElementById("section-quizzes");
const secCreate = document.getElementById("section-create");
const secQuizRunner = document.getElementById("section-quiz-runner");
const secKb = document.getElementById("section-kb");

const sidebarQuizListEl = document.getElementById("sidebar-quizzes-list");

function switchTab(activeBtn, activeSection) {
  [navStats, navQuizzes, navCreate, navKb].forEach(btn => btn?.classList.remove("active"));
  document.querySelectorAll(".sidebar-quiz-btn").forEach(btn => btn.classList.remove("active"));
  
  [secStats, secQuizzes, secCreate, secQuizRunner, secKb].forEach(sec => sec?.classList.add("hidden"));

  if (activeBtn) activeBtn.classList.add("active");
  if (activeSection) activeSection.classList.remove("hidden");
}

function resetBuilderForm() {
  editingQuizId = null;
  const form = document.getElementById("create-quiz-form");
  const formTitle = document.getElementById("builder-form-title");
  if (form) form.reset();
  if (formTitle) formTitle.textContent = "Конструктор нового теста";
  
  const container = document.getElementById("questions-builder-list");
  if (container) {
    container.innerHTML = "";
    questionCounter = 0;
    addQuestionBlock();
  }
}

navStats?.addEventListener("click", () => {
  loadStudentsResults();
  switchTab(navStats, secStats);
});

navQuizzes?.addEventListener("click", () => {
  loadQuizzes();
  switchTab(navQuizzes, secQuizzes);
});

navCreate?.addEventListener("click", () => {
  resetBuilderForm();
  switchTab(navCreate, secCreate);
});

navKb?.addEventListener("click", () => {
  loadKbMaterials("all");
  switchTab(navKb, secKb);
});

// ====================================================
// 2. ВЗАИМОДЕЙСТВИЕ С БЭКЕНДОМ (API)
// ====================================================

async function loadStudentsResults() {
  const tbody = document.getElementById("students-table-body");
  if (!tbody) return;

  const res = await apiRequest('/api/results');
  if (!res || !res.ok) return;

  const results = await res.json();
  tbody.innerHTML = "";

  results.forEach(row => {
    const percentage = row.percentage !== undefined ? row.percentage : (row.score || 0);
    const scoreObtained = row.score_obtained !== undefined ? row.score_obtained : (row.score || 0);
    const totalScore = row.total_score !== undefined ? row.total_score : 100;
    const passedAt = row.passed_at || row.created_at;
    const dateStr = passedAt ? new Date(passedAt).toLocaleString('ru-RU') : '—';
    const isPassed = percentage >= 60;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${row.student_name || row.username || 'Студент'} (${row.group_name || 'Б/Г'})</strong></td>
      <td>${row.quiz_title || 'Тест'}</td>
      <td>${dateStr}</td>
      <td>${scoreObtained} / ${totalScore}</td>
      <td>${percentage}%</td>
      <td><span class="badge-status ${isPassed ? 'passed' : 'failed'}">${isPassed ? 'Сдал' : 'Не сдал'}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

async function loadQuizzes() {
  const res = await apiRequest('/api/quizzes');
  if (!res || !res.ok) return;

  teacherQuizzes = await res.json();
  renderSidebarQuizzes();
  renderQuizzesGrid();
}

function renderSidebarQuizzes() {
  if (!sidebarQuizListEl) return;
  sidebarQuizListEl.innerHTML = "";
  
  teacherQuizzes.forEach(quiz => {
    const btn = document.createElement("button");
    btn.classList.add("sidebar-quiz-btn");
    btn.title = quiz.title;
    btn.innerHTML = `📄 ${quiz.title}`;
    
    btn.addEventListener("click", () => {
      switchTab(btn, secQuizRunner);
      if (typeof startQuizRunner === "function") {
        startQuizRunner(quiz);
      }
    });
    
    sidebarQuizListEl.appendChild(btn);
  });
}

function renderQuizzesGrid() {
  const grid = document.getElementById("quizzes-grid");
  if (!grid) return;
  grid.innerHTML = "";

  teacherQuizzes.forEach(quiz => {
    const card = document.createElement("div");
    card.classList.add("quiz-card");
    card.style.cssText = "display: flex; flex-direction: column; justify-content: space-between;";
    
    card.innerHTML = `
      <div>
        <h3>${quiz.title}</h3>
        <p>Лимит времени: <strong>${quiz.time_limit_minutes || 30} мин</strong></p>
      </div>
      <div style="display: flex; gap: 8px; margin-top: 16px; flex-wrap: wrap;">
        <button class="btn secondary" style="flex: 1;" onclick="launchQuizById(${quiz.id})">Запустить</button>
        <button class="btn secondary" style="background: #f59e0b; color: white;" onclick="editQuiz(${quiz.id})">✏️</button>
        <button class="btn danger" onclick="deleteQuizById(${quiz.id})">🗑️</button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function launchQuizById(id) {
  const quiz = teacherQuizzes.find(q => q.id === id);
  if (quiz && typeof startQuizRunner === "function") {
    switchTab(null, secQuizRunner);
    startQuizRunner(quiz);
  }
}

async function deleteQuizById(id) {
  const quiz = teacherQuizzes.find(q => q.id === id);
  const titleStr = quiz ? `"${quiz.title}"` : 'этот тест';

  if (!confirm(`Вы действительно хотите удалить ${titleStr}? Все связанные результаты студентов будут удалены.`)) {
    return;
  }

  const res = await apiRequest(`/api/quizzes/${id}`, {
    method: 'DELETE'
  });

  if (res && res.ok) {
    alert("Тест успешно удален!");
    loadQuizzes();
  } else {
    alert("Ошибка при удалении теста");
  }
}

async function editQuiz(id) {
  const res = await apiRequest(`/api/quizzes/${id}`);
  if (!res || !res.ok) {
    alert("Не удалось загрузить данные теста для редактирования");
    return;
  }

  const quizData = await res.json();
  editingQuizId = quizData.id;

  document.getElementById("quiz-title").value = quizData.title || "";
  document.getElementById("quiz-time").value = quizData.time_limit_minutes || 30;

  const formTitle = document.getElementById("builder-form-title");
  if (formTitle) formTitle.textContent = `Редактирование теста #${quizData.id}`;

  const container = document.getElementById("questions-builder-list");
  container.innerHTML = "";
  questionCounter = 0;

  const questions = quizData.questions || [];
  if (questions.length === 0) {
    addQuestionBlock();
  } else {
    questions.forEach(q => {
      addQuestionBlock();
      const currentCard = container.lastElementChild;
      
      currentCard.querySelector(".q-text").value = q.question_text || q.question || "";
      
      const explanationInput = currentCard.querySelector(".q-explanation");
      if (explanationInput) {
        explanationInput.value = q.explanation || "";
      }
      
      const options = q.options || [];
      let correctIdx = options.findIndex(opt => opt.is_correct);
      if (correctIdx === -1) correctIdx = 0;

      options.forEach((opt, idx) => {
        if (idx < 5) {
          currentCard.querySelector(`.q-opt-${idx}`).value = opt.option_text || opt.text || "";
        }
      });

      const radioToSelect = currentCard.querySelector(`input[name="correct_opt_${questionCounter}"][value="${correctIdx}"]`);
      if (radioToSelect) radioToSelect.checked = true;
    });
  }

  switchTab(navCreate, secCreate);
}

// ====================================================
// 3. КОНСТРУКТОР ТЕСТА
// ====================================================

let questionCounter = 0;
const questionsContainer = document.getElementById("questions-builder-list");
const addQuestionBtn = document.getElementById("add-question-btn");
const createQuizForm = document.getElementById("create-quiz-form");

function addQuestionBlock() {
  if (!questionsContainer) return;
  questionCounter++;
  const card = document.createElement("div");
  card.classList.add("question-build-card");
  card.dataset.qid = questionCounter;

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <h4 style="color:#0284c7;">Вопрос #${questionCounter}</h4>
      <button type="button" class="btn danger" onclick="this.closest('.question-build-card').remove()" style="padding:4px 10px; font-size:0.8rem;">Удалить</button>
    </div>
    
    <div class="form-group">
      <label>Текст вопроса</label>
      <textarea class="q-text" rows="2" placeholder="Введите текст вопроса..." required></textarea>
    </div>

    <div class="form-group">
      <label>Варианты ответов (отметьте точкой верный)</label>
      <div class="options-builder-list">
        ${[0, 1, 2, 3, 4].map(idx => `
          <div style="display:flex; gap:10px; align-items:center; margin-bottom:8px;">
            <input type="radio" name="correct_opt_${questionCounter}" value="${idx}" ${idx === 0 ? 'checked' : ''}>
            <input type="text" class="q-opt-${idx}" placeholder="Вариант ${idx + 1}" style="flex:1;">
          </div>
        `).join('')}
      </div>
    </div>

    <div class="form-group" style="margin-top: 12px;">
      <label>Объяснение при ошибке (необязательно)</label>
      <textarea class="q-explanation" rows="2" placeholder="Введите пояснение, почему этот ответ правильный..."></textarea>
    </div>
  `;

  questionsContainer.appendChild(card);
}

if (addQuestionBtn) {
  addQuestionBtn.addEventListener("click", addQuestionBlock);
}

if (createQuizForm) {
  createQuizForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const title = document.getElementById("quiz-title").value.trim();
    const timeLimit = parseInt(document.getElementById("quiz-time").value) || 30;

    const questionCards = questionsContainer.querySelectorAll(".question-build-card");
    if (questionCards.length === 0) {
      alert("Добавьте хотя бы один вопрос в тест!");
      return;
    }

    const compiledQuestions = [];

    questionCards.forEach(card => {
      const qText = card.querySelector(".q-text").value.trim();
      const qExplanation = card.querySelector(".q-explanation")?.value.trim() || "";
      const qid = card.dataset.qid;
      const selectedRadio = card.querySelector(`input[name="correct_opt_${qid}"]:checked`);
      const correctIndex = selectedRadio ? parseInt(selectedRadio.value) : 0;

      const options = [];
      for (let i = 0; i < 5; i++) {
        const optVal = card.querySelector(`.q-opt-${i}`).value.trim();
        if (optVal) {
          options.push({
            option_text: optVal,
            is_correct: i === correctIndex
          });
        }
      }

      if (qText && options.length > 0) {
        compiledQuestions.push({
          question_text: qText,
          points: 1,
          explanation: qExplanation,
          options: options
        });
      }
    });

    const isEdit = editingQuizId !== null;
    const url = isEdit ? `/api/quizzes/${editingQuizId}` : '/api/quizzes';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiRequest(url, {
      method: method,
      body: JSON.stringify({
        title: title,
        time_limit_minutes: timeLimit,
        questions: compiledQuestions
      })
    });

    if (res && res.ok) {
      alert(isEdit ? `Тест "${title}" успешно обновлен!` : `Тест "${title}" успешно сохранён!`);
      resetBuilderForm();
      loadQuizzes();
      switchTab(navQuizzes, secQuizzes);
    } else {
      alert("Ошибка при сохранении теста");
    }
  });
}

// ====================================================
// 4. БАЗА ЗНАНИЙ
// ====================================================

const kbForm = document.getElementById("add-kb-item-form");
const kbMaterialsList = document.getElementById("kb-materials-list");

async function loadKbMaterials(filterType = "all") {
  if (!kbMaterialsList) return;
  
  const res = await apiRequest('/api/kb');
  if (!res || !res.ok) return;

  kbMaterials = await res.json();
  kbMaterialsList.innerHTML = "";

  const filtered = filterType === "all"
    ? kbMaterials
    : kbMaterials.filter(item => item.material_type === filterType);

  if (filtered.length === 0) {
    kbMaterialsList.innerHTML = `<p style="color: #64748b; grid-column: 1/-1;">Материалы не найдены.</p>`;
    return;
  }

  filtered.forEach(item => {
    const card = document.createElement("div");
    card.classList.add("material-card");

    let icon = "📄";
    if (item.material_type === "video") icon = "🎥";
    if (item.material_type === "archive") icon = "📦";

    const actionButton = item.material_type === "video"
      ? `<a href="${item.file_path_or_url}" target="_blank" class="btn-download" style="background:#8b5cf6;">▶ Смотреть видео</a>`
      : `<a href="${item.file_path_or_url}" download class="btn-download">💾 Скачать файл</a>`;

    card.innerHTML = `
      <div>
        <div class="material-header">
          <div class="material-icon">${icon}</div>
          <div class="material-info">
            <h3>${item.title}</h3>
            <p>${item.description || 'Без описания'}</p>
          </div>
        </div>
      </div>
      <div class="material-meta">
        <span>Дата: ${new Date(item.created_at).toLocaleDateString("ru-RU")}</span>
        ${actionButton}
      </div>
    `;

    kbMaterialsList.appendChild(card);
  });
}

if (kbForm) {
  kbForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const title = document.getElementById("kb-title").value.trim();
    const type = document.getElementById("kb-type").value;
    const desc = document.getElementById("kb-desc").value.trim();
    const fileInput = document.getElementById("kb-file");
    const urlInput = document.getElementById("kb-url").value.trim();

    const formData = new FormData();
    formData.append("title", title);
    formData.append("material_type", type);
    formData.append("description", desc);
    formData.append("url", urlInput);

    if (fileInput && fileInput.files.length > 0) {
      formData.append("file", fileInput.files[0]);
    }

    const res = await apiRequest('/api/kb', {
      method: 'POST',
      body: formData
    });

    if (res && res.ok) {
      alert(`Материал "${title}" успешно выложен в базу знаний!`);
      kbForm.reset();
      loadKbMaterials("all");
    } else {
      alert("Ошибка при загрузке материала");
    }
  });
}

// ====================================================
// 5. ПЛЕЕР ПРОХОЖДЕНИЯ ТЕСТА (QUIZ RUNNER)
// ====================================================

let teacherTimerInterval = null;
let teacherTimeRemaining = 30 * 60;

async function startQuizRunner(quiz) {
  const titleEl = document.getElementById("runner-quiz-title");
  const container = document.getElementById("runner-questions-container");
  const submitBtn = document.getElementById("submit-quiz-btn");

  if (!container) return;

  if (teacherTimerInterval) clearInterval(teacherTimerInterval);

  titleEl.textContent = quiz.title;
  container.innerHTML = "<p>Загрузка вопросов...</p>";
  submitBtn.style.display = "inline-block";

  const res = await apiRequest(`/api/quizzes/${quiz.id}`);
  if (!res || !res.ok) {
    container.innerHTML = "<p style='color:red;'>Не удалось загрузить вопросы теста.</p>";
    return;
  }

  const fullQuiz = await res.json();
  let allQuestions = fullQuiz.questions || [];

  if (allQuestions.length === 0) {
    container.innerHTML = "<p>В этом тесте пока нет вопросов.</p>";
    submitBtn.style.display = "none";
    return;
  }

  const QUESTIONS_COUNT = Number(quiz.question_count || quiz.questions_count || 30);
  const QUIZ_DURATION_MINUTES = Number(quiz.time_limit_minutes || 30);
  teacherTimeRemaining = QUIZ_DURATION_MINUTES * 60;

  const questions = [...allQuestions]
    .sort(() => 0.5 - Math.random())
    .slice(0, QUESTIONS_COUNT);

  let timerEl = document.getElementById("teacher-quiz-timer");
  if (!timerEl) {
    timerEl = document.createElement("div");
    timerEl.id = "teacher-quiz-timer";
    timerEl.style.cssText = "font-weight: 600; color: #e11d48; margin-top: 6px; font-size: 0.95rem;";
    titleEl.parentNode.appendChild(timerEl);
  }
  timerEl.style.display = "block";

  function updateTeacherTimer() {
    const minutes = Math.floor(teacherTimeRemaining / 60);
    const seconds = teacherTimeRemaining % 60;
    timerEl.textContent = `Осталось времени: ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  updateTeacherTimer();
  teacherTimerInterval = setInterval(() => {
    teacherTimeRemaining--;
    updateTeacherTimer();

    if (teacherTimeRemaining <= 0) {
      clearInterval(teacherTimerInterval);
      alert("Время вышло! Тест будет автоматически отправлен.");
      submitBtn.click();
    }
  }, 1000);

  container.innerHTML = questions.map((q, idx) => `
    <div class="quiz-question-block" data-qid="${q.id}" style="margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0;">
      <h4 style="margin-bottom: 12px;">${idx + 1}. ${q.question_text || q.question}</h4>
      <div class="options-list" style="display: flex; flex-direction: column; gap: 8px;">
        ${(q.options || []).map((opt, oIdx) => `
          <label class="option-label" data-option-id="${opt.id || oIdx}" style="display: flex; gap: 10px; align-items: center; cursor: pointer; padding: 8px; border-radius: 4px; border: 1px solid #cbd5e1;">
            <input type="radio" name="question_${q.id}" value="${opt.id || oIdx}" data-correct="${opt.is_correct ? 1 : 0}">
            <span>${opt.option_text || opt.text}</span>
          </label>
        `).join('')}
      </div>
      <div class="question-feedback" style="display: none; margin-top: 10px; padding: 10px; background: #f8fafc; border-left: 4px solid #ef4444; border-radius: 4px; font-size: 0.95rem;"></div>
    </div>
  `).join('');

  submitBtn.onclick = async () => {
    if (teacherTimerInterval) clearInterval(teacherTimerInterval);
    timerEl.style.display = "none";

    let score = 0;

    questions.forEach(q => {
      const block = container.querySelector(`[data-qid="${q.id}"]`);
      if (!block) return;
      const selected = block.querySelector(`input[name="question_${q.id}"]:checked`);
      const feedbackEl = block.querySelector('.question-feedback');
      const labels = block.querySelectorAll('.option-label');

      let isCorrectQuestion = false;

      labels.forEach(label => {
        const input = label.querySelector('input');
        const isOptCorrect = input.dataset.correct === "1";

        if (isOptCorrect) {
          label.style.backgroundColor = "#dcfce7";
          label.style.borderColor = "#22c55e";
          label.style.fontWeight = "bold";
        }

        if (input.checked) {
          if (isOptCorrect) {
            isCorrectQuestion = true;
          } else {
            label.style.backgroundColor = "#fee2e2";
            label.style.borderColor = "#ef4444";
          }
        }
        
        input.disabled = true;
      });

      if (isCorrectQuestion) {
        score++;
        feedbackEl.style.display = "none";
      } else {
        const correctOpt = (q.options || []).find(o => o.is_correct);
        const correctText = correctOpt ? (correctOpt.option_text || correctOpt.text) : "Не указан";
        let explanationText = q.explanation ? `<br><strong>Объяснение:</strong> ${q.explanation}` : '';
        
        feedbackEl.innerHTML = `❌ <strong>Неверно.</strong> Правильный ответ: <em>${correctText}</em>${explanationText}`;
        feedbackEl.style.display = "block";
      }
    });

    const percentage = Math.round((score / questions.length) * 100);

    await apiRequest('/api/results', {
      method: 'POST',
      body: JSON.stringify({
        quiz_id: quiz.id,
        score: percentage,
        score_obtained: score,
        total_score: questions.length
      })
    });

    let detailedItemsHtml = "";
    questions.forEach((q) => {
      const block = container.querySelector(`[data-qid="${q.id}"]`);
      if (block) {
        detailedItemsHtml += block.outerHTML;
      }
    });

    container.innerHTML = `
      <div style="background: #ffffff; padding: 24px; border-radius: 12px; border: 1px solid #e2e8f0; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; background: #f8fafc; padding: 20px; border-radius: 8px; margin-bottom: 20px; border: 1px solid #e2e8f0;">
          <h3 style="font-size: 1.4rem; margin-bottom: 4px;">Результат: ${score} из ${questions.length}</h3>
          <p style="font-size: 1rem; color: #475569; font-weight: 600;">Успешность: ${percentage}%</p>
        </div>
        <div style="display: flex; flex-direction: column; gap: 12px;">
          ${detailedItemsHtml}
        </div>
        <button onclick="location.reload()" style="width: 100%; margin-top: 20px; padding: 12px; background: #2563eb; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">Пройти заново</button>
      </div>
    `;

    submitBtn.style.display = "none";
  };
}

// ====================================================
// 6. ИНИЦИАЛИЗАЦИЯ
// ====================================================

document.addEventListener("DOMContentLoaded", () => {
  loadStudentsResults();
  loadQuizzes();
  if (questionsContainer && questionsContainer.children.length === 0) {
    addQuestionBlock();
  }
});
