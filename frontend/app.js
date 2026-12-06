// Состояние приложения
let state = {
  currentDate: getTodayDateString(),
  analyzedMeal: null,
  selectedMealType: "lunch",
  manualSelectedMealType: "lunch",
  manual100g: null,
  recipes: [],
  editingRecipeItems: [],
  logRecipeSelectedMealType: "lunch",
  selectedRecipeForLog: null,
  selectedWorkoutType: "run",
  editingWorkoutId: null,
  currentWorkouts: [],
  deferredPrompt: null,
};

// Утилита получения даты YYYY-MM-DD в локальном часовом поясе
function formatLocalDateString(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayDateString() {
  return formatLocalDateString(new Date());
}

// Форматирование даты для заголовка на русском
function formatDateTitle(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();

  if (dateStr === getTodayDateString()) {
    return "Сегодня, " + target.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  }

  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dateStr === formatLocalDateString(yesterday)) {
    return "Вчера, " + target.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  }

  return target.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

function formatProductFullName(name, brand) {
  const cleanName = (name || "").trim();
  const cleanBrand = (brand || "").trim();
  if (!cleanBrand) return cleanName;
  const lowerName = cleanName.toLowerCase();
  const lowerBrand = cleanBrand.toLowerCase();
  if (lowerName === lowerBrand || lowerName.includes(`(${lowerBrand})`)) {
    return cleanName;
  }
  return `${cleanName} (${cleanBrand})`;
}

// Toast уведомления
function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3000);
}

// ----------------- PWA Регистрация -----------------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then(
      (reg) => console.log("SW зарегистрирован:", reg.scope),
      (err) => console.log("Ошибка регистрации SW:", err)
    );
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredPrompt = e;
  const pwaBtn = document.getElementById("pwaInstallBtn");
  if (pwaBtn) pwaBtn.style.display = "block";
});

document.getElementById("pwaInstallBtn")?.addEventListener("click", async () => {
  if (state.deferredPrompt) {
    state.deferredPrompt.prompt();
    const { outcome } = await state.deferredPrompt.userChoice;
    if (outcome === "accepted") {
      document.getElementById("pwaInstallBtn").style.display = "none";
    }
    state.deferredPrompt = null;
  }
});

// ----------------- Инициализация и события -----------------
document.addEventListener("DOMContentLoaded", () => {
  updateDateDisplay();
  loadDiaryData();

  // Навигация по датам
  document.getElementById("prevDayBtn").addEventListener("click", () => changeDate(-1));
  document.getElementById("nextDayBtn").addEventListener("click", () => changeDate(1));
  
  const dateDisplay = document.getElementById("dateDisplay");
  const hiddenDateInput = document.getElementById("hiddenDateInput");
  
  dateDisplay.addEventListener("click", () => {
    hiddenDateInput.showPicker ? hiddenDateInput.showPicker() : hiddenDateInput.focus();
  });
  
  hiddenDateInput.addEventListener("change", (e) => {
    if (e.target.value) {
      state.currentDate = e.target.value;
      updateDateDisplay();
      loadDiaryData();
    }
  });

  // Свайпы влево / вправо для навигации по дням (мобильный веб / PWA)
  let touchStartX = 0;
  let touchStartY = 0;

  document.addEventListener("touchstart", (e) => {
    // Не перехватывать свайпы внутри открытых модальных окон
    const activeModal = document.querySelector(".modal:not([style*='display: none'])");
    if (activeModal && activeModal.contains(e.target)) return;
    
    if (e.changedTouches && e.changedTouches.length > 0) {
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
    }
  }, { passive: true });

  document.addEventListener("touchend", (e) => {
    const activeModal = document.querySelector(".modal:not([style*='display: none'])");
    if (activeModal && activeModal.contains(e.target)) return;

    if (e.changedTouches && e.changedTouches.length > 0) {
      const touchEndX = e.changedTouches[0].screenX;
      const touchEndY = e.changedTouches[0].screenY;
      const diffX = touchEndX - touchStartX;
      const diffY = touchEndY - touchStartY;

      // Горизонтальный свайп: минимальная дистанция 60px и горизонтальное смещение в 1.5 раза больше вертикального
      if (Math.abs(diffX) > 60 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
        if (diffX < 0) {
          // Свайп влево -> следующий день
          changeDate(1);
        } else {
          // Свайп вправо -> предыдущий день
          changeDate(-1);
        }
      }
    }
  }, { passive: true });

  // Загрузка фото
  const fileInput = document.getElementById("fileInput");
  const cameraInput = document.getElementById("cameraInput");

  fileInput.addEventListener("change", (e) => handleFileSelect(e.target.files[0]));
  cameraInput.addEventListener("change", (e) => handleFileSelect(e.target.files[0]));

  // Перетаскивание файлов (Drag & Drop)
  const dropZone = document.getElementById("dropZone");
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files.length) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  });

  // Кнопки категорий блюда в карточке анализа фото
  document.querySelectorAll("#resultCard .type-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#resultCard .type-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.selectedMealType = tab.dataset.type;
    });
  });

  // Кнопки категорий в модальном окне ручного ввода
  document.querySelectorAll("#manualMealTypeTabs .type-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#manualMealTypeTabs .type-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.manualSelectedMealType = tab.dataset.type;
    });
  });

  // Открытие и закрытие модального окна ручного ввода
  document.getElementById("openManualMealBtn")?.addEventListener("click", openManualMealModal);
  document.getElementById("closeManualModalBtn")?.addEventListener("click", closeManualMealModal);
  document.getElementById("cancelManualBtn")?.addEventListener("click", closeManualMealModal);
  document.getElementById("manualMealModal")?.addEventListener("click", (e) => {
    if (e.target.id === "manualMealModal") closeManualMealModal();
  });

  // Обработка отправки формы ручного ввода
  document.getElementById("manualMealForm")?.addEventListener("submit", handleManualMealSubmit);

  // Кнопка ИИ-расчета КБЖУ в модальном окне ручного ввода
  document.getElementById("manualAiEstimateBtn")?.addEventListener("click", handleAiEstimateClick);

  // Кнопка поиска по штрихкоду
  document.getElementById("manualBarcodeBtn")?.addEventListener("click", openBarcodeModal);
  // Кнопка перехода к рецептам из ручного ввода
  document.getElementById("manualRecipesShortcutBtn")?.addEventListener("click", () => {
    closeManualMealModal();
    openRecipesListModal();
  });
  document.getElementById("closeBarcodeModalBtn")?.addEventListener("click", closeBarcodeModal);
  document.getElementById("barcodeModal")?.addEventListener("click", (e) => {
    if (e.target.id === "barcodeModal") closeBarcodeModal();
  });
  document.getElementById("barcodeLookupSubmitBtn")?.addEventListener("click", handleBarcodeLookup);
  document.getElementById("barcodeInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleBarcodeLookup();
    }
  });

  // Автоматический пересчет КБЖУ при изменении веса порции или ручном вводе макросов
  document.getElementById("manualDishWeight")?.addEventListener("input", onManualWeightChange);
  document.getElementById("manualCalories")?.addEventListener("input", onManualMacroChange);
  document.getElementById("manualProtein")?.addEventListener("input", onManualMacroChange);
  document.getElementById("manualFat")?.addEventListener("input", onManualMacroChange);
  document.getElementById("manualCarbs")?.addEventListener("input", onManualMacroChange);
  document.getElementById("manualDishName")?.addEventListener("input", onManualDishNameInput);
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#manualDishName") && !e.target.closest("#manualDishSuggestions")) {
      hideDishSuggestions();
    }
  });

  // ----------------- Слушатели событий модуля Рецептов -----------------
  document.getElementById("openRecipesBtn")?.addEventListener("click", openRecipesListModal);
  document.getElementById("closeRecipesListModalBtn")?.addEventListener("click", closeRecipesListModal);
  document.getElementById("recipesListModal")?.addEventListener("click", (e) => {
    if (e.target.id === "recipesListModal") closeRecipesListModal();
  });

  document.getElementById("openNewRecipeEditorBtn")?.addEventListener("click", () => openRecipeEditorModal());
  document.getElementById("closeRecipeEditorBtn")?.addEventListener("click", closeRecipeEditorModal);
  document.getElementById("cancelRecipeEditorBtn")?.addEventListener("click", closeRecipeEditorModal);
  document.getElementById("recipeEditorModal")?.addEventListener("click", (e) => {
    if (e.target.id === "recipeEditorModal") closeRecipeEditorModal();
  });

  document.getElementById("openRecipeAddOptionsBtn")?.addEventListener("click", () => {
    const panel = document.getElementById("recipeAddOptionsPanel");
    if (!panel) return;
    panel.style.display = panel.style.display === "block" ? "none" : "block";
  });
  document.getElementById("recipeAddAiBtn")?.addEventListener("click", () => {
    const panel = document.getElementById("recipeAddOptionsPanel");
    if (panel) panel.style.display = "none";
    handleRecipeAddAi();
  });
  document.getElementById("recipeAddBarcodeBtn")?.addEventListener("click", () => {
    const panel = document.getElementById("recipeAddOptionsPanel");
    if (panel) panel.style.display = "none";
    handleRecipeAddBarcode();
  });
  document.getElementById("recipeAddManualBtn")?.addEventListener("click", () => {
    const panel = document.getElementById("recipeAddOptionsPanel");
    if (panel) panel.style.display = "none";
    handleRecipeAddManual();
  });
  document.getElementById("recipeAddFromRecipeBtn")?.addEventListener("click", () => {
    const panel = document.getElementById("recipeAddOptionsPanel");
    if (panel) panel.style.display = "none";
    openRecipeIngPickerModal();
  });
  document.getElementById("closeRecipeIngPickerBtn")?.addEventListener("click", closeRecipeIngPickerModal);
  document.getElementById("recipePickerForIngredientModal")?.addEventListener("click", (e) => {
    if (e.target.id === "recipePickerForIngredientModal") closeRecipeIngPickerModal();
  });
  document.getElementById("recipeIngPickerSearch")?.addEventListener("input", renderRecipeIngPickerList);
  document.getElementById("recipeEditorCookedWeight")?.addEventListener("input", renderRecipeEditorItems);
  document.getElementById("recipeEditorForm")?.addEventListener("submit", handleSaveRecipeSubmit);

  // Окно редактирования ингредиента рецепта
  document.getElementById("closeRecipeIngModalBtn")?.addEventListener("click", closeRecipeIngredientModal);
  document.getElementById("cancelRecipeIngBtn")?.addEventListener("click", closeRecipeIngredientModal);
  document.getElementById("recipeIngredientModal")?.addEventListener("click", (e) => {
    if (e.target.id === "recipeIngredientModal") closeRecipeIngredientModal();
  });
  document.getElementById("recipeIngModeGramsBtn")?.addEventListener("click", () => setRecipeIngMode("grams"));
  document.getElementById("recipeIngModePiecesBtn")?.addEventListener("click", () => setRecipeIngMode("pieces"));
  document.getElementById("recipeIngWeight")?.addEventListener("input", (e) => recalcRecipeIngMacros(parseFloat(e.target.value) || 0));
  document.getElementById("recipeIngPieces")?.addEventListener("input", updateRecipeIngFromPieces);
  document.getElementById("recipeIngUnitWeight")?.addEventListener("input", updateRecipeIngFromPieces);
  document.getElementById("recipeIngForm")?.addEventListener("submit", handleSaveRecipeIngSubmit);
  document.getElementById("deleteRecipeIngBtn")?.addEventListener("click", handleDeleteRecipeIngSubmit);
  document.getElementById("toggleRecipeIngManualMacrosBtn")?.addEventListener("click", toggleRecipeIngManualMacros);
  ["recipeIngManualCal", "recipeIngManualPro", "recipeIngManualFat", "recipeIngManualCarb"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", onRecipeIngManualMacroInput);
  });

  // Окно логирования порции рецепта
  document.getElementById("closeLogRecipeModalBtn")?.addEventListener("click", closeLogRecipeModal);
  document.getElementById("cancelLogRecipeBtn")?.addEventListener("click", closeLogRecipeModal);
  document.getElementById("logRecipeWeightInput")?.addEventListener("input", updateLogPortionMacros);
  document.getElementById("logRecipeForm")?.addEventListener("submit", handleConfirmLogRecipe);

  document.querySelectorAll("#logRecipeMealTypeTabs .type-tab").forEach((tab) => {
    tab.addEventListener("click", (e) => {
      document.querySelectorAll("#logRecipeMealTypeTabs .type-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.logRecipeSelectedMealType = tab.dataset.type;
    });
  });

  // Модальное окно тренировки
  document.getElementById("openAddWorkoutBtn")?.addEventListener("click", openWorkoutModal);
  document.getElementById("closeWorkoutModalBtn")?.addEventListener("click", closeWorkoutModal);
  document.getElementById("cancelWorkoutBtn")?.addEventListener("click", closeWorkoutModal);
  document.getElementById("workoutModal")?.addEventListener("click", (e) => {
    if (e.target.id === "workoutModal") closeWorkoutModal();
  });
  document.getElementById("workoutForm")?.addEventListener("submit", handleSaveWorkoutSubmit);

  document.querySelectorAll("#workoutTypeTabs .workout-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#workoutTypeTabs .workout-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.selectedWorkoutType = tab.dataset.type;
    });
  });

  // Сохранение и отмена
  document.getElementById("saveMealBtn").addEventListener("click", saveMeal);
  document.getElementById("cancelMealBtn").addEventListener("click", cancelAnalyzedMeal);
});

