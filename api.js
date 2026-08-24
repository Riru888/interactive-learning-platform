// api.js
async function apiRequest(url, options = {}) {
  const token = localStorage.getItem('token');

  const headers = {
    ...options.headers,
    'Authorization': token ? `Bearer ${token}` : ''
  };

  // Если отправляем JSON, проставляем Content-Type (для FormData/файлов не нужно)
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401 || response.status === 403) {
    // Токен истек или недействителен — сбрасываем старую сессию
    localStorage.clear();
    window.location.href = 'auth.html';
    return null;
  }

  return response;
}
