"""
E2E (End-to-End) тесты веб-интерфейса MyFoodDiary с помощью Playwright.

Этот тест запускает настоящий браузер Chromium, открывает веб-страницу приложения,
кликает по всем кнопкам, меняет граммовки и проверяет реакцию интерфейса.

Запуск:
    .venv/bin/pytest test_frontend.py -v
или напрямую:
    .venv/bin/python test_frontend.py
"""

import os
import sys
import time
import threading
import urllib.request
import re
from pathlib import Path

import pytest
import uvicorn
from playwright.sync_api import sync_playwright, Page, expect

# Используем тестовую базу данных, чтобы не засорять основную
TEST_DB_PATH = Path("test_frontend_nutrition.db")
os.environ["DB_PATH"] = str(TEST_DB_PATH)

from server import app
import db

TEST_PORT = 8009
BASE_URL = f"http://127.0.0.1:{TEST_PORT}"


# =====================================================================
# Фикстура: автоматический запуск и остановка тестового веб-сервера
# =====================================================================
@pytest.fixture(scope="session", autouse=True)
def live_server():
    """Запускает FastAPI сервер в отдельном потоке перед тестами и останавливает после."""
    # Очищаем старую тестовую БД, если осталась
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()

    db.init_db(TEST_DB_PATH)

    config = uvicorn.Config(
        app=app,
        host="127.0.0.1",
        port=TEST_PORT,
        log_level="error"
    )
    server = uvicorn.Server(config)
    server_thread = threading.Thread(target=server.run, daemon=True)
    server_thread.start()

    # Ждем, пока сервер поднимется и начнет отвечать
    server_ready = False
    for _ in range(50):
        try:
            with urllib.request.urlopen(f"{BASE_URL}/api/health", timeout=1) as resp:
                if resp.status == 200:
                    server_ready = True
                    break
        except Exception:
            time.sleep(0.1)

    if not server_ready:
        raise RuntimeError("Не удалось запустить тестовый сервер FastAPI!")

    print(f"\n🚀 Тестовый сервер запущен на {BASE_URL}")

    yield BASE_URL

    # Завершение работы сервера и очистка
    server.should_exit = True
    server_thread.join(timeout=2)
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except Exception:
            pass


# =====================================================================
# ТЕСТЫ КНОПОК И ФУНКЦИОНАЛА
# =====================================================================

def test_01_date_navigation_buttons(page: Page):
    """
    Тест 1: Проверка кнопок навигации по датам (‹ Предыдущий день и › Следующий день).
    """
    page.goto(BASE_URL)

    date_label = page.locator("#dateLabel")
    # Ждем появления надписи "Сегодня..."
    expect(date_label).to_contain_text("Сегодня")
    initial_text = date_label.inner_text()

    # --- Кликаем на кнопку "‹ Предыдущий день" ---
    prev_btn = page.locator("#prevDayBtn")
    expect(prev_btn).to_be_visible()
    prev_btn.click()

    # Проверяем: текст изменился на "Вчера, ..."
    expect(date_label).to_contain_text("Вчера")

    # --- Кликаем на кнопку "› Следующий день" ---
    next_btn = page.locator("#nextDayBtn")
    expect(next_btn).to_be_visible()
    next_btn.click()

    # Проверяем: снова вернулись в "Сегодня"
    expect(date_label).to_have_text(initial_text)


def test_02_meal_category_tabs(page: Page):
    """
    Тест 2: Проверка кнопок выбора категории (🍳 Завтрак, 🍲 Обед, 🥗 Ужин, 🍎 Перекус).
    Важная деталь: кнопки категорий находятся внутри карточки блюда (#resultCard),
    поэтому сначала делаем карточку видимой (как в реальном сценарии после распознавания).
    """
    page.goto(BASE_URL)

    # Отображаем карточку результата, чтобы кнопки стали видимыми на экране
    page.evaluate("document.getElementById('resultCard').style.display = 'block'")

    tab_breakfast = page.locator('#resultCard .type-tab[data-type="breakfast"]')
    tab_lunch = page.locator('#resultCard .type-tab[data-type="lunch"]')
    tab_dinner = page.locator('#resultCard .type-tab[data-type="dinner"]')
    tab_snack = page.locator('#resultCard .type-tab[data-type="snack"]')

    # По умолчанию активен "Обед"
    expect(tab_lunch).to_have_class("type-tab active")

    # 1. Кликаем на "Завтрак"
    tab_breakfast.click()
    expect(tab_breakfast).to_have_class("type-tab active")
    expect(tab_lunch).not_to_have_class("active")

    # 2. Кликаем на "Ужин"
    tab_dinner.click()
    expect(tab_dinner).to_have_class("type-tab active")
    expect(tab_breakfast).not_to_have_class("active")

    # 3. Кликаем на "Перекус"
    tab_snack.click()
    expect(tab_snack).to_have_class("type-tab active")
    expect(tab_dinner).not_to_have_class("active")

    # 4. Возвращаемся на "Обед"
    tab_lunch.click()
    expect(tab_lunch).to_have_class("type-tab active")
    expect(tab_snack).not_to_have_class("active")