function changeDate(deltaDays) {
  const [y, m, d] = state.currentDate.split("-").map(Number);
  const current = new Date(y, m - 1, d);
  current.setDate(current.getDate() + deltaDays);
  
  const nextYear = current.getFullYear();
  const nextMonth = String(current.getMonth() + 1).padStart(2, "0");
  const nextDay = String(current.getDate()).padStart(2, "0");
  
  state.currentDate = `${nextYear}-${nextMonth}-${nextDay}`;
  updateDateDisplay();
  loadDiaryData();
}

function updateDateDisplay() {
  document.getElementById("dateLabel").textContent = formatDateTitle(state.currentDate);
  document.getElementById("hiddenDateInput").value = state.currentDate;
}

// ----------------- Загрузка дневника (API) -----------------
async function loadDiaryData() {
  try {
    const res = await fetch(`/api/diary?date=${state.currentDate}`);
    if (!res.ok) throw new Error("Не удалось загрузить дневник");
    const data = await res.json();
    renderDailySummary(data);
    renderMealsHistory(data.meals);
    renderWorkouts(data.workouts);
  } catch (err) {
    console.error("Ошибка загрузки дневника:", err);
    showToast("⚠️ Ошибка загрузки дневника");
  }
}

function renderDailySummary(summary) {
  document.getElementById("sumCalories").textContent = Math.round(summary.total_calories);
  document.getElementById("sumProtein").textContent = summary.total_protein.toFixed(1);
  document.getElementById("sumFat").textContent = summary.total_fat.toFixed(1);
  document.getElementById("sumCarbs").textContent = summary.total_carbs.toFixed(1);
}

