document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.querySelector(".sidebar");
  const sidebarToggle = document.getElementById("sidebar-toggle");
  const sidebarOverlay = document.getElementById("sidebar-overlay");

  function toggleSidebar(e) {
    if (e) e.stopPropagation();
    sidebar?.classList.toggle("active");
    sidebarOverlay?.classList.toggle("active");
  }

  function closeSidebar() {
    sidebar?.classList.remove("active");
    sidebarOverlay?.classList.remove("active");
  }

  sidebarToggle?.addEventListener("click", toggleSidebar);
  sidebarOverlay?.addEventListener("click", closeSidebar);

  // Закрытие при клике по ссылкам или кнопкам навигации
  document.querySelectorAll(".nav-btn, .sidebar-quiz-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.innerWidth <= 768) {
        closeSidebar();
      }
    });
  });
});