def test_03_action_buttons_visibility(page: Page):
    """
    Тест 3: Проверка наличия кнопок выбора фото (Камера и Галерея).
    """
    page.goto(BASE_URL)

    # Проверяем кнопки-лейблы
    camera_btn = page.locator('label[for="cameraInput"]')
    gallery_btn = page.locator('label[for="fileInput"]')

    expect(camera_btn).to_be_visible()
    expect(camera_btn).to_contain_text("Камера")

    expect(gallery_btn).to_be_visible()
    expect(gallery_btn).to_contain_text("Галерея")


def test_04_ingredient_weight_recalculation_and_cancel(page: Page):
    """
    Тест 4: Проверка карточки блюда, пересчета веса ингредиента и кнопки 'Отмена'.
    """
    page.goto(BASE_URL)

    # Имитируем, что ИИ распознал тестовое блюдо (вызываем функцию фронтенда)
    mock_meal = {
        "dish_name": "Тестовая паста с сыром",
        "comment": "Сытное итальянское блюдо",
        "items": [
            {
                "name": "Спагетти отварные",
                "weight_g": 150.0,
                "calories": 230.0,
                "protein": 8.0,
                "fat": 1.5,
                "carbs": 45.0
            }
        ],
        "total_weight_g": 150.0,
        "total_calories": 230.0,
        "total_protein": 8.0,
        "total_fat": 1.5,
        "total_carbs": 45.0
    }

    # Передаем объект в JavaScript состояние фронтенда
    page.evaluate("""(meal) => {
        state.analyzedMeal = meal;
        renderAnalysisResult(meal);
    }""", mock_meal)

    # 1. Проверяем, что карточка результата появилась
    result_card = page.locator("#resultCard")
    expect(result_card).to_be_visible()
    expect(page.locator("#dishTitle")).to_have_text("Тестовая паста с сыром")

    # 2. Проверяем пересчет: увеличиваем вес спагетти со 150г до 300г (в 2 раза)
    weight_input = page.locator(".weight-input").first
    expect(weight_input).to_have_value("150")

    # Вводим 300 и эмулируем событие change
    weight_input.fill("300")
    weight_input.dispatch_event("change")

    # Проверяем, что калории удвоились (230 * 2 = 460)
    card_total = page.locator("#cardTotalText")
    expect(card_total).to_contain_text("460 ккал")
    expect(card_total).to_contain_text("300г")

    # 3. Нажимаем кнопку "Отмена"
    cancel_btn = page.locator("#cancelMealBtn")
    cancel_btn.click()

    # Карточка должна скрыться, а зона загрузки фото снова стать видимой
    expect(result_card).not_to_be_visible()
    expect(page.locator("#dropZone")).to_be_visible()