function renderMealsHistory(meals) {
  const container = document.getElementById("mealsHistoryList");
  container.innerHTML = "";

  if (!meals || meals.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        🍽️ В этот день еще нет записей.<br>Сфотографируйте еду выше, чтобы сохранить прием пищи!
      </div>
    `;
    return;
  }

  const mealTypeLabels = {
    breakfast: "Завтрак 🍳",
    lunch: "Обед 🍲",
    dinner: "Ужин 🥗",
    snack: "Перекус 🍎",
  };

  meals.forEach((meal) => {
    const timeStr = meal.created_at.includes(" ") ? meal.created_at.split(" ")[1].slice(0, 5) : "";
    const card = document.createElement("div");
    card.className = "history-item";
    card.innerHTML = `
      <div class="hist-top">
        <div>
          <span class="hist-type-badge">${mealTypeLabels[meal.meal_type] || meal.meal_type} ${timeStr ? "• " + timeStr : ""}</span>
          <div class="hist-title">${meal.dish_name}</div>
        </div>
        <button class="hist-del-btn" title="Удалить" onclick="deleteMeal(${meal.id})">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18m-2 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"></path></svg>
        </button>
      </div>
      <div class="hist-macros">
        🔥 <b>${Math.round(meal.total_calories)} ккал</b> • ⚖️ ${Math.round(meal.total_weight_g)}г
        <span style="margin-left: 8px; opacity: 0.8;">(Б: ${meal.total_protein.toFixed(1)}г, Ж: ${meal.total_fat.toFixed(1)}г, У: ${meal.total_carbs.toFixed(1)}г)</span>
      </div>
    `;
    container.appendChild(card);
  });
}

// ----------------- Тренировки и активность дня -----------------
const WORKOUT_INFO = {
  run: { name: "Бег", emoji: "🏃" },
  gym: { name: "Силовая", emoji: "🏋️" },
  bike: { name: "Велосипед", emoji: "🚴" },
  elliptical: { name: "Эллипс", emoji: "🎿" },
  walk: { name: "Ходьба", emoji: "🚶" },
  yoga: { name: "Растяжка", emoji: "🧘" },
  other: { name: "Другое", emoji: "⚡" },
};

function renderWorkouts(workouts) {
  const container = document.getElementById("workoutsList");
  const badge = document.getElementById("workoutsSummaryBadge");
  state.currentWorkouts = workouts || [];
  if (!container) return;

  container.innerHTML = "";

  if (!workouts || workouts.length === 0) {
    if (badge) badge.style.display = "none";
    container.innerHTML = `
      <div style="font-size: 0.82rem; color: var(--text-muted); padding: 4px 0;">
        Тренировок в этот день пока нет
      </div>
    `;
    return;
  }

  const totalMin = workouts.reduce((acc, w) => acc + (w.duration_minutes || 0), 0);
  const totalCal = workouts.reduce((acc, w) => acc + (w.calories_burned || 0), 0);

  if (badge) {
    badge.textContent = `${totalMin} мин • ${Math.round(totalCal)} ккал`;
    badge.style.display = "inline-block";
  }

  workouts.forEach((w) => {
    const meta = WORKOUT_INFO[w.workout_type] || WORKOUT_INFO.other;
    const item = document.createElement("div");
    item.className = "workout-item";
    item.dataset.id = w.id;
    item.innerHTML = `
      <div class="workout-info" style="cursor: pointer; flex: 1;" onclick="openEditWorkoutModal(${w.id})">
        <div class="workout-emoji">${meta.emoji}</div>
        <div>
          <div class="workout-name">${escapeHtml(w.custom_name || meta.name)}</div>
          <div class="workout-stats">${w.duration_minutes} мин • <strong>${Math.round(w.calories_burned)} ккал</strong>${w.comment ? ` • ${escapeHtml(w.comment)}` : ""}</div>
        </div>
      </div>
      <div class="workout-actions">
        <button type="button" class="btn-edit-workout" title="Редактировать" aria-label="Редактировать тренировку" onclick="openEditWorkoutModal(${w.id})">✏️</button>
        <button type="button" class="btn-delete-workout" title="Удалить" aria-label="Удалить тренировку" onclick="deleteWorkout(${w.id})">🗑️</button>
      </div>
    `;
    container.appendChild(item);
  });
}

function openWorkoutModal() {
  state.editingWorkoutId = null;
  state.selectedWorkoutType = "run";
  document.querySelectorAll("#workoutTypeTabs .workout-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.type === "run");
  });
  const titleEl = document.getElementById("workoutModalTitle");
  if (titleEl) titleEl.textContent = "🏃 Внести тренировку";
  const saveBtn = document.getElementById("saveWorkoutBtn");
  if (saveBtn) saveBtn.textContent = "💾 Сохранить тренировку";
  document.getElementById("workoutDurationInput").value = "";
  document.getElementById("workoutCaloriesInput").value = "";
  document.getElementById("workoutTitleInput").value = "";
  document.getElementById("workoutModal").style.display = "flex";
}

function openEditWorkoutModal(workoutId) {
  const w = (state.currentWorkouts || []).find((x) => x.id === workoutId);
  if (!w) return;

  state.editingWorkoutId = w.id;
  state.selectedWorkoutType = w.workout_type || "run";
  document.querySelectorAll("#workoutTypeTabs .workout-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.type === state.selectedWorkoutType);
  });
  const titleEl = document.getElementById("workoutModalTitle");
  if (titleEl) titleEl.textContent = "✏️ Редактировать тренировку";
  const saveBtn = document.getElementById("saveWorkoutBtn");
  if (saveBtn) saveBtn.textContent = "💾 Сохранить изменения";

  document.getElementById("workoutDurationInput").value = w.duration_minutes || "";
  document.getElementById("workoutCaloriesInput").value = w.calories_burned > 0 ? w.calories_burned : "";
  document.getElementById("workoutTitleInput").value = w.custom_name || "";
  document.getElementById("workoutModal").style.display = "flex";
}
window.openEditWorkoutModal = openEditWorkoutModal;

function closeWorkoutModal() {
  document.getElementById("workoutModal").style.display = "none";
}

async function handleSaveWorkoutSubmit(e) {
  e.preventDefault();
  const duration = parseInt(document.getElementById("workoutDurationInput").value, 10);
  const calories = parseFloat(document.getElementById("workoutCaloriesInput").value) || 0.0;
  const customName = document.getElementById("workoutTitleInput").value.trim();
  const workoutType = state.selectedWorkoutType || "run";

  if (!duration || duration <= 0) {
    showToast("⚠️ Укажите длительность тренировки");
    return;
  }

  const isEditing = state.editingWorkoutId !== null && state.editingWorkoutId !== undefined;
  const url = isEditing ? `/api/workouts/${state.editingWorkoutId}` : "/api/workouts";
  const method = isEditing ? "PUT" : "POST";

  const payload = isEditing
    ? {
        workout_type: workoutType,
        custom_name: customName,
        duration_minutes: duration,
        calories_burned: calories,
        comment: "",
      }
    : {
        workout_type: workoutType,
        custom_name: customName || null,
        duration_minutes: duration,
        calories_burned: calories,
        comment: "",
        date: state.currentDate,
      };

  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Ошибка сохранения тренировки");
    closeWorkoutModal();
    loadDiaryData();
    showToast(isEditing ? "✏️ Тренировка обновлена!" : "🏃 Тренировка сохранена!");
  } catch (err) {
    console.error("Ошибка сохранения тренировки:", err);
    showToast("⚠️ Не удалось сохранить тренировку");
  }
}

async function deleteWorkout(workoutId) {
  if (!confirm("Удалить эту тренировку?")) return;
  try {
    const res = await fetch(`/api/workouts/${workoutId}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Ошибка удаления тренировки");
    loadDiaryData();
    showToast("Тренировка удалена");
  } catch (err) {
    console.error("Ошибка удаления тренировки:", err);
    showToast("⚠️ Не удалось удалить тренировку");
  }
}
window.deleteWorkout = deleteWorkout;

// ----------------- Обработка и анализ фото -----------------
async function handleFileSelect(file) {
  if (!file) return;

  const dropZone = document.getElementById("dropZone");
  const loadingBox = document.getElementById("loadingBox");
  const resultCard = document.getElementById("resultCard");

  dropZone.style.display = "none";
  loadingBox.style.display = "block";
  resultCard.style.display = "none";

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch("/api/analyze-photo", {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || "Ошибка при анализе фото");
    }

    const analysis = await res.json();
    state.analyzedMeal = analysis;
    renderAnalysisResult(analysis);
    showToast("✨ Блюдо успешно распознано!");
  } catch (err) {
    console.error("Ошибка:", err);
    showToast(`❌ ${err.message}`);
    dropZone.style.display = "block";
  } finally {
    loadingBox.style.display = "none";
  }
}

function renderAnalysisResult(analysis) {
  const resultCard = document.getElementById("resultCard");
  document.getElementById("dishTitle").textContent = analysis.dish_name;
  document.getElementById("dishComment").textContent = analysis.comment || "";

  renderIngredientsTable();
  resultCard.style.display = "block";
}

function renderIngredientsTable() {
  const container = document.getElementById("ingredientsList");
  container.innerHTML = "";

  state.analyzedMeal.items.forEach((item, index) => {
    // Сохраняем базовые значения (на 1 грамм), если еще не сохранены
    if (!item.base_cal) {
      const w = item.weight_g > 0 ? item.weight_g : 100;
      item.base_cal = item.calories / w;
      item.base_p = item.protein / w;
      item.base_f = item.fat / w;
      item.base_c = item.carbs / w;
    }

    const row = document.createElement("div");
    row.className = "ingredient-row";
    row.innerHTML = `
      <div class="ing-info">
        <div class="ing-name">${item.name}</div>
        <div class="ing-macros" id="macros_${index}">
          🔥 ${Math.round(item.calories)} ккал (Б: ${item.protein.toFixed(1)}г, Ж: ${item.fat.toFixed(1)}г, У: ${item.carbs.toFixed(1)}г)
        </div>
      </div>
      <div class="ing-weight-ctrl">
        <input type="number" min="1" max="2000" class="weight-input" value="${Math.round(item.weight_g)}" onchange="updateIngredientWeight(${index}, this.value)" />
        <span class="weight-unit">г</span>
      </div>
    `;
    container.appendChild(row);
  });

  updateTotalCardMacros();
}

// Динамический пересчет веса при редактировании
window.updateIngredientWeight = function (index, newWeightVal) {
  const newWeight = parseFloat(newWeightVal);
  if (isNaN(newWeight) || newWeight <= 0) return;

  const item = state.analyzedMeal.items[index];
  item.weight_g = newWeight;
  item.calories = item.base_cal * newWeight;
  item.protein = item.base_p * newWeight;
  item.fat = item.base_f * newWeight;
  item.carbs = item.base_c * newWeight;

  const macrosEl = document.getElementById(`macros_${index}`);
  if (macrosEl) {
    macrosEl.textContent = `🔥 ${Math.round(item.calories)} ккал (Б: ${item.protein.toFixed(1)}г, Ж: ${item.fat.toFixed(1)}г, У: ${item.carbs.toFixed(1)}г)`;
  }

  updateTotalCardMacros();
};

function updateTotalCardMacros() {
  const items = state.analyzedMeal.items;
  const totalCal = items.reduce((sum, it) => sum + it.calories, 0);
  const totalWeight = items.reduce((sum, it) => sum + it.weight_g, 0);
  const totalP = items.reduce((sum, it) => sum + it.protein, 0);
  const totalF = items.reduce((sum, it) => sum + it.fat, 0);
  const totalC = items.reduce((sum, it) => sum + it.carbs, 0);

  document.getElementById("cardTotalText").textContent = 
    `Итого: ${Math.round(totalWeight)}г • ${Math.round(totalCal)} ккал (Б: ${totalP.toFixed(1)}г, Ж: ${totalF.toFixed(1)}г, У: ${totalC.toFixed(1)}г)`;
}

