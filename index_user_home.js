(function() {
  // ====================================================
  // ИЗОЛИРОВАННОЕ СОСТОЯНИЕ УЧЕНИКА
  // ====================================================

  let availableQuizzes = [];
  let currentQuiz = null;
  let currentQuestionIndex = 0;
  let userAnswers = {};
  let quizTimer = null;
  let timeRemaining = 0;

  function switchTab(activeBtn, activeSection) {
    if (quizTimer) clearInterval(quizTimer);

    const navAvailable = document.getElementById("nav-available-quizzes");
    const navResults = document.getElementById("nav-my-results");
    const navKb = document.getElementById("nav-kb");

    const secAvailable = document.getElementById("section-available-quizzes");
    const secResults = document.getElementById("section-my-results");
    const secKb = document.getElementById("section-kb");
    const secQuizRunner = document.getElementById("section-quiz-runner");

    [navAvailable, navResults, navKb].forEach(btn => btn?.classList.remove("active"));
    document.querySelectorAll(".sidebar-quiz-btn").forEach(btn => btn.classList.remove("active"));
    
    [secAvailable, secResults, secKb, secQuizRunner].forEach(sec => sec?.classList.add("hidden"));

    if (activeBtn) activeBtn.classList.add("active");
    if (activeSection) activeSection.classList.remove("hidden");
  }

  function getGlobalQuestions() {
    if (typeof window !== "undefined") {
      if (Array.isArray(window.questions) && window.questions.length > 0) return window.questions;
      if (Array.isArray(window.question) && window.question.length > 0) return window.question;
    }
    return [];
  }

  function getFallbackQuizzes() {
    const q = getGlobalQuestions();
    if (q.length === 0) return [];
    return [{ id: 1, title: "Пробный тест", time_limit_minutes: 30, questions: q }];
  }

  async function loadStudentQuizzes() {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/quizzes', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (res.ok) {
        const data = await res.json();
        availableQuizzes = (Array.isArray(data) && data.length > 0) ? data : getFallbackQuizzes();
      } else {
        availableQuizzes = getFallbackQuizzes();
      }
    } catch (e) {
      console.warn("Ошибка при получении тестов, используем локальные резервные данные:", e);
      availableQuizzes = getFallbackQuizzes();
    }

    renderStudentQuizzesGrid();
    renderSidebarQuizzes();
  }

  function renderStudentQuizzesGrid() {
    const grid = document.getElementById("student-quizzes-grid");
    if (!grid) return;
    grid.innerHTML = "";

    if (!availableQuizzes || availableQuizzes.length === 0) {
      grid.innerHTML = `<p style="color: #64748b; grid-column: 1/-1;">На данный момент нет доступных тестов.</p>`;
      return;
    }

    availableQuizzes.forEach(quiz => {
      const card = document.createElement("div");
      card.classList.add("quiz-card");
      card.style.cssText = "background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px; color: #0f172a; margin-bottom: 15px;";
      
      const title = document.createElement("h3");
      title.style.cssText = "font-size: 1.1rem; margin-bottom: 8px;";
      title.textContent = quiz.title;
      
      const timeInfo = document.createElement("p");
      timeInfo.style.cssText = "color: #64748b; font-size: 0.9rem;";
      timeInfo.innerHTML = `Время на выполнение: <strong>${quiz.time_limit_minutes || 30} мин</strong>`;
      
      const startBtn = document.createElement("button");
      startBtn.className = "btn primary";
      startBtn.style.cssText = "width: 100%; margin-top: 15px; padding: 10px; background: #0284c7; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;";
      startBtn.textContent = "Начать тестирование";
      startBtn.addEventListener("click", () => startQuizRunnerById(quiz.id));

      card.appendChild(title);
      card.appendChild(timeInfo);
      card.appendChild(startBtn);
      grid.appendChild(card);
    });
  }

  function renderSidebarQuizzes() {
    const sidebarQuizListEl = document.getElementById("sidebar-quizzes-list");
    if (!sidebarQuizListEl) return;
    sidebarQuizListEl.innerHTML = "";

    availableQuizzes.forEach(quiz => {
      const btn = document.createElement("button");
      btn.classList.add("sidebar-quiz-btn");
      btn.style.cssText = "display: block; width: 100%; text-align: left; padding: 8px; background: transparent; border: none; color: #94a3b8; cursor: pointer; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;";
      btn.title = quiz.title;
      btn.innerHTML = `📝 ${quiz.title}`;
      btn.addEventListener("click", () => startQuizRunnerById(quiz.id));
      sidebarQuizListEl.appendChild(btn);
    });
  }

  async function startQuizRunnerById(quizId) {
    let quiz = availableQuizzes.find(q => String(q.id) === String(quizId));

    if (!quiz || !quiz.questions || quiz.questions.length === 0) {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`/api/quizzes/${quizId}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) quiz = await res.json();
      } catch (e) {
        console.error(e);
      }
    }

    if (!quiz) quiz = getFallbackQuizzes()[0];

    let rawQuestions = (Array.isArray(quiz.questions) && quiz.questions.length > 0) 
      ? quiz.questions 
      : getGlobalQuestions();

    let formattedAllQuestions = rawQuestions.map((q, idx) => {
      const qText = q.question_text || q.question || q.title || q.text || `Вопрос №${idx + 1}`;
      let rawOpts = q.options || q.answers || q.choices || q.variants || [];
      
      if (typeof rawOpts === 'string') {
        try { rawOpts = JSON.parse(rawOpts); } catch(e) { rawOpts = []; }
      }

      let formattedOptions = rawOpts.map((opt, oIdx) => {
        if (typeof opt === 'string') {
          return {
            id: oIdx,
            option_text: opt,
            is_correct: q.correctIndex !== undefined ? q.correctIndex === oIdx : (q.correct === oIdx || false)
          };
        }
        return {
          id: opt.id !== undefined ? opt.id : oIdx,
          option_text: opt.option_text || opt.text || opt.answer || opt.title || String(opt),
          is_correct: opt.is_correct || opt.correct || false
        };
      });

      return {
        id: q.id || (idx + 1),
        question_text: qText,
        options: formattedOptions,
        points: q.points || 1,
        explanation: q.explanation || ""
      };
    });

    const QUESTIONS_LIMIT = 30;
    quiz.questions = [...formattedAllQuestions]
      .sort(() => 0.5 - Math.random())
      .slice(0, QUESTIONS_LIMIT);

    currentQuiz = quiz;
    currentQuestionIndex = 0;
    userAnswers = {};
    timeRemaining = (currentQuiz.time_limit_minutes || 30) * 60;

    const secQuizRunner = document.getElementById("section-quiz-runner");
    switchTab(null, secQuizRunner);
    startTimer();
    renderQuizQuestion();
  }

  function startTimer() {
    if (quizTimer) clearInterval(quizTimer);
    
    quizTimer = setInterval(() => {
      timeRemaining--;
      const timerElem = document.getElementById("quiz-timer-display");
      if (timerElem) {
        const minutes = Math.floor(timeRemaining / 60);
        const seconds = timeRemaining % 60;
        timerElem.textContent = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
      }

      if (timeRemaining <= 0) {
        clearInterval(quizTimer);
        alert("Время отведенное на тест истекло!");
        submitQuizResults();
      }
    }, 1000);
  }

  function renderQuizQuestion() {
    const container = document.getElementById("quiz-runner-container");
    if (!container) return;

    const secAvailable = document.getElementById("section-available-quizzes");
    const navAvailable = document.getElementById("nav-available-quizzes");

    if (!currentQuiz || !currentQuiz.questions || currentQuiz.questions.length === 0) {
      container.innerHTML = `
        <div style="padding: 30px; text-align: center; background: #1e293b; border-radius: 12px; border: 1px solid #ef4444; color: #f8fafc; max-width: 600px; margin: 40px auto;">
          <h3 style="color: #f87171; margin-bottom: 10px;">Ошибка загрузки вопросов</h3>
          <button id="btn-return-quizzes" class="btn secondary" style="margin-top:20px; padding: 8px 16px; cursor:pointer;">Вернуться к тестам</button>
        </div>
      `;
      document.getElementById("btn-return-quizzes")?.addEventListener("click", () => {
        switchTab(navAvailable, secAvailable);
      });
      return;
    }

    const q = currentQuiz.questions[currentQuestionIndex];
    const totalQuestions = currentQuiz.questions.length;
    const optionsList = q.options || [];

    container.innerHTML = `
      <div style="background: #1e293b; padding: 24px; border-radius: 12px; border: 1px solid #334155; max-width: 800px; margin: 0 auto; color: #f8fafc;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; padding-bottom: 16px; margin-bottom: 20px;">
          <h2 style="font-size: 1.1rem; color: #38bdf8; margin: 0;">${currentQuiz.title}</h2>
          <div style="font-weight: bold; background: #0f172a; padding: 6px 12px; border-radius: 6px; border: 1px solid #334155;">
            ⏱ Осталось: <span id="quiz-timer-display" style="color: #f59e0b;">--:--</span>
          </div>
        </div>
        <div style="margin-bottom: 16px; font-size: 0.9rem; color: #94a3b8;">
          Вопрос <strong>${currentQuestionIndex + 1}</strong> из <strong>${totalQuestions}</strong>
        </div>
        <h3 style="font-size: 1.1rem; margin-bottom: 20px; line-height: 1.5; color: #ffffff;">${q.question_text}</h3>
        <div id="options-container" style="display: flex; flex-direction: column; gap: 12px; margin-bottom: 28px;"></div>
        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #334155; padding-top: 16px;">
          <button id="btn-prev-question" class="btn secondary" ${currentQuestionIndex === 0 ? 'disabled style="opacity: 0.5;"' : ''}>← Назад</button>
          ${currentQuestionIndex < totalQuestions - 1 
            ? `<button id="btn-next-question" class="btn primary" style="background:#0284c7; color:white; border:none; padding:8px 16px; border-radius:6px; cursor:pointer;">Далее →</button>`
            : `<button id="btn-submit-quiz" class="btn success" style="background: #10b981; border: none; color: white; padding:8px 16px; border-radius:6px; cursor:pointer;">Завершить тест</button>`
          }
        </div>
      </div>
    `;

    const optsContainer = document.getElementById("options-container");
    optionsList.forEach((opt, idx) => {
      const optId = opt.id !== undefined ? opt.id : idx;
      const optText = opt.option_text || opt;
      
      const label = document.createElement("label");
      label.style.cssText = "display: flex; align-items: center; gap: 12px; background: #0f172a; padding: 12px 16px; border-radius: 8px; border: 1px solid #334155; cursor: pointer;";
      
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "quiz_option";
      radio.value = optId;
      radio.style.accentColor = "#0284c7";
      if (String(userAnswers[currentQuestionIndex]) === String(optId)) {
        radio.checked = true;
      }
      radio.addEventListener("change", () => {
        userAnswers[currentQuestionIndex] = optId;
      });

      const span = document.createElement("span");
      span.textContent = optText;

      label.appendChild(radio);
      label.appendChild(span);
      optsContainer.appendChild(label);
    });

    document.getElementById("btn-prev-question")?.addEventListener("click", () => {
      if (currentQuestionIndex > 0) {
        currentQuestionIndex--;
        renderQuizQuestion();
      }
    });

    document.getElementById("btn-next-question")?.addEventListener("click", () => {
      if (currentQuestionIndex < currentQuiz.questions.length - 1) {
        currentQuestionIndex++;
        renderQuizQuestion();
      }
    });

    document.getElementById("btn-submit-quiz")?.addEventListener("click", submitQuizResults);
  }

  async function submitQuizResults() {
    if (quizTimer) clearInterval(quizTimer);

    const container = document.getElementById("quiz-runner-container");
    if (!container) return;

    let scoreObtained = 0;
    let totalScore = currentQuiz.questions.length;
    let resultsHtml = "";

    currentQuiz.questions.forEach((q, index) => {
      const userSelected = userAnswers[index];
      const isAnswered = userSelected !== undefined;
      
      // Поиск объекта правильного ответа
      const correctOptObj = q.options.find(o => o.is_correct === true || o.is_correct === 1 || o.is_correct === "1");
      
      // Сравниваем ID выбранного ответа с ID правильного ответа
      const isCorrect = isAnswered && correctOptObj && (String(userSelected) === String(correctOptObj.id));
      if (isCorrect) scoreObtained++;

      const selectedOptObj = q.options.find(o => String(o.id) === String(userSelected));
      const userOptText = isAnswered 
        ? (selectedOptObj?.option_text || selectedOptObj?.text || "Выбранный вариант") 
        : "Время истекло (нет ответа)";
      
      const correctOptText = correctOptObj 
        ? (correctOptObj.option_text || correctOptObj.text || "Не указан") 
        : "Не указан";

      resultsHtml += `
        <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 16px; margin-bottom: 12px; color: #f8fafc;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <span style="font-weight: 600;">${index + 1}. ${q.question_text}</span>
            <span style="padding: 2px 8px; border-radius: 4px; font-size: 0.85rem; background: ${isCorrect ? '#064e3b; color: #34d399;' : '#7f1d1d; color: #f87171;'}">
              ${isCorrect ? 'Верно' : 'Ошибка'}
            </span>
          </div>
          <div style="font-size: 0.9rem; color: #94a3b8;">
            <div>Ваш ответ: <span style="color: ${isCorrect ? '#34d399' : '#f87171'};">${userOptText}</span></div>
            ${!isCorrect ? `<div>Правильный ответ: <span style="color: #34d399; font-weight: 500;">${correctOptText}</span></div>` : ''}
            ${q.explanation ? `<div style="margin-top: 6px; padding: 8px; background: #1e293b; border-left: 3px solid #0284c7; font-size: 0.85rem; color: #e2e8f0;"><strong>Пояснение:</strong> ${q.explanation}</div>` : ''}
          </div>
        </div>
      `;
    });

    const percentage = Math.round((scoreObtained / (totalScore || 1)) * 100);

    try {
      const token = localStorage.getItem('token');

      // ИСПРАВЛЕНО: user_id убран из тела запроса, бэкенд сам берет user_id из Authorization токена
      await fetch('/api/results', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          quiz_id: currentQuiz.id,
          score: percentage,
          score_obtained: scoreObtained,
          total_score: totalScore
        })
      });
    } catch (e) {
      console.warn("Не удалось отправить результат на сервер", e);
    }

    container.innerHTML = `
      <div style="background: #1e293b; padding: 24px; border-radius: 12px; border: 1px solid #334155; max-width: 800px; margin: 0 auto; color: #f8fafc;">
        <div style="text-align: center; background: #0f172a; padding: 20px; border-radius: 8px; margin-bottom: 20px; border: 1px solid #334155;">
          <h3 style="font-size: 1.4rem; margin-bottom: 4px; color: #ffffff;">Результат: ${scoreObtained} из ${totalScore}</h3>
          <p style="font-size: 1rem; color: #38bdf8; font-weight: 600;">Успешность: ${percentage}%</p>
        </div>
        <div style="display: flex; flex-direction: column; gap: 12px;">
          ${resultsHtml}
        </div>
        <button id="btn-back-to-available" class="btn primary" style="width: 100%; margin-top: 20px; padding: 12px; background: #0284c7; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;">К списку тестов</button>
      </div>
    `;

    document.getElementById("btn-back-to-available")?.addEventListener("click", () => {
      const navAvailable = document.getElementById("nav-available-quizzes");
      const secAvailable = document.getElementById("section-available-quizzes");
      loadStudentQuizzes();
      switchTab(navAvailable, secAvailable);
    });
  }

  async function loadMyResults() {
    const tbody = document.getElementById("my-results-table-body");
    if (!tbody) return;

    let results = [];
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/results', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) results = await res.json();
    } catch (e) {
      console.warn("Ошибка загрузки результатов", e);
    }

    tbody.innerHTML = "";

    if (!results || results.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b; padding:20px;">Вы еще не проходили ни одного теста.</td></tr>`;
      return;
    }

    results.forEach(res => {
      const scoreVal = res.percentage || res.score || 0;
      const isPassed = scoreVal >= 60;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${res.quiz_title || 'Тест'}</strong></td>
        <td>${res.passed_at ? new Date(res.passed_at).toLocaleString('ru-RU') : '---'}</td>
        <td>${res.score_obtained || scoreVal} / ${res.total_score || 100}</td>
        <td>${scoreVal}%</td>
        <td><span class="badge-status ${isPassed ? 'passed' : 'failed'}">${isPassed ? 'Сдал' : 'Не сдал'}</span></td>
      `;
      tbody.appendChild(tr);
    });
  }

  async function loadStudentKbMaterials(filterType = "all") {
    const grid = document.getElementById("kb-materials-list");
    if (!grid) return;

    let materials = [];
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/kb', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) materials = await res.json();
    } catch (e) {
      console.warn("Ошибка базы знаний", e);
    }

    grid.innerHTML = "";

    const filtered = filterType === "all"
      ? materials
      : materials.filter(item => item.material_type === filterType);

    if (!filtered || filtered.length === 0) {
      grid.innerHTML = `<p style="color: #64748b; grid-column: 1/-1;">Материалы не найдены.</p>`;
      return;
    }

    filtered.forEach(item => {
      const card = document.createElement("div");
      card.classList.add("material-card");

      let icon = item.material_type === "video" ? "🎥" : "📄";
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

      grid.appendChild(card);
    });
  }

  // ====================================================
  // ИНИЦИАЛИЗАЦИЯ И ЛОГИКА ВЫХОДА
  // ====================================================

  document.addEventListener("DOMContentLoaded", () => {
    const navAvailable = document.getElementById("nav-available-quizzes");
    const navResults = document.getElementById("nav-my-results");
    const navKb = document.getElementById("nav-kb");

    const secAvailable = document.getElementById("section-available-quizzes");
    const secResults = document.getElementById("section-my-results");
    const secKb = document.getElementById("section-kb");

    navAvailable?.addEventListener("click", () => {
      loadStudentQuizzes();
      switchTab(navAvailable, secAvailable);
    });

    navResults?.addEventListener("click", () => {
      loadMyResults();
      switchTab(navResults, secResults);
    });

    navKb?.addEventListener("click", () => {
      loadStudentKbMaterials("all");
      switchTab(navKb, secKb);
    });

    document.querySelectorAll(".filter-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
        e.target.classList.add("active");
        loadStudentKbMaterials(e.target.dataset.filter);
      });
    });

    loadStudentQuizzes();

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        localStorage.clear();
        
        const basePath = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
        window.location.href = window.location.origin + basePath + 'auth.html';
      });
    }
  });

})();