def test_05_save_and_delete_workflow(page: Page):
    """
    Тест 5: Полный сквозной сценарий:
    Клик 'Сохранить в дневник' -> проверка появления в истории -> клик 'Удалить' (корзина).
    """
    page.goto(BASE_URL)

    # Создаем тестовое блюдо
    mock_meal = {
        "dish_name": "Тестовый протеиновый батончик",
        "comment": "Быстрый перекус",
        "items": [
            {
                "name": "Батончик шоколадный",
                "weight_g": 60.0,
                "calories": 210.0,
                "protein": 20.0,
                "fat": 7.0,
                "carbs": 15.0
            }
        ],
        "total_weight_g": 60.0,
        "total_calories": 210.0,
        "total_protein": 20.0,
        "total_fat": 7.0,
        "total_carbs": 15.0
    }

    # Отображаем карточку
    page.evaluate("""(meal) => {
        state.analyzedMeal = meal;
        renderAnalysisResult(meal);
    }""", mock_meal)

    # Выбираем категорию "Перекус"
    page.locator('#resultCard .type-tab[data-type="snack"]').click()

    # --- Кликаем кнопку "💾 Сохранить в дневник" ---
    save_btn = page.locator("#saveMealBtn")
    save_btn.click()

    # 1. Проверяем тост уведомление
    toast = page.locator("#toast")
    expect(toast).to_be_visible()
    expect(toast).to_contain_text("сохранен", ignore_case=True)

    # 2. Проверяем, что блюдо появилось в блоке "История за день"
    history_item = page.locator(".history-item").first
    expect(history_item).to_be_visible()
    expect(history_item).to_contain_text("Тестовый протеиновый батончик")
    expect(history_item).to_contain_text("210 ккал")

    # 3. Проверяем, что суточные метрики вверху обновились
    expect(page.locator("#sumCalories")).to_have_text("210")

    # Регистрируем обработчик диалога: когда браузер вызовет confirm("Удалить...?"),
    # тест автоматически нажмет "OK" (dialog.accept)
    page.once("dialog", lambda dialog: dialog.accept())

    # --- Кликаем кнопку удаления (корзина 🗑️) ---
    delete_btn = history_item.locator(".hist-del-btn")
    delete_btn.click()

    # 4. Проверяем, что карточка удалилась и вернулось пустое состояние
    expect(page.locator(".history-item")).to_have_count(0)
    expect(page.locator("#mealsHistoryList .empty-state")).to_be_visible()

    # Калории за день снова обнулились
    expect(page.locator("#sumCalories")).to_have_text("0")


def test_06_manual_meal_entry_workflow(page: Page):
    """
    Тест 6: Проверка сценария ручного ввода блюда без фото:
    Клик '✍️ Вручную' -> открытие модального окна -> заполнение формы ->
    сохранение -> проверка появления в истории и подсчета КБЖУ.
    """
    page.goto(BASE_URL)

    # 1. Открываем модальное окно ручного ввода
    open_btn = page.locator("#openManualMealBtn")
    expect(open_btn).to_be_visible()
    open_btn.click()

    modal = page.locator("#manualMealModal")
    expect(modal).to_be_visible()

    # 2. Выбираем категорию "Завтрак"
    page.locator('#manualMealTypeTabs .type-tab[data-type="breakfast"]').click()

    # 3. Заполняем поля формы
    page.locator("#manualDishName").fill("Овсянка с медом")
    page.locator("#manualDishWeight").fill("220")
    page.locator("#manualCalories").fill("265")
    page.locator("#manualProtein").fill("9.5")
    page.locator("#manualFat").fill("5.2")
    page.locator("#manualCarbs").fill("45.0")
    page.locator("#manualComment").fill("Домашний полезный завтрак")

    # 4. Нажимаем "Сохранить в дневник"
    page.locator("#manualSubmitBtn").click()

    # Модальное окно должно закрыться
    expect(modal).not_to_be_visible()

    # Тост уведомление
    toast = page.locator("#toast")
    expect(toast).to_be_visible()
    expect(toast).to_contain_text("сохранено", ignore_case=True)

    # 5. Проверяем появление в истории блюд
    history_item = page.locator(".history-item").first
    expect(history_item).to_be_visible()
    expect(history_item).to_contain_text("Овсянка с медом")
    expect(history_item).to_contain_text("265 ккал")
    expect(history_item).to_contain_text("220г")

    # 6. Проверяем обновление счетчиков
    expect(page.locator("#sumCalories")).to_have_text("265")
    expect(page.locator("#sumProtein")).to_have_text("9.5")

    # Удаляем созданную запись для чистоты
    page.once("dialog", lambda dialog: dialog.accept())
    history_item.locator(".hist-del-btn").click()
    expect(page.locator(".history-item")).to_have_count(0)