function cancelAnalyzedMeal() {
  state.analyzedMeal = null;
  document.getElementById("resultCard").style.display = "none";
  document.getElementById("dropZone").style.display = "block";
  document.getElementById("fileInput").value = "";
  document.getElementById("cameraInput").value = "";
}

// ----------------- Сохранение в базу данных (API) -----------------
async function saveMeal() {
  if (!state.analyzedMeal) return;

  const saveBtn = document.getElementById("saveMealBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Сохранение...";

  // Дата и текущее время для записи
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ":00";
  const fullCreatedAt = `${state.currentDate} ${timeStr}`;

  const payload = {
    meal_type: state.selectedMealType,
    dish_name: state.analyzedMeal.dish_name,
    comment: state.analyzedMeal.comment || "",
    items: state.analyzedMeal.items.map((it) => ({
      name: it.name,
      weight_g: it.weight_g,
      calories: it.calories,
      protein: it.protein,
      fat: it.fat,
      carbs: it.carbs,
    })),
    created_at: fullCreatedAt,
  };

  try {
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) throw new Error("Не удалось сохранить прием пищи");

    showToast("✅ Прием пищи сохранен в дневник!");
    cancelAnalyzedMeal();
    loadDiaryData();
  } catch (err) {
    console.error("Ошибка сохранения:", err);
    showToast("❌ Ошибка при сохранении блюда");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "💾 Сохранить в дневник";
  }
}

