(function () {
  // Предотвращение редиректа на самой странице авторизации
  const path = window.location.pathname;
  if (path.endsWith('/auth.html') || path.endsWith('auth.html')) {
    return;
  }

  const token = localStorage.getItem('token');
  const userJson = localStorage.getItem('user');

  if (!token || !userJson) {
    window.location.href = 'auth.html'; // Удалили слеш в начале
    return;
  }

  try {
    const user = JSON.parse(userJson);

    document.addEventListener('DOMContentLoaded', () => {
      const userNameElem = document.getElementById('user-fullname') || document.querySelector('.user-name');
      const userGroupElem = document.getElementById('user-group') || document.querySelector('.user-group');

      if (userNameElem) userNameElem.textContent = user.full_name || user.username || 'Пользователь';
      if (userGroupElem && user.group_name) userGroupElem.textContent = user.group_name;

      const logoutBtn = document.getElementById('logout-btn');
      if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
          e.preventDefault();
          localStorage.clear();
          window.location.href = 'auth.html'; // Удалили слеш в начале и добавили относительный путь
        });
      }
    });
  } catch (e) {
    console.error('Ошибка чтения токена из localStorage:', e);
    localStorage.clear();
    window.location.href = 'auth.html'; // Удалили слеш в начале
  }
})();