def test_07_ai_nutrition_estimate_button(page: Page):
    """
    Тест 7: Проверка кнопки '✨ Рассчитать через ИИ' в модальном окне ручного ввода.
    При вводе 'хлеб зерновой 30г' форма должна автоматически заполниться рассчитанными КБЖУ.
    """
    page.goto(BASE_URL)

    # Мокаем вызов /api/estimate-nutrition на уровне window.fetch для надежности UI-теста
    page.evaluate("""() => {
        const origFetch = window.fetch;
        window.fetch = async (url, options) => {
            if (typeof url === 'string' && url.includes('/api/estimate-nutrition')) {
                return new Response(JSON.stringify({
                    name: 'Зерновой хлеб',
                    weight_g: 30.0,
                    calories: 75.0,
                    protein: 3.0,
                    fat: 1.0,
                    carbs: 14.0,
                    comment: 'Сложные углеводы'
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            return origFetch(url, options);
        };
    }""")

    # 1. Открываем модальное окно
    page.locator("#openManualMealBtn").click()
    expect(page.locator("#manualMealModal")).to_be_visible()

    # 2. Вводим название продукта
    dish_input = page.locator("#manualDishName")
    dish_input.fill("хлеб зерновой 30г")

    # 3. Нажимаем кнопку "✨ Рассчитать через ИИ"
    ai_btn = page.locator("#manualAiEstimateBtn")
    expect(ai_btn).to_be_visible()
    ai_btn.click()

    # 4. Проверяем автозаполнение полей формы
    expect(dish_input).to_have_value("Зерновой хлеб")
    expect(page.locator("#manualDishWeight")).to_have_value("30")
    expect(page.locator("#manualCalories")).to_have_value("75")
    expect(page.locator("#manualProtein")).to_have_value("3.0")
    expect(page.locator("#manualFat")).to_have_value("1.0")
    expect(page.locator("#manualCarbs")).to_have_value("14.0")
    expect(page.locator("#manualComment")).to_have_value("Сложные углеводы")

    # 5. Закрываем модальное окно
    page.locator("#cancelManualBtn").click()
    expect(page.locator("#manualMealModal")).not_to_be_visible()


def test_08_barcode_lookup_workflow(page: Page):
    """
    Тест 8: Проверка поиска продукта по штрихкоду (Open Food Facts).
    При вводе штрихкода форма должна заполниться наименованием и КБЖУ,
    а при последующем изменении веса КБЖУ должно динамически пересчитываться.
    """
    page.goto(BASE_URL)

    # Мокаем вызов /api/barcode/5449000000996 через window.fetch
    page.evaluate("""() => {
        const origFetch = window.fetch;
        window.fetch = async (url, options) => {
            if (typeof url === 'string' && url.includes('/api/barcode/5449000000996')) {
                return new Response(JSON.stringify({
                    barcode: '5449000000996',
                    name: 'Coca-Cola Original',
                    brand: 'Coca-Cola',
                    weight_g: 250.0,
                    calories: 105.0,
                    protein: 0.0,
                    fat: 0.0,
                    carbs: 26.5,
                    calories_100g: 42.0,
                    protein_100g: 0.0,
                    fat_100g: 0.0,
                    carbs_100g: 10.6,
                    image_url: ''
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            return origFetch(url, options);
        };
    }""")

    # 1. Открываем окно ручного ввода
    page.locator("#openManualMealBtn").click()
    expect(page.locator("#manualMealModal")).to_be_visible()

    # 2. Нажимаем кнопку "📦 Штрихкод"
    page.locator("#manualBarcodeBtn").click()
    expect(page.locator("#barcodeModal")).to_be_visible()

    # 3. Вводим штрихкод и нажимаем "Найти"
    page.locator("#barcodeInput").fill("5449000000996")
    page.locator("#barcodeLookupSubmitBtn").click()

    # 4. Проверяем, что окно штрихкода закрылось, а форма ручного ввода заполнилась
    expect(page.locator("#barcodeModal")).not_to_be_visible()
    expect(page.locator("#manualDishName")).to_have_value("Coca-Cola Original (Coca-Cola)")
    expect(page.locator("#manualDishWeight")).to_have_value("250")
    expect(page.locator("#manualCalories")).to_have_value("105")
    expect(page.locator("#manualCarbs")).to_have_value("26.5")

    # 5. Проверяем динамический пересчет КБЖУ при изменении веса (например, изменили с 250г на 500г)
    page.locator("#manualDishWeight").fill("500")
    expect(page.locator("#manualCalories")).to_have_value("210")
    expect(page.locator("#manualCarbs")).to_have_value("53.0")

    # 6. Закрываем окно
    page.locator("#cancelManualBtn").click()
    expect(page.locator("#manualMealModal")).not_to_be_visible()