// ----------------- Удаление блюда (API) -----------------
window.deleteMeal = async function (mealId) {
  if (!confirm("Удалить этот прием пищи из дневника?")) return;

  try {
    const res = await fetch(`/api/meals/${mealId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Ошибка удаления");
    showToast("🗑️ Запись удалена");
    loadDiaryData();
  } catch (err) {
    console.error("Ошибка удаления:", err);
    showToast("❌ Не удалось удалить запись");
  }
};

// ----------------- Ручное внесение блюда без фото -----------------
function openManualMealModal() {
  const modal = document.getElementById("manualMealModal");
  if (!modal) return;
  const dateLabel = document.getElementById("manualModalDateLabel");
  if (dateLabel) {
    dateLabel.textContent = `Запись на ${formatDateTitle(state.currentDate)}`;
  }
  modal.style.display = "flex";
  document.getElementById("manualDishName")?.focus();
}

function closeManualMealModal() {
  const modal = document.getElementById("manualMealModal");
  if (!modal) return;
  modal.style.display = "none";
  document.getElementById("manualMealForm")?.reset();
  
  // Сбрасываем выбранную категорию на Обед и сохраненные коэффициенты 100г
  state.manualSelectedMealType = "lunch";
  state.manual100g = null;
  document.querySelectorAll("#manualMealTypeTabs .type-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.type === "lunch");
  });
}

async function handleManualMealSubmit(e) {
  e.preventDefault();

  const submitBtn = document.getElementById("manualSubmitBtn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Сохранение...";
  }

  const dishName = document.getElementById("manualDishName").value.trim();
  const weight = parseFloat(document.getElementById("manualDishWeight").value) || 100;
  const calories = parseFloat(document.getElementById("manualCalories").value) || 0;
  const protein = parseFloat(document.getElementById("manualProtein").value) || 0;
  const fat = parseFloat(document.getElementById("manualFat").value) || 0;
  const carbs = parseFloat(document.getElementById("manualCarbs").value) || 0;
  const comment = document.getElementById("manualComment").value.trim();

  // Формируем дату и время с учетом выбранного в календаре дня
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, "0") + ":" +
                  String(now.getMinutes()).padStart(2, "0") + ":" +
                  String(now.getSeconds()).padStart(2, "0");
  const fullCreatedAt = `${state.currentDate} ${timeStr}`;

  const payload = {
    meal_type: state.manualSelectedMealType || "lunch",
    dish_name: dishName,
    comment: comment,
    items: [
      {
        name: dishName,
        weight_g: weight,
        calories: calories,
        protein: protein,
        fat: fat,
        carbs: carbs,
      }
    ],
    created_at: fullCreatedAt,
  };

  try {
    const res = await fetch("/api/meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || "Не удалось сохранить прием пищи");
    }

    showToast(`✅ Блюдо «${dishName}» сохранено в дневник!`);
    closeManualMealModal();
    loadDiaryData();
  } catch (err) {
    console.error("Ошибка сохранения:", err);
    showToast(`❌ Ошибка сохранения: ${err.message}`);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "💾 Сохранить в дневник";
    }
  }
}

async function handleAiEstimateClick() {
  const dishInput = document.getElementById("manualDishName");
  const weightInput = document.getElementById("manualDishWeight");
  const btn = document.getElementById("manualAiEstimateBtn");

  const query = dishInput.value.trim();
  if (!query) {
    showToast("⚠️ Введите название продукта (например: «хлеб зерновой 30г»)");
    dishInput.focus();
    return;
  }

  btn.disabled = true;
  const originalText = btn.innerHTML;
  btn.innerHTML = "⏳ Считаем...";

  const weightVal = parseFloat(weightInput.value);
  const payload = {
    query: query,
    weight_g: (!isNaN(weightVal) && weightVal > 0) ? weightVal : null,
  };

  try {
    const res = await fetch("/api/estimate-nutrition", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Не удалось рассчитать КБЖУ");
    }

    const data = await res.json();
    dishInput.value = data.name;
    weightInput.value = Math.round(data.weight_g);
    document.getElementById("manualCalories").value = Math.round(data.calories);
    document.getElementById("manualProtein").value = data.protein.toFixed(1);
    document.getElementById("manualFat").value = data.fat.toFixed(1);
    document.getElementById("manualCarbs").value = data.carbs.toFixed(1);
    if (data.comment) {
      document.getElementById("manualComment").value = data.comment;
    }

    if (data.weight_g > 0) {
      const f100 = 100.0 / data.weight_g;
      state.manual100g = {
        kcal: data.calories * f100,
        prot: data.protein * f100,
        fat: data.fat * f100,
        carbs: data.carbs * f100,
      };
    }

    showToast(`✨ Gemini: ${Math.round(data.calories)} ккал (${Math.round(data.weight_g)}г)`);
  } catch (err) {
    console.error("Ошибка ИИ-оценки:", err);
    showToast(`❌ ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
}

// ----------------- Поиск по штрихкоду (Open Food Facts) -----------------
function openBarcodeModal() {
  const modal = document.getElementById("barcodeModal");
  if (!modal) return;
  modal.style.display = "flex";
  const input = document.getElementById("barcodeInput");
  if (input) {
    input.value = "";
    setTimeout(() => input.focus(), 50);
  }
}

function closeBarcodeModal() {
  const modal = document.getElementById("barcodeModal");
  if (!modal) return;
  modal.style.display = "none";
}

async function handleBarcodeLookup() {
  const input = document.getElementById("barcodeInput");
  const code = (input?.value || "").trim().replace(/[\s\-]/g, "");
  if (!code || !/^\d{7,14}$/.test(code)) {
    showToast("⚠️ Введите корректный штрихкод (от 7 до 14 цифр)");
    input?.focus();
    return;
  }

  const btn = document.getElementById("barcodeLookupSubmitBtn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Поиск...";
  }

  try {
    const res = await fetch(`/api/barcode/${encodeURIComponent(code)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Товар не найден в Open Food Facts");
    }

    const data = await res.json();
    closeBarcodeModal();

    // Заполняем форму ручного ввода
    const dishInput = document.getElementById("manualDishName");
    const weightInput = document.getElementById("manualDishWeight");
    const fullName = formatProductFullName(data.name, data.brand);
    dishInput.value = fullName;
    weightInput.value = Math.round(data.weight_g || 100);

    state.manual100g = {
      kcal: data.calories_100g,
      prot: data.protein_100g,
      fat: data.fat_100g,
      carbs: data.carbs_100g,
    };

    document.getElementById("manualCalories").value = Math.round(data.calories);
    document.getElementById("manualProtein").value = data.protein.toFixed(1);
    document.getElementById("manualFat").value = data.fat.toFixed(1);
    document.getElementById("manualCarbs").value = data.carbs.toFixed(1);
    document.getElementById("manualComment").value = `Штрихкод: ${data.barcode}`;

    const hasZeroNutrition = data.calories_100g === 0 &&
      data.protein_100g === 0 &&
      data.fat_100g === 0 &&
      data.carbs_100g === 0;

    if (hasZeroNutrition) {
      showToast(`📦 Найден: ${fullName}. Рассчитываем КБЖУ...`);
      await handleAiEstimateClick();
    } else {
      showToast(`📦 Найден: ${data.name}`);
    }
  } catch (err) {
    console.error("Ошибка поиска по штрихкоду:", err);
    showToast(`❌ ${err.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🔍 Найти";
    }
  }
}

// Пересчет КБЖУ при изменении веса в форме ручного ввода
function onManualWeightChange() {
  if (!state.manual100g) return;
  const w = parseFloat(document.getElementById("manualDishWeight")?.value) || 0;
  if (w <= 0) return;
  const factor = w / 100.0;
  state.isAutoUpdatingWeight = true;
  document.getElementById("manualCalories").value = Math.round(state.manual100g.kcal * factor);
  document.getElementById("manualProtein").value = (state.manual100g.prot * factor).toFixed(1);
  document.getElementById("manualFat").value = (state.manual100g.fat * factor).toFixed(1);
  document.getElementById("manualCarbs").value = (state.manual100g.carbs * factor).toFixed(1);
  state.isAutoUpdatingWeight = false;
}

// Обновление базовых КБЖУ на 100 г при ручном изменении калорий или макросов пользователем
function onManualMacroChange() {
  if (state.isAutoUpdatingWeight) return;
  const w = parseFloat(document.getElementById("manualDishWeight")?.value) || 100;
  if (w <= 0) return;
  const factor = w / 100.0;
  if (!state.manual100g) {
    state.manual100g = { kcal: 0, prot: 0, fat: 0, carbs: 0 };
  }
  const c = parseFloat(document.getElementById("manualCalories")?.value);
  const p = parseFloat(document.getElementById("manualProtein")?.value);
  const f = parseFloat(document.getElementById("manualFat")?.value);
  const cb = parseFloat(document.getElementById("manualCarbs")?.value);
  if (!isNaN(c)) state.manual100g.kcal = c / factor;
  if (!isNaN(p)) state.manual100g.prot = p / factor;
  if (!isNaN(f)) state.manual100g.fat = f / factor;
  if (!isNaN(cb)) state.manual100g.carbs = cb / factor;
}

// ----------------- Живые подсказки (автокомплит) продуктов -----------------
let dishNameSearchTimer = null;

function hideDishSuggestions() {
  const container = document.getElementById("manualDishSuggestions");
  if (container) {
    container.style.display = "none";
    container.innerHTML = "";
  }
}

async function onManualDishNameInput(e) {
  const text = e.target.value.trim();
  clearTimeout(dishNameSearchTimer);
  if (text.length < 2) {
    hideDishSuggestions();
    return;
  }

  dishNameSearchTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/products/search?q=${encodeURIComponent(text)}&limit=5`);
      if (!res.ok) return;
      const products = await res.json();
      renderDishSuggestions(products);
    } catch (_) {}
  }, 250);
}

function renderDishSuggestions(products) {
  const container = document.getElementById("manualDishSuggestions");
  if (!container) return;

  if (!products || products.length === 0) {
    hideDishSuggestions();
    return;
  }

  container.innerHTML = "";
  products.forEach((p) => {
    const item = document.createElement("div");
    item.className = "suggestion-item";
    const fullName = formatProductFullName(p.name, p.brand);
    item.innerHTML = `
      <span class="suggestion-name">${escapeHtml(fullName)}</span>
      <span class="suggestion-macros">${Math.round(p.calories_100g)} ккал • Б:${p.protein_100g.toFixed(1)} Ж:${p.fat_100g.toFixed(1)} У:${p.carbs_100g.toFixed(1)}</span>
    `;
    item.addEventListener("click", () => selectDishSuggestion(p));
    container.appendChild(item);
  });
  container.style.display = "block";
}

function selectDishSuggestion(p) {
  const fullName = formatProductFullName(p.name, p.brand);
  document.getElementById("manualDishName").value = fullName;

  state.manual100g = {
    kcal: p.calories_100g,
    prot: p.protein_100g,
    fat: p.fat_100g,
    carbs: p.carbs_100g,
  };

  const w = parseFloat(document.getElementById("manualDishWeight")?.value) || 100;
  const factor = (w > 0 ? w : 100) / 100.0;
  document.getElementById("manualCalories").value = Math.round(p.calories_100g * factor);
  document.getElementById("manualProtein").value = (p.protein_100g * factor).toFixed(1);
  document.getElementById("manualFat").value = (p.fat_100g * factor).toFixed(1);
  document.getElementById("manualCarbs").value = (p.carbs_100g * factor).toFixed(1);

  if (p.barcode) {
    document.getElementById("manualComment").value = `Штрихкод: ${p.barcode}`;
  }

  hideDishSuggestions();
}

// =====================================================================
// ----------------- Модуль "Конструктор рецептов" ---------------------
// =====================================================================

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeJsString(str) {
  return (str || "").replace(/'/g, "\\'").replace(/"/g, "&quot;");
}

function openRecipesListModal() {
  const modal = document.getElementById("recipesListModal");
  if (!modal) return;
  modal.style.display = "flex";
  loadRecipes();
}

function closeRecipesListModal() {
  const modal = document.getElementById("recipesListModal");
  if (!modal) return;
  modal.style.display = "none";
}

async function loadRecipes() {
  const container = document.getElementById("recipesListContainer");
  if (!container) return;
  container.innerHTML = `<div class="empty-state">Загрузка рецептов...</div>`;

  try {
    const res = await fetch("/api/recipes");
    if (!res.ok) throw new Error("Не удалось загрузить список рецептов");
    state.recipes = await res.json();
    renderRecipesList();
  } catch (err) {
    console.error("Ошибка загрузки рецептов:", err);
    container.innerHTML = `<div class="empty-state" style="color: var(--accent-danger);">❌ ${err.message}</div>`;
  }
}

function renderRecipesList() {
  const container = document.getElementById("recipesListContainer");
  if (!container) return;

  if (!state.recipes || state.recipes.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        🍲 Нет сохраненных рецептов.<br>
        Создайте свое первое сложное блюдо с точным расчетом уварки!
      </div>
    `;
    return;
  }

  container.innerHTML = state.recipes.map((r) => {
    const itemsPreview = (r.items || [])
      .map((it) => `${it.name} (${Math.round(it.weight_g)}г)`)
      .join(", ");

    const rawWeightVal = r.raw_weight_g != null ? r.raw_weight_g : (r.total_raw_weight_g || 0);
    const weightBadge = r.cooked_weight_g
      ? `Готовый вес: <strong>${Math.round(r.cooked_weight_g)}г</strong>`
      : `Вес: <strong>${Math.round(rawWeightVal)}г</strong>`;

    return `
      <div class="recipe-card" data-id="${r.id}">
        <div class="recipe-card-header">
          <div>
            <div class="recipe-card-title">${escapeHtml(r.title)}</div>
            ${r.description ? `<div class="recipe-card-desc">${escapeHtml(r.description)}</div>` : ""}
            <div class="recipe-card-meta">${weightBadge}</div>
          </div>
          <div class="recipe-card-actions">
            <button type="button" class="btn-icon" title="Редактировать" onclick="editRecipeClick(${r.id})">✏️</button>
            <button type="button" class="btn-icon" title="Удалить" onclick="deleteRecipeClick(${r.id}, '${escapeJsString(r.title)}')">🗑️</button>
          </div>
        </div>

        <div class="recipe-100g-box" style="margin: 8px 0;">
          <div class="recipe-100g-title">На 100 г готового блюда:</div>
          <div class="recipe-100g-grid">
            <div class="r-macro-pill cal">${Math.round(r.calories_100g)} ккал</div>
            <div class="r-macro-pill pro">${r.protein_100g.toFixed(1)} г Б</div>
            <div class="r-macro-pill fat">${r.fat_100g.toFixed(1)} г Ж</div>
            <div class="r-macro-pill carb">${r.carbs_100g.toFixed(1)} г У</div>
          </div>
        </div>

        ${itemsPreview ? `<div class="recipe-items-preview">Ингредиенты: ${escapeHtml(itemsPreview)}</div>` : ""}

        <div style="margin-top: 10px;">
          <button type="button" class="btn-primary btn-log-recipe" onclick="openLogRecipeModal(${r.id})" style="width: 100%; padding: 8px; font-size: 0.85rem;">
            ➕ Внести в дневник
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function openRecipeEditorModal(recipe = null) {
  const modal = document.getElementById("recipeEditorModal");
  if (!modal) return;

  const titleEl = document.getElementById("recipeEditorModalTitle");
  const idInput = document.getElementById("editingRecipeId");
  const titleInput = document.getElementById("recipeEditorTitle");
  const descInput = document.getElementById("recipeEditorDesc");
  const cookedInput = document.getElementById("recipeEditorCookedWeight");

  if (recipe) {
    if (titleEl) titleEl.textContent = "✏️ Редактирование рецепта";
    if (idInput) idInput.value = recipe.id;
    if (titleInput) titleInput.value = recipe.title;
    if (descInput) descInput.value = recipe.description || "";
    if (cookedInput) cookedInput.value = recipe.cooked_weight_g ? Math.round(recipe.cooked_weight_g) : "";
    state.editingRecipeItems = (recipe.items || []).map((it) => ({ ...it }));
  } else {
    if (titleEl) titleEl.textContent = "🍲 Конструктор рецепта";
    if (idInput) idInput.value = "";
    if (titleInput) titleInput.value = "";
    if (descInput) descInput.value = "";
    if (cookedInput) cookedInput.value = "";
    state.editingRecipeItems = [];
  }

  const addOptionsPanel = document.getElementById("recipeAddOptionsPanel");
  if (addOptionsPanel) addOptionsPanel.style.display = "none";
  modal.style.display = "flex";
  renderRecipeEditorItems();
}

function closeRecipeEditorModal() {
  const modal = document.getElementById("recipeEditorModal");
  if (!modal) return;
  modal.style.display = "none";
}

function renderRecipeEditorItems() {
  const container = document.getElementById("recipeEditorItemsList");
  if (!container) return;

  const countBadge = document.getElementById("recipeItemsCountBadge");
  if (countBadge) {
    if (state.editingRecipeItems.length > 0) {
      countBadge.textContent = `${state.editingRecipeItems.length} шт.`;
      countBadge.style.display = "inline-flex";
    } else {
      countBadge.textContent = "";
      countBadge.style.display = "none";
    }
  }

  if (state.editingRecipeItems.length === 0) {
    container.innerHTML = `
      <div style="font-size: 0.85rem; color: var(--text-muted); padding: 10px 0; text-align: center;">
        Ингредиенты пока не добавлены. Нажмите «+ Добавить ингредиент» ниже.
      </div>
    `;
  } else {
    container.innerHTML = state.editingRecipeItems.map((item, idx) => `
      <div class="recipe-item-row" data-index="${idx}" style="cursor: pointer;" onclick="openRecipeIngredientModal(${idx})">
        <div style="flex: 1;">
          <div style="font-weight: 500;">${escapeHtml(item.name)}</div>
          <div style="font-size: 0.78rem; color: var(--text-muted);">
            ${Math.round(item.weight_g)}г • ${Math.round(item.calories)} ккал (Б:${item.protein.toFixed(1)} Ж:${item.fat.toFixed(1)} У:${item.carbs.toFixed(1)})
          </div>
        </div>
        <div style="display: flex; gap: 4px; align-items: center;" onclick="event.stopPropagation();">
          <button type="button" class="btn-delete-item" onclick="openRecipeIngredientModal(${idx})" title="Редактировать вес и штуки" style="color: var(--primary);">✏️</button>
          <button type="button" class="btn-delete-item" onclick="removeRecipeItem(${idx})" title="Удалить ингредиент">✕</button>
        </div>
      </div>
    `).join("");
  }

  // Расчет суммарного сырого веса и калорий
  const rawWeight = state.editingRecipeItems.reduce((acc, it) => acc + (parseFloat(it.weight_g) || 0), 0);
  const rawCalories = state.editingRecipeItems.reduce((acc, it) => acc + (parseFloat(it.calories) || 0), 0);
  const rawProtein = state.editingRecipeItems.reduce((acc, it) => acc + (parseFloat(it.protein) || 0), 0);
  const rawFat = state.editingRecipeItems.reduce((acc, it) => acc + (parseFloat(it.fat) || 0), 0);
  const rawCarbs = state.editingRecipeItems.reduce((acc, it) => acc + (parseFloat(it.carbs) || 0), 0);

  const rawWeightEl = document.getElementById("recipeRawWeightSum");
  const rawCalEl = document.getElementById("recipeRawCaloriesSum");
  if (rawWeightEl) rawWeightEl.textContent = Math.round(rawWeight);
  if (rawCalEl) rawCalEl.textContent = Math.round(rawCalories);

  // Расчет КБЖУ на 100 г готового блюда
  const cookedInputVal = parseFloat(document.getElementById("recipeEditorCookedWeight")?.value);
  const finalCookedWeight = (cookedInputVal && cookedInputVal > 0) ? cookedInputVal : rawWeight;

  let c100 = 0, p100 = 0, f100 = 0, cb100 = 0;
  if (finalCookedWeight > 0) {
    const factor = 100.0 / finalCookedWeight;
    c100 = Math.round(rawCalories * factor);
    p100 = (rawProtein * factor).toFixed(1);
    f100 = (rawFat * factor).toFixed(1);
    cb100 = (rawCarbs * factor).toFixed(1);
  }

  const c100El = document.getElementById("rec100Cal");
  const p100El = document.getElementById("rec100Pro");
  const f100El = document.getElementById("rec100Fat");
  const cb100El = document.getElementById("rec100Carb");
  if (c100El) c100El.textContent = c100;
  if (p100El) p100El.textContent = p100;
  if (f100El) f100El.textContent = f100;
  if (cb100El) cb100El.textContent = cb100;
}

function removeRecipeItem(index) {
  if (index >= 0 && index < state.editingRecipeItems.length) {
    state.editingRecipeItems.splice(index, 1);
    renderRecipeEditorItems();
  }
}
window.removeRecipeItem = removeRecipeItem;

// --- Состояние и логика модального окна редактирования ингредиента ---
let currentRecipeIngIndex = -1;
let currentRecipeIngBase = null; // { cal100, pro100, fat100, carb100 }
let currentRecipeIngMode = "grams"; // "grams" | "pieces"
let currentRecipeIngManualOverride = false;

function openRecipeIngredientModal(index, item = null) {
  const modal = document.getElementById("recipeIngredientModal");
  if (!modal) return;

  currentRecipeIngIndex = index;
  currentRecipeIngManualOverride = false;

  let it = item;
  if (index >= 0 && index < state.editingRecipeItems.length) {
    it = state.editingRecipeItems[index];
  }
  if (!it) {
    it = {
      name: "Ингредиент",
      weight_g: 100,
      calories: 100,
      protein: 5.0,
      fat: 2.0,
      carbs: 15.0,
    };
  }

  const w = Math.max(1, parseFloat(it.weight_g) || 100);
  const factor100 = 100.0 / w;
  currentRecipeIngBase = {
    cal100: (parseFloat(it.calories) || 0) * factor100,
    pro100: (parseFloat(it.protein) || 0) * factor100,
    fat100: (parseFloat(it.fat) || 0) * factor100,
    carb100: (parseFloat(it.carbs) || 0) * factor100,
  };

  const titleEl = document.getElementById("recipeIngModalTitle");
  if (titleEl) {
    titleEl.textContent = index >= 0 ? "✏️ Настройка ингредиента" : "➕ Новый ингредиент";
  }

  const nameInput = document.getElementById("recipeIngName");
  if (nameInput) nameInput.value = it.name || "";

  const weightInput = document.getElementById("recipeIngWeight");
  if (weightInput) weightInput.value = Math.round(w);

  // Определение штук по названию
  const pieceMatch = (it.name || "").match(/(\d+)\s*шт/i);
  let isPiece = false;
  let pieces = 1;
  let unitWeight = 55;

  if (pieceMatch) {
    isPiece = true;
    pieces = parseInt(pieceMatch[1], 10) || 1;
    unitWeight = Math.round(w / pieces) || 55;
  } else if (/яйц|яйцо|банан|яблок/i.test(it.name || "")) {
    isPiece = true;
    pieces = 1;
    unitWeight = Math.round(w) || 55;
  }

  const piecesInput = document.getElementById("recipeIngPieces");
  if (piecesInput) piecesInput.value = pieces;

  const unitWeightInput = document.getElementById("recipeIngUnitWeight");
  if (unitWeightInput) unitWeightInput.value = unitWeight;

  const deleteBtn = document.getElementById("deleteRecipeIngBtn");
  if (deleteBtn) {
    deleteBtn.style.display = index >= 0 ? "inline-block" : "none";
  }

  // Сброс ручного блока КБЖУ
  const manualSec = document.getElementById("recipeIngManualMacrosSection");
  if (manualSec) manualSec.style.display = "none";

  setRecipeIngMode(isPiece ? "pieces" : "grams");
  if (isPiece) {
    updateRecipeIngFromPieces();
  } else {
    recalcRecipeIngMacros(w);
  }

  modal.style.display = "flex";
}
window.openRecipeIngredientModal = openRecipeIngredientModal;

function closeRecipeIngredientModal() {
  const modal = document.getElementById("recipeIngredientModal");
  if (!modal) return;
  modal.style.display = "none";
}
window.closeRecipeIngredientModal = closeRecipeIngredientModal;

function setRecipeIngMode(mode) {
  currentRecipeIngMode = mode;
  const gramsBtn = document.getElementById("recipeIngModeGramsBtn");
  const piecesBtn = document.getElementById("recipeIngModePiecesBtn");
  const gramsSec = document.getElementById("recipeIngGramsSection");
  const piecesSec = document.getElementById("recipeIngPiecesSection");

  if (mode === "pieces") {
    gramsBtn?.classList.remove("active");
    piecesBtn?.classList.add("active");
    if (gramsSec) gramsSec.style.display = "none";
    if (piecesSec) piecesSec.style.display = "block";
    updateRecipeIngFromPieces();
  } else {
    piecesBtn?.classList.remove("active");
    gramsBtn?.classList.add("active");
    if (piecesSec) piecesSec.style.display = "none";
    if (gramsSec) gramsSec.style.display = "block";
    const w = parseFloat(document.getElementById("recipeIngWeight")?.value) || 100;
    recalcRecipeIngMacros(w);
  }
}
window.setRecipeIngMode = setRecipeIngMode;

function adjustRecipeIngWeight(delta) {
  const input = document.getElementById("recipeIngWeight");
  if (!input) return;
  const current = parseFloat(input.value) || 0;
  const next = Math.max(1, Math.round(current + delta));
  input.value = next;
  recalcRecipeIngMacros(next);
}
window.adjustRecipeIngWeight = adjustRecipeIngWeight;

function updateRecipeIngFromPieces() {
  const pInput = document.getElementById("recipeIngPieces");
  const uInput = document.getElementById("recipeIngUnitWeight");
  const pieces = Math.max(1, parseInt(pInput?.value, 10) || 1);
  const unitW = Math.max(1, parseFloat(uInput?.value) || 55);
  const totalW = Math.round(pieces * unitW);

  const wInput = document.getElementById("recipeIngWeight");
  if (wInput) wInput.value = totalW;

  const hint = document.getElementById("recipeIngPiecesTotalHint");
  if (hint) {
    hint.textContent = `Итоговый вес: ${totalW} г (${pieces} шт × ${unitW} г)`;
  }

  recalcRecipeIngMacros(totalW);
}
window.updateRecipeIngFromPieces = updateRecipeIngFromPieces;

function recalcRecipeIngMacros(weightG) {
  if (currentRecipeIngManualOverride) return;

  const w = Math.max(1, weightG);
  const factor = w / 100.0;
  const cal = Math.round((currentRecipeIngBase?.cal100 || 0) * factor);
  const pro = ((currentRecipeIngBase?.pro100 || 0) * factor).toFixed(1);
  const fat = ((currentRecipeIngBase?.fat100 || 0) * factor).toFixed(1);
  const carb = ((currentRecipeIngBase?.carb100 || 0) * factor).toFixed(1);

  const calEl = document.getElementById("recipeIngCal");
  const proEl = document.getElementById("recipeIngPro");
  const fatEl = document.getElementById("recipeIngFat");
  const carbEl = document.getElementById("recipeIngCarb");

  if (calEl) calEl.textContent = cal;
  if (proEl) proEl.textContent = pro;
  if (fatEl) fatEl.textContent = fat;
  if (carbEl) carbEl.textContent = carb;

  const manCal = document.getElementById("recipeIngManualCal");
  const manPro = document.getElementById("recipeIngManualPro");
  const manFat = document.getElementById("recipeIngManualFat");
  const manCarb = document.getElementById("recipeIngManualCarb");
  if (manCal) manCal.value = cal;
  if (manPro) manPro.value = pro;
  if (manFat) manFat.value = fat;
  if (manCarb) manCarb.value = carb;
}
window.recalcRecipeIngMacros = recalcRecipeIngMacros;

function toggleRecipeIngManualMacros() {
  const sec = document.getElementById("recipeIngManualMacrosSection");
  if (!sec) return;
  const isHidden = sec.style.display === "none";
  sec.style.display = isHidden ? "block" : "none";
}
window.toggleRecipeIngManualMacros = toggleRecipeIngManualMacros;

function onRecipeIngManualMacroInput() {
  currentRecipeIngManualOverride = true;
  const cal = Math.round(parseFloat(document.getElementById("recipeIngManualCal")?.value) || 0);
  const pro = (parseFloat(document.getElementById("recipeIngManualPro")?.value) || 0).toFixed(1);
  const fat = (parseFloat(document.getElementById("recipeIngManualFat")?.value) || 0).toFixed(1);
  const carb = (parseFloat(document.getElementById("recipeIngManualCarb")?.value) || 0).toFixed(1);

  const calEl = document.getElementById("recipeIngCal");
  const proEl = document.getElementById("recipeIngPro");
  const fatEl = document.getElementById("recipeIngFat");
  const carbEl = document.getElementById("recipeIngCarb");

  if (calEl) calEl.textContent = cal;
  if (proEl) proEl.textContent = pro;
  if (fatEl) fatEl.textContent = fat;
  if (carbEl) carbEl.textContent = carb;

  const w = Math.max(1, parseFloat(document.getElementById("recipeIngWeight")?.value) || 100);
  const factor100 = 100.0 / w;
  currentRecipeIngBase = {
    cal100: cal * factor100,
    pro100: parseFloat(pro) * factor100,
    fat100: parseFloat(fat) * factor100,
    carb100: parseFloat(carb) * factor100,
  };
}
window.onRecipeIngManualMacroInput = onRecipeIngManualMacroInput;

function handleSaveRecipeIngSubmit(e) {
  e.preventDefault();

  let name = (document.getElementById("recipeIngName")?.value || "").trim();
  if (!name) {
    showToast("⚠️ Введите название ингредиента");
    return;
  }

  const weight = Math.max(1, parseFloat(document.getElementById("recipeIngWeight")?.value) || 100);

  let cal = parseFloat(document.getElementById("recipeIngCal")?.textContent) || 0;
  let pro = parseFloat(document.getElementById("recipeIngPro")?.textContent) || 0;
  let fat = parseFloat(document.getElementById("recipeIngFat")?.textContent) || 0;
  let carb = parseFloat(document.getElementById("recipeIngCarb")?.textContent) || 0;

  const itemObj = {
    name,
    weight_g: weight,
    calories: Math.round(cal),
    protein: parseFloat(pro.toFixed(1)),
    fat: parseFloat(fat.toFixed(1)),
    carbs: parseFloat(carb.toFixed(1)),
  };

  if (currentRecipeIngIndex >= 0 && currentRecipeIngIndex < state.editingRecipeItems.length) {
    state.editingRecipeItems[currentRecipeIngIndex] = itemObj;
    showToast(`✏️ ${name} обновлен`);
  } else {
    state.editingRecipeItems.push(itemObj);
    showToast(`➕ ${name} добавлен`);
  }

  closeRecipeIngredientModal();
  renderRecipeEditorItems();
}
window.handleSaveRecipeIngSubmit = handleSaveRecipeIngSubmit;

function handleDeleteRecipeIngSubmit() {
  if (currentRecipeIngIndex >= 0 && currentRecipeIngIndex < state.editingRecipeItems.length) {
    const it = state.editingRecipeItems[currentRecipeIngIndex];
    if (confirm(`Удалить ингредиент «${it.name}»?`)) {
      removeRecipeItem(currentRecipeIngIndex);
      closeRecipeIngredientModal();
      showToast(`🗑️ ${it.name} удален`);
    }
  }
}
window.handleDeleteRecipeIngSubmit = handleDeleteRecipeIngSubmit;

function editRecipeClick(id) {
  const recipe = state.recipes.find((r) => r.id === id);
  if (recipe) {
    openRecipeEditorModal(recipe);
  }
}
window.editRecipeClick = editRecipeClick;

async function deleteRecipeClick(id, title) {
  if (!confirm(`Удалить рецепт «${title}»?`)) return;

  try {
    const res = await fetch(`/api/recipes/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Не удалось удалить рецепт");
    showToast("🗑️ Рецепт удален");
    loadRecipes();
  } catch (err) {
    console.error("Ошибка удаления рецепта:", err);
    showToast(`❌ ${err.message}`);
  }
}
window.deleteRecipeClick = deleteRecipeClick;

// Добавление ингредиента через текстовый запрос к ИИ
async function handleRecipeAddAi() {
  const query = prompt("Введите ингредиент и вес (например: Мука 100г, Яйцо 2 шт):");
  if (!query || !query.trim()) return;

  showToast("⏳ ИИ рассчитывает КБЖУ ингредиента...");
  try {
    const res = await fetch("/api/analyze-query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim() }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Не удалось распознать ингредиент");
    }

    const data = await res.json();
    if (data.items && data.items.length > 1) {
      data.items.forEach((it) => {
        state.editingRecipeItems.push({
          name: it.name,
          weight_g: it.weight_g || 100,
          calories: it.calories,
          protein: it.protein,
          fat: it.fat,
          carbs: it.carbs,
        });
      });
      renderRecipeEditorItems();
      showToast("✨ Ингредиенты добавлены! Нажмите на ингредиент для изменения веса.");
    } else {
      const it = (data.items && data.items[0]) || {
        name: data.dish_name || query.trim(),
        weight_g: data.weight_g || 100,
        calories: data.calories,
        protein: data.protein,
        fat: data.fat,
        carbs: data.carbs,
      };
      openRecipeIngredientModal(-1, it);
    }
  } catch (err) {
    console.error("Ошибка добавления через ИИ:", err);
    showToast(`❌ ${err.message}`);
  }
}

// Добавление ингредиента по штрихкоду
async function handleRecipeAddBarcode() {
  const code = prompt("Введите штрихкод товара (EAN/UPC):");
  if (!code || !code.trim()) return;

  showToast("🔍 Поиск товара в базе...");
  try {
    const cleanCode = code.trim().replace(/[\s\-]/g, "");
    const res = await fetch(`/api/barcode/${encodeURIComponent(cleanCode)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Товар не найден");
    }

    const data = await res.json();
    const it = {
      name: formatProductFullName(data.name, data.brand),
      weight_g: data.weight_g || 100,
      calories: data.calories_100g || 0,
      protein: data.protein_100g || 0,
      fat: data.fat_100g || 0,
      carbs: data.carbs_100g || 0,
    };
    openRecipeIngredientModal(-1, it);
  } catch (err) {
    console.error("Ошибка поиска по штрихкоду:", err);
    showToast(`❌ ${err.message}`);
  }
}

// Ручное добавление ингредиента
function handleRecipeAddManual() {
  openRecipeIngredientModal(-1, {
    name: "",
    weight_g: 100,
    calories: 100,
    protein: 5.0,
    fat: 2.0,
    carbs: 15.0,
  });
}

// Добавление сохраненного рецепта-заготовки как ингредиента
async function openRecipeIngPickerModal() {
  const modal = document.getElementById("recipePickerForIngredientModal");
  const searchEl = document.getElementById("recipeIngPickerSearch");
  const listEl = document.getElementById("recipeIngPickerList");
  if (!modal || !listEl) return;

  if (searchEl) searchEl.value = "";
  listEl.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 16px;">⏳ Загрузка рецептов...</div>`;
  modal.style.display = "flex";

  try {
    const res = await fetch("/api/recipes");
    if (res.ok) {
      state.recipes = await res.json();
    }
  } catch (err) {
    console.error("Ошибка загрузки рецептов для ингредиента:", err);
  }

  renderRecipeIngPickerList();
}

function closeRecipeIngPickerModal() {
  const modal = document.getElementById("recipePickerForIngredientModal");
  if (modal) modal.style.display = "none";
}

function renderRecipeIngPickerList() {
  const listEl = document.getElementById("recipeIngPickerList");
  if (!listEl) return;

  const editingIdRaw = document.getElementById("editingRecipeId")?.value;
  const excludeId = editingIdRaw ? parseInt(editingIdRaw, 10) : null;
  const query = (document.getElementById("recipeIngPickerSearch")?.value || "").trim().toLowerCase();

  const available = (state.recipes || []).filter((r) => excludeId === null || r.id !== excludeId);
  const filtered = query
    ? available.filter(
        (r) =>
          (r.title || "").toLowerCase().includes(query) ||
          (r.description || "").toLowerCase().includes(query)
      )
    : available;

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 18px 8px; font-size: 0.85rem;">
        ${
          available.length === 0
            ? "Пока нет других сохраненных рецептов. Сначала создайте рецепт-заготовку (например, тесто), и он появится здесь."
            : "По запросу ничего не найдено."
        }
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered
    .map((r) => {
      const outputW = r.cooked_weight_g && r.cooked_weight_g > 0 ? r.cooked_weight_g : (r.raw_weight_g || 100);
      return `
        <button type="button" class="recipe-picker-row" onclick="selectRecipeAsIngredient(${r.id})" style="width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--bg); color: var(--text-main); text-align: left; cursor: pointer;">
          <div style="flex: 1; min-width: 0;">
            <div style="font-weight: 600; font-size: 0.9rem;">${escapeHtml(r.title)}</div>
            <div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 2px;">
              Выход: ${Math.round(outputW)}г • 100г: ${Math.round(r.calories_100g)} ккал (Б:${r.protein_100g.toFixed(1)} Ж:${r.fat_100g.toFixed(1)} У:${r.carbs_100g.toFixed(1)})
            </div>
          </div>
          <span style="font-size: 1rem; color: var(--primary); font-weight: 700;">➕</span>
        </button>
      `;
    })
    .join("");
}

function selectRecipeAsIngredient(recipeId) {
  const r = (state.recipes || []).find((item) => item.id === recipeId);
  if (!r) return;

  const w = r.cooked_weight_g && r.cooked_weight_g > 0 ? r.cooked_weight_g : (r.raw_weight_g && r.raw_weight_g > 0 ? r.raw_weight_g : 100);
  const factor = w / 100.0;

  closeRecipeIngPickerModal();
  openRecipeIngredientModal(-1, {
    name: r.title,
    weight_g: Math.round(w),
    calories: Math.round((r.calories_100g || 0) * factor * 10) / 10,
    protein: Math.round((r.protein_100g || 0) * factor * 10) / 10,
    fat: Math.round((r.fat_100g || 0) * factor * 10) / 10,
    carbs: Math.round((r.carbs_100g || 0) * factor * 10) / 10,
  });
}
window.selectRecipeAsIngredient = selectRecipeAsIngredient;

// Сохранение рецепта (создание или обновление)
async function handleSaveRecipeSubmit(e) {
  e.preventDefault();

  if (state.editingRecipeItems.length === 0) {
    showToast("⚠️ Добавьте хотя бы один ингредиент!");
    return;
  }

  const id = document.getElementById("editingRecipeId")?.value;
  const title = (document.getElementById("recipeEditorTitle")?.value || "").trim();
  const description = (document.getElementById("recipeEditorDesc")?.value || "").trim() || null;
  const cookedVal = parseFloat(document.getElementById("recipeEditorCookedWeight")?.value);
  const cooked_weight_g = (cookedVal && cookedVal > 0) ? cookedVal : null;

  if (!title) {
    showToast("⚠️ Введите название рецепта");
    return;
  }

  const payload = {
    title,
    description,
    cooked_weight_g,
    items: state.editingRecipeItems,
  };

  const btn = document.getElementById("saveRecipeSubmitBtn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Сохранение...";
  }

  try {
    const url = id ? `/api/recipes/${id}` : "/api/recipes";
    const method = id ? "PUT" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Не удалось сохранить рецепт");
    }

    showToast("💾 Рецепт успешно сохранен!");
    closeRecipeEditorModal();
    loadRecipes();
  } catch (err) {
    console.error("Ошибка сохранения рецепта:", err);
    showToast(`❌ ${err.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "💾 Сохранить рецепт";
    }
  }
}

// Окно логирования порции рецепта
function openLogRecipeModal(recipeId) {
  const recipe = state.recipes.find((r) => r.id === recipeId);
  if (!recipe) return;

  state.selectedRecipeForLog = recipe;
  const modal = document.getElementById("logRecipeModal");
  if (!modal) return;

  document.getElementById("logRecipeId").value = recipe.id;
  document.getElementById("logRecipeModalTitle").textContent = `➕ Внести: ${recipe.title}`;
  document.getElementById("logRecipeModalSubtitle").textContent =
    `100г = ${Math.round(recipe.calories_100g)} ккал (Б:${recipe.protein_100g.toFixed(1)} Ж:${recipe.fat_100g.toFixed(1)} У:${recipe.carbs_100g.toFixed(1)})`;

  const weightInput = document.getElementById("logRecipeWeightInput");
  if (weightInput) weightInput.value = "300";

  updateLogPortionMacros();
  modal.style.display = "flex";
}
window.openLogRecipeModal = openLogRecipeModal;

function closeLogRecipeModal() {
  const modal = document.getElementById("logRecipeModal");
  if (!modal) return;
  modal.style.display = "none";
  state.selectedRecipeForLog = null;
}

function updateLogPortionMacros() {
  const recipe = state.selectedRecipeForLog;
  if (!recipe) return;

  const w = parseFloat(document.getElementById("logRecipeWeightInput")?.value) || 0;
  const factor = w / 100.0;

  document.getElementById("logPortionCal").textContent = Math.round(recipe.calories_100g * factor);
  document.getElementById("logPortionPro").textContent = (recipe.protein_100g * factor).toFixed(1);
  document.getElementById("logPortionFat").textContent = (recipe.fat_100g * factor).toFixed(1);
  document.getElementById("logPortionCarb").textContent = (recipe.carbs_100g * factor).toFixed(1);
}

async function handleConfirmLogRecipe(e) {
  e.preventDefault();

  const recipe = state.selectedRecipeForLog;
  if (!recipe) return;

  const weight = parseFloat(document.getElementById("logRecipeWeightInput")?.value) || 0;
  if (weight <= 0) {
    showToast("⚠️ Укажите корректный вес порции");
    return;
  }

  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ":00";
  const fullCreatedAt = `${state.currentDate} ${timeStr}`;

  const payload = {
    portion_weight_g: weight,
    meal_type: state.logRecipeSelectedMealType || "lunch",
    created_at: fullCreatedAt,
  };

  const btn = document.getElementById("confirmLogRecipeBtn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Добавление...";
  }

  try {
    const res = await fetch(`/api/recipes/${recipe.id}/log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Не удалось добавить порцию в дневник");
    }

    showToast(`✅ Порция «${recipe.title}» добавлена в дневник!`);
    closeLogRecipeModal();
    closeRecipesListModal();
    loadDiaryData();
  } catch (err) {
    console.error("Ошибка внесения порции рецепта:", err);
    showToast(`❌ ${err.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "💾 Добавить в дневник";
    }
  }
}