def test_09_recipes_workflow(page: Page):
    """
    Тест 9: Проверка работы конструктора рецептов (Шаг 3).
    - Открытие окна "Мои рецепты";
    - Открытие конструктора и добавление ингредиентов с расчетом уварки;
    - Сохранение рецепта в базу данных;
    - Внесение взвешенной порции рецепта в дневник питания.
    """
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")

    # 1. Открываем окно рецептов
    page.locator("#openRecipesBtn").click()
    expect(page.locator("#recipesListModal")).to_be_visible()

    # 2. Нажимаем кнопку создания рецепта
    page.locator("#openNewRecipeEditorBtn").click()
    expect(page.locator("#recipeEditorModal")).to_be_visible()

    # 3. Заполняем название рецепта
    page.locator("#recipeEditorTitle").fill("Творожная запеканка с изюмом")
    page.locator("#recipeEditorDesc").fill("Фирменный домашний рецепт")

    # 4. Добавляем 2 ингредиента через evaluate в состояние конструктора
    page.evaluate("""() => {
        state.editingRecipeItems = [
            { name: 'Творог 5%', weight_g: 400, calories: 480, protein: 64.0, fat: 20.0, carbs: 12.0 },
            { name: 'Яйцо куриное С0', weight_g: 100, calories: 157, protein: 12.7, fat: 11.5, carbs: 0.7 }
        ];
        renderRecipeEditorItems();
    }""")

    # 5. Проверяем сырой вес (500г) и калории (637 ккал)
    expect(page.locator("#recipeRawWeightSum")).to_have_text("500")
    expect(page.locator("#recipeRawCaloriesSum")).to_have_text("637")

    # 6. Вводим вес готового блюда с учетом уварки (450г)
    page.locator("#recipeEditorCookedWeight").fill("450")
    page.locator("#recipeEditorCookedWeight").dispatch_event("input")

    # 637 * 100 / 450 = 141.55 => 142 ккал на 100г
    expect(page.locator("#rec100Cal")).to_have_text("142")

    # 7. Сохраняем рецепт
    page.locator("#saveRecipeSubmitBtn").click()

    # Окно конструктора закрывается, в списке рецептов появляется созданный рецепт
    expect(page.locator("#recipeEditorModal")).not_to_be_visible()
    expect(page.locator("#recipesListModal")).to_be_visible()

    recipe_card = page.locator("#recipesListContainer .recipe-card").first
    expect(recipe_card).to_be_visible()
    expect(recipe_card.locator(".recipe-card-title")).to_contain_text("Творожная запеканка")

    # 8. Нажимаем "➕ Внести в дневник"
    recipe_card.locator(".btn-log-recipe").click()
    expect(page.locator("#logRecipeModal")).to_be_visible()

    # Задаем вес порции 200г (141.56 * 2 = 283 ккал)
    page.locator("#logRecipeWeightInput").fill("200")
    page.locator("#logRecipeWeightInput").dispatch_event("input")
    expect(page.locator("#logPortionCal")).to_have_text("283")

    # 9. Подтверждаем добавление порции в дневник
    page.locator("#confirmLogRecipeBtn").click()

    # Модальные окна закрываются
    expect(page.locator("#logRecipeModal")).not_to_be_visible()
    expect(page.locator("#recipesListModal")).not_to_be_visible()

    # 10. Проверяем появление записи в дневнике питания
    expect(page.locator("#mealsHistoryList")).to_contain_text("Творожная запеканка с изюмом")
    expect(page.locator("#mealsHistoryList")).to_contain_text("200г")


def test_10_manual_recipes_shortcut_workflow(page: Page):
    """
    Тест 10: Проверка перехода в 'Ваши рецепты' из окна ручного ввода:
    Клик '✍️ Вручную' -> кнопка '📖 Ваши рецепты' -> закрытие окна ввода и открытие списка рецептов.
    """
    page.goto(BASE_URL)

    # 1. Открываем модальное окно ручного ввода
    open_btn = page.locator("#openManualMealBtn")
    expect(open_btn).to_be_visible()
    open_btn.click()

    manual_modal = page.locator("#manualMealModal")
    expect(manual_modal).to_be_visible()

    # 2. Проверяем наличие кнопки "Ваши рецепты"
    shortcut_btn = page.locator("#manualRecipesShortcutBtn")
    expect(shortcut_btn).to_be_visible()

    # 3. Нажимаем кнопку "Ваши рецепты"
    shortcut_btn.click()

    # Окно ручного ввода закрывается, окно рецептов открывается
    expect(manual_modal).not_to_be_visible()
    recipes_modal = page.locator("#recipesListModal")
    expect(recipes_modal).to_be_visible()

    # Закрываем окно рецептов
    page.locator("#closeRecipesListModalBtn").click()
    expect(recipes_modal).not_to_be_visible()


def test_11_product_autocomplete_workflow(page: Page):
    """
    Тест 11: Проверка живых подсказок (автокомплита) в форме ручного ввода:
    1. Создаем тестовый продукт в БД.
    2. Открываем модальное окно ручного ввода.
    3. Вводим 'маасдам' -> появляется выпадающий список подсказок.
    4. Кликаем по подсказке -> название и КБЖУ заполняются автоматически.
    """
    import db
    db.upsert_saved_product(
        name="Сыр Маасдам",
        brand="President",
        calories_100g=360.0,
        protein_100g=26.0,
        fat_100g=28.0,
        carbs_100g=0.1,
    )

    page.goto(BASE_URL)

    # 1. Открываем форму ручного ввода
    open_btn = page.locator("#openManualMealBtn")
    expect(open_btn).to_be_visible()
    open_btn.click()

    manual_modal = page.locator("#manualMealModal")
    expect(manual_modal).to_be_visible()

    # 2. Вводим 'маасдам' в поле названия
    dish_input = page.locator("#manualDishName")
    dish_input.fill("маасдам")
    dish_input.dispatch_event("input")

    # 3. Проверяем появление выпадающего списка подсказок
    suggestions = page.locator("#manualDishSuggestions")
    expect(suggestions).to_be_visible(timeout=3000)

    # 4. Проверяем наличие элемента подсказки
    item = page.locator(".suggestion-item").first
    expect(item).to_contain_text("Сыр Маасдам")
    expect(item).to_contain_text("360 ккал")

    # 5. Кликаем по подсказке
    item.click()

    # Подсказки должны скрыться, а поля заполниться
    expect(suggestions).not_to_be_visible()
    expect(dish_input).to_have_value("Сыр Маасдам (President)")
    expect(page.locator("#manualCalories")).to_have_value("360")
    expect(page.locator("#manualProtein")).to_have_value("26.0")

    # Закрываем модальное окно
    page.locator("#closeManualModalBtn").click()
    expect(manual_modal).not_to_be_visible()


def test_12_recipe_ingredient_weight_and_pieces_editing(page: Page):
    """
    Тест 12: Интерактивное редактирование веса и штучности ингредиента в конструкторе рецептов.
    - Открытие конструктора рецептов;
    - Добавление ингредиента;
    - Клик по строке ингредиента и открытие recipeIngredientModal;
    - Использование степпера +50г и пересчет КБЖУ в граммовом режиме;
    - Переключение в режим штук (pieces), изменение количества (2 шт x 60г = 120г);
    - Сохранение ингредиента и автоматическое обновление сумм сырого веса и калорий.
    """
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")

    # 1. Открываем окно рецептов и конструктор
    page.locator("#openRecipesBtn").click()
    expect(page.locator("#recipesListModal")).to_be_visible()

    page.locator("#openNewRecipeEditorBtn").click()
    expect(page.locator("#recipeEditorModal")).to_be_visible()

    # Проверяем пошаговое меню добавления ингредиента ("+ Добавить ингредиент")
    add_options_btn = page.locator("#openRecipeAddOptionsBtn")
    options_panel = page.locator("#recipeAddOptionsPanel")
    expect(add_options_btn).to_be_visible()
    expect(options_panel).not_to_be_visible()

    add_options_btn.click()
    expect(options_panel).to_be_visible()
    expect(page.locator("#recipeAddAiBtn")).to_be_visible()
    expect(page.locator("#recipeAddBarcodeBtn")).to_be_visible()
    expect(page.locator("#recipeAddManualBtn")).to_be_visible()

    page.locator("#recipeAddManualBtn").click()
    expect(options_panel).not_to_be_visible()
    expect(page.locator("#recipeIngredientModal")).to_be_visible()
    page.locator("#closeRecipeIngModalBtn").click()
    expect(page.locator("#recipeIngredientModal")).not_to_be_visible()

    # 2. Добавляем ингредиент через evaluate
    page.evaluate("""() => {
        state.editingRecipeItems = [
            { name: 'Пшеничная мука', weight_g: 100, calories: 340, protein: 10.0, fat: 1.0, carbs: 70.0 }
        ];
        renderRecipeEditorItems();
    }""")

    expect(page.locator("#recipeRawWeightSum")).to_have_text("100")
    expect(page.locator("#recipeRawCaloriesSum")).to_have_text("340")

    # 3. Кликаем по ингредиенту для открытия модального окна настройки
    ing_row = page.locator("#recipeEditorItemsList .recipe-item-row").first
    ing_row.click()

    modal = page.locator("#recipeIngredientModal")
    expect(modal).to_be_visible()
    expect(page.locator("#recipeIngName")).to_have_value("Пшеничная мука")
    expect(page.locator("#recipeIngWeight")).to_have_value("100")

    # 4. Проверяем работу степпера +50г
    page.locator("#recipeIngGramsSection button:has-text('+50г')").click()
    expect(page.locator("#recipeIngWeight")).to_have_value("150")
    expect(page.locator("#recipeIngCal")).to_have_text("510")

    # 5. Переключаемся в режим штук (pieces)
    page.locator("#recipeIngModePiecesBtn").click()
    expect(page.locator("#recipeIngPiecesSection")).to_be_visible()

    # Задаем 2 шт по 60г = 120г
    page.locator("#recipeIngPieces").fill("2")
    page.locator("#recipeIngPieces").dispatch_event("input")
    page.locator("#recipeIngUnitWeight").fill("60")
    page.locator("#recipeIngUnitWeight").dispatch_event("input")

    expect(page.locator("#recipeIngWeight")).to_have_value("120")
    # 340 * 1.2 = 408 ккал
    expect(page.locator("#recipeIngCal")).to_have_text("408")

    # 6. Сохраняем обновленный ингредиент
    page.locator("#saveRecipeIngBtn").click()
    expect(modal).not_to_be_visible()

    # 7. Проверяем, что в конструкторе рецепта суммы сырого веса и калорий обновились
    expect(page.locator("#recipeRawWeightSum")).to_have_text("120")
    expect(page.locator("#recipeRawCaloriesSum")).to_have_text("408")

    # Закрываем конструктор и окно рецептов
    page.locator("#closeRecipeEditorBtn").click()
    expect(page.locator("#recipeEditorModal")).not_to_be_visible()
    page.locator("#closeRecipesListModalBtn").click()
    expect(page.locator("#recipesListModal")).not_to_be_visible()


def test_13_workout_logging_workflow(page: Page):
    """
    Тест 13: Добавление, редактирование и удаление тренировки в веб-интерфейсе:
    Клик '+ Внести тренировку' -> выбор эллипса -> ввод 45 мин и 350 ккал ->
    сохранение -> редактирование (силовая, 60 мин, 410 ккал) -> проверка карточки -> удаление.
    """
    page.goto(BASE_URL)

    # 1. Открываем модальное окно тренировки
    page.locator("#openAddWorkoutBtn").click()
    workout_modal = page.locator("#workoutModal")
    expect(workout_modal).to_be_visible()

    # 2. Выбираем вид активности 'elliptical'
    page.locator("#workoutTypeTabs .workout-tab[data-type='elliptical']").click()
    expect(page.locator("#workoutTypeTabs .workout-tab[data-type='elliptical']")).to_have_class(re.compile(r"active"))

    # 3. Заполняем длительность и калории
    page.locator("#workoutDurationInput").fill("45")
    page.locator("#workoutCaloriesInput").fill("350")
    page.locator("#workoutTitleInput").fill("Интервальный эллипс")

    # 4. Сохраняем
    page.locator("#saveWorkoutBtn").click()
    expect(workout_modal).not_to_be_visible()

    # 5. Проверяем, что тренировка появилась в списке
    workout_item = page.locator("#workoutsList .workout-item")
    expect(workout_item).to_be_visible()
    expect(workout_item).to_contain_text("Интервальный эллипс")
    expect(workout_item).to_contain_text("45 мин")
    expect(workout_item).to_contain_text("350 ккал")

    # Проверяем бейдж
    badge = page.locator("#workoutsSummaryBadge")
    expect(badge).to_be_visible()
    expect(badge).to_contain_text("45 мин • 350 ккал")

    # 6. Редактируем тренировку через кнопку карандаша
    workout_item.locator(".btn-edit-workout").click()
    expect(workout_modal).to_be_visible()
    expect(page.locator("#workoutModalTitle")).to_contain_text("Редактировать тренировку")
    expect(page.locator("#workoutDurationInput")).to_have_value("45")

    page.locator("#workoutTypeTabs .workout-tab[data-type='gym']").click()
    page.locator("#workoutDurationInput").fill("60")
    page.locator("#workoutCaloriesInput").fill("410")
    page.locator("#workoutTitleInput").fill("Силовая тренировка")
    page.locator("#saveWorkoutBtn").click()
    expect(workout_modal).not_to_be_visible()

    # Проверяем обновленную карточку и бейдж
    expect(workout_item).to_contain_text("Силовая тренировка")
    expect(workout_item).to_contain_text("60 мин")
    expect(workout_item).to_contain_text("410 ккал")
    expect(badge).to_contain_text("60 мин • 410 ккал")

    # 7. Удаляем тренировку через диалог подтверждения
    page.once("dialog", lambda d: d.accept())
    workout_item.locator(".btn-delete-workout").click()

    # Проверяем, что тренировка удалена
    expect(page.locator("#workoutsList")).to_contain_text("Тренировок в этот день пока нет")


def test_14_nested_recipe_as_ingredient_workflow(page: Page):
    """
    Тест 14: Использование сохраненного рецепта как ингредиента-заготовки (например, тесто для пиццы):
    - Создаем базовый рецепт "Тесто домашнее" (выход 600г, 250 ккал/100г -> 1500 ккал);
    - Открываем конструктор нового рецепта ("Пицца домашняя");
    - В меню "+ Добавить ингредиент" нажимаем "Из моих рецептов";
    - Выбираем "Тесто домашнее", корректируем вес с 600г на 300г (проверяем пересчет 750 ккал);
    - Сохраняем ингредиент в рецепт и убеждаемся, что суммарный сырой вес и калории обновились.
    """
    page.goto(BASE_URL)
    page.wait_for_load_state("networkidle")

    # 1. Создаем базовый рецепт-заготовку через API прямо из контекста страницы
    dough_id = page.evaluate("""async () => {
        const res = await fetch('/api/recipes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: 'Тесто домашнее',
                description: 'Дрожжевое тесто для пиццы',
                cooked_weight_g: 600,
                items: [
                    { name: 'Мука + вода + масло', weight_g: 600, calories: 1500, protein: 48.0, fat: 18.0, carbs: 288.0 }
                ]
            })
        });
        const data = await res.json();
        return data.id;
    }""")
    assert dough_id and dough_id > 0

    try:
        # 2. Открываем "Мои рецепты" и конструктор нового рецепта
        page.locator("#openRecipesBtn").click()
        expect(page.locator("#recipesListModal")).to_be_visible()

        page.locator("#openNewRecipeEditorBtn").click()
        expect(page.locator("#recipeEditorModal")).to_be_visible()

        # 3. Открываем "+ Добавить ингредиент" -> "Из моих рецептов"
        page.locator("#openRecipeAddOptionsBtn").click()
        expect(page.locator("#recipeAddOptionsPanel")).to_be_visible()
        expect(page.locator("#recipeAddFromRecipeBtn")).to_be_visible()

        page.locator("#recipeAddFromRecipeBtn").click()
        picker_modal = page.locator("#recipePickerForIngredientModal")
        expect(picker_modal).to_be_visible()

        # 4. Ищем и выбираем "Тесто домашнее"
        page.locator("#recipeIngPickerSearch").fill("Тесто")
        dough_btn = page.locator("#recipeIngPickerList .recipe-picker-row:has-text('Тесто домашнее')").first
        expect(dough_btn).to_be_visible()
        dough_btn.click()

        # 5. Проверяем, что открылось окно настройки ингредиента с полным выходом (600г, 1500 ккал)
        expect(picker_modal).not_to_be_visible()
        ing_modal = page.locator("#recipeIngredientModal")
        expect(ing_modal).to_be_visible()
        expect(page.locator("#recipeIngName")).to_have_value("Тесто домашнее")
        expect(page.locator("#recipeIngWeight")).to_have_value("600")
        expect(page.locator("#recipeIngCal")).to_have_text("1500")

        # 6. Указываем нужный вес для одной пиццы (300г -> ровно половина = 750 ккал)
        page.locator("#recipeIngWeight").fill("300")
        page.locator("#recipeIngWeight").dispatch_event("input")
        expect(page.locator("#recipeIngCal")).to_have_text("750")

        page.locator("#saveRecipeIngBtn").click()
        expect(ing_modal).not_to_be_visible()

        # 7. Проверяем добавление в список ингредиентов рецепта
        expect(page.locator("#recipeEditorItemsList")).to_contain_text("Тесто домашнее")
        expect(page.locator("#recipeRawWeightSum")).to_have_text("300")
        expect(page.locator("#recipeRawCaloriesSum")).to_have_text("750")

        page.locator("#closeRecipeEditorBtn").click()
        page.locator("#closeRecipesListModalBtn").click()
    finally:
        page.evaluate(f"() => fetch('/api/recipes/{dough_id}', {{ method: 'DELETE' }})")


# =====================================================================
# Возможность прямого запуска через: python test_frontend.py
# =====================================================================

if __name__ == "__main__":
    print("🚀 Запуск E2E тестов веб-интерфейса MyFoodDiary через Playwright...")
    # Передаем аргументы в pytest для красивого вывода
    exit_code = pytest.main([
        "-v",
        "-s",
        __file__,
        "--browser", "chromium",
    ])
    sys.exit(exit_code)
