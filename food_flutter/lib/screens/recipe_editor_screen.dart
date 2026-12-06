import 'package:flutter/material.dart';
import '../models/meal_models.dart';
import '../services/api_service.dart';
import '../widgets/barcode_scanner_dialog.dart';
import '../widgets/recipe_ingredient_edit_sheet.dart';
import '../theme/app_colors.dart';
import '../widgets/app_screen_background.dart';

class RecipeEditorScreen extends StatefulWidget {
  final ApiService apiService;
  final RecipeRecord? initialRecipe;

  const RecipeEditorScreen({
    super.key,
    required this.apiService,
    this.initialRecipe,
  });

  @override
  State<RecipeEditorScreen> createState() => _RecipeEditorScreenState();
}

class _RecipeEditorScreenState extends State<RecipeEditorScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _titleController;
  late final TextEditingController _descController;
  late final TextEditingController _cookedWeightController;

  late List<RecipeIngredientItem> _items;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    final r = widget.initialRecipe;
    _titleController = TextEditingController(text: r?.title ?? '');
    _descController = TextEditingController(text: r?.description ?? '');
    _cookedWeightController = TextEditingController(
      text: r?.cookedWeightG != null ? r!.cookedWeightG!.toStringAsFixed(0) : '',
    );
    _items = r != null ? List<RecipeIngredientItem>.from(r.items) : [];

    _cookedWeightController.addListener(() {
      setState(() {});
    });
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descController.dispose();
    _cookedWeightController.dispose();
    super.dispose();
  }

  double get _rawWeight => _items.fold(0.0, (sum, it) => sum + it.weightG);
  double get _rawCalories => _items.fold(0.0, (sum, it) => sum + it.calories);
  double get _rawProtein => _items.fold(0.0, (sum, it) => sum + it.protein);
  double get _rawFat => _items.fold(0.0, (sum, it) => sum + it.fat);
  double get _rawCarbs => _items.fold(0.0, (sum, it) => sum + it.carbs);

  double get _finalCookedWeight {
    final parsed = double.tryParse(_cookedWeightController.text.trim());
    if (parsed != null && parsed > 0) return parsed;
    return _rawWeight;
  }

  double get _cal100g {
    if (_finalCookedWeight <= 0) return 0.0;
    return _rawCalories * (100.0 / _finalCookedWeight);
  }

  double get _pro100g {
    if (_finalCookedWeight <= 0) return 0.0;
    return _rawProtein * (100.0 / _finalCookedWeight);
  }

  double get _fat100g {
    if (_finalCookedWeight <= 0) return 0.0;
    return _rawFat * (100.0 / _finalCookedWeight);
  }

  double get _carb100g {
    if (_finalCookedWeight <= 0) return 0.0;
    return _rawCarbs * (100.0 / _finalCookedWeight);
  }

  // --- Редактирование существующего ингредиента ---
  Future<void> _editIngredient(int index) async {
    final item = _items[index];
    final updated = await RecipeIngredientEditSheet.show(
      context,
      initialItem: item,
      isNew: false,
      onDelete: () {
        setState(() {
          _items.removeAt(index);
        });
      },
    );
    if (updated != null && mounted) {
      setState(() {
        _items[index] = updated;
      });
    }
  }

  // --- Добавление ингредиента по штрихкоду ---
  Future<void> _addViaBarcode() async {
    final barcode = await showDialog<String>(
      context: context,
      builder: (_) => const BarcodeScannerDialog(),
    );
    if (barcode == null || barcode.isEmpty || !mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('🔍 Поиск товара в базе...'), duration: Duration(seconds: 1)),
    );

    try {
      final product = await widget.apiService.lookupBarcode(barcode);
      if (!mounted) return;

      final initialItem = RecipeIngredientItem(
        name: product.fullName,
        weightG: product.weightG > 0 ? product.weightG : 100.0,
        calories: double.parse(product.calories100g.toStringAsFixed(1)),
        protein: double.parse(product.protein100g.toStringAsFixed(1)),
        fat: double.parse(product.fat100g.toStringAsFixed(1)),
        carbs: double.parse(product.carbs100g.toStringAsFixed(1)),
      );

      final confirmed = await RecipeIngredientEditSheet.show(
        context,
        initialItem: initialItem,
        isNew: true,
      );

      if (confirmed != null && mounted) {
        setState(() {
          _items.add(confirmed);
        });
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ $e'), backgroundColor: Colors.redAccent),
      );
    }
  }

  // --- Добавление ингредиента через ИИ ---
  Future<void> _addViaAi() async {
    final queryController = TextEditingController();
    final query = await showDialog<String>(
      context: context,
      builder: (ctx) {
        final isDark = Theme.of(ctx).brightness == Brightness.dark;
        final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
        final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

        return AlertDialog(
          backgroundColor: isDark ? AppColors.darkCard : AppColors.lightCard,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: isDark ? AppColors.darkBorder : AppColors.lightBorder),
          ),
          title: Row(
            children: [
              Icon(Icons.auto_awesome, color: AppColors.primary, size: 22),
              const SizedBox(width: 8),
              Text(
                'ИИ-расчет ингредиента',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: textPrimary),
              ),
            ],
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Введите название и вес ингредиента, нейросеть определит КБЖУ:',
                style: TextStyle(fontSize: 13, color: textSecondary),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: queryController,
                autofocus: true,
                style: TextStyle(color: textPrimary),
                decoration: const InputDecoration(
                  hintText: 'например: Куриное филе 350г или 2 яйца',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text('Отмена', style: TextStyle(color: textSecondary)),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(ctx, queryController.text.trim()),
              child: const Text('Рассчитать'),
            ),
          ],
        );
      },
    );

    if (query == null || query.isEmpty || !mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('✨ ИИ рассчитывает КБЖУ...'), duration: Duration(seconds: 2)),
    );

    try {
      final res = await widget.apiService.estimateNutrition(query);
      if (!mounted) return;

      final initialItem = RecipeIngredientItem(
        name: res.name.isNotEmpty ? res.name : query,
        weightG: res.weightG,
        calories: res.calories,
        protein: res.protein,
        fat: res.fat,
        carbs: res.carbs,
      );

      // Открываем модальное окно для проверки и настройки веса/штучности
      final confirmed = await RecipeIngredientEditSheet.show(
        context,
        initialItem: initialItem,
        isNew: true,
      );

      if (confirmed != null && mounted) {
        setState(() {
          _items.add(confirmed);
        });
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ $e'), backgroundColor: Colors.redAccent),
      );
    }
  }

  // --- Ручное добавление ингредиента ---
  Future<void> _addManual() async {
    final initialItem = RecipeIngredientItem(
      name: '',
      weightG: 100.0,
      calories: 50.0,
      protein: 1.0,
      fat: 0.2,
      carbs: 10.0,
    );

    final result = await RecipeIngredientEditSheet.show(
      context,
      initialItem: initialItem,
      isNew: true,
    );

    if (result != null && mounted) {
      setState(() {
        _items.add(result);
      });
    }
  }

  // --- Добавление сохраненного рецепта-заготовки как ингредиента ---
  Future<void> _addFromRecipe() async {
    final chosen = await showModalBottomSheet<RecipeRecord>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => _RecipeIngredientPickerSheet(
        apiService: widget.apiService,
        excludeRecipeId: widget.initialRecipe?.id,
      ),
    );

    if (chosen == null || !mounted) return;

    final double defaultWeight =
        (chosen.cookedWeightG != null && chosen.cookedWeightG! > 0)
            ? chosen.cookedWeightG!
            : (chosen.totalRawWeightG > 0 ? chosen.totalRawWeightG : 100.0);
    final double factor = defaultWeight / 100.0;

    final initialItem = RecipeIngredientItem(
      name: chosen.title,
      weightG: defaultWeight,
      calories: chosen.calories100g * factor,
      protein: chosen.protein100g * factor,
      fat: chosen.fat100g * factor,
      carbs: chosen.carbs100g * factor,
    );

    final confirmed = await RecipeIngredientEditSheet.show(
      context,
      initialItem: initialItem,
      isNew: true,
    );

    if (confirmed != null && mounted) {
      setState(() {
        _items.add(confirmed);
      });
    }
  }

  // --- Шторка выбора способа добавления ингредиента ---
  Future<void> _showAddIngredientSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) {
        final isDark = Theme.of(ctx).brightness == Brightness.dark;
        final cardBg = isDark ? AppColors.darkCard : AppColors.lightCard;
        final cardBorder = isDark ? AppColors.darkBorder : AppColors.lightBorder;
        final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
        final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

        return SafeArea(
          child: Container(
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              border: Border.all(color: cardBorder),
            ),
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: textSecondary.withOpacity(0.35),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Добавить ингредиент',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Выберите способ добавления продукта в рецепт',
                  style: TextStyle(fontSize: 13, color: textSecondary),
                ),
                const SizedBox(height: 16),
                _AddMethodTile(
                  icon: Icons.auto_awesome,
                  title: 'Через ИИ-расчет',
                  subtitle: 'Например: «куриное филе 350г» или «2 яйца»',
                  accentColor: AppColors.primary,
                  onTap: () {
                    Navigator.pop(ctx);
                    _addViaAi();
                  },
                ),
                const SizedBox(height: 10),
                _AddMethodTile(
                  icon: Icons.qr_code_scanner,
                  title: 'По штрихкоду',
                  subtitle: 'Отсканировать штрихкод с упаковки продукта',
                  accentColor: AppColors.macroProtein,
                  onTap: () {
                    Navigator.pop(ctx);
                    _addViaBarcode();
                  },
                ),
                const SizedBox(height: 10),
                _AddMethodTile(
                  icon: Icons.add_circle_outline,
                  title: 'Вручную',
                  subtitle: 'Ввести название, вес или штуки самостоятельно',
                  accentColor: AppColors.macroCarb,
                  onTap: () {
                    Navigator.pop(ctx);
                    _addManual();
                  },
                ),
                const SizedBox(height: 10),
                _AddMethodTile(
                  icon: Icons.menu_book_rounded,
                  title: 'Из моих рецептов',
                  subtitle: 'Добавить готовую заготовку: тесто, соус, начинку',
                  accentColor: AppColors.macroFat,
                  onTap: () {
                    Navigator.pop(ctx);
                    _addFromRecipe();
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildAddIngredientButton(bool isDark) {
    final primary = AppColors.primary;
    return Material(
      color: primary.withOpacity(isDark ? 0.12 : 0.06),
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: _showAddIngredientSheet,
        borderRadius: BorderRadius.circular(14),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: primary.withOpacity(0.5),
              width: 1.5,
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.add_circle_outline_rounded, color: primary, size: 20),
              const SizedBox(width: 8),
              Text(
                'Добавить ингредиент',
                style: TextStyle(
                  color: primary,
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // --- Сохранение рецепта ---
  Future<void> _saveRecipe() async {
    if (!_formKey.currentState!.validate()) return;
    if (_items.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('⚠️ Добавьте хотя бы один ингредиент!'),
          backgroundColor: Colors.orange,
        ),
      );
      return;
    }

    setState(() => _isSaving = true);

    try {
      final title = _titleController.text.trim();
      final desc = _descController.text.trim().isNotEmpty ? _descController.text.trim() : null;
      final cookedVal = double.tryParse(_cookedWeightController.text.trim());
      final cookedG = (cookedVal != null && cookedVal > 0) ? cookedVal : null;

      if (widget.initialRecipe != null) {
        await widget.apiService.updateRecipe(
          id: widget.initialRecipe!.id,
          title: title,
          description: desc,
          cookedWeightG: cookedG,
          items: _items,
        );
      } else {
        await widget.apiService.createRecipe(
          title: title,
          description: desc,
          cookedWeightG: cookedG,
          items: _items,
        );
      }

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('💾 Рецепт успешно сохранен!'),
          backgroundColor: Color(0xFF10B981),
        ),
      );
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ $e'), backgroundColor: Colors.redAccent),
      );
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isEditing = widget.initialRecipe != null;
    final cardBg = isDark ? AppColors.darkCard : AppColors.lightCard;
    final cardBorder = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    return Scaffold(
      backgroundColor: isDark ? Colors.transparent : AppColors.lightScaffold,
      appBar: AppBar(
        title: Text(isEditing ? 'Редактирование рецепта' : 'Конструктор рецепта'),
        actions: [
          IconButton(
            icon: _isSaving
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                : Icon(Icons.check, color: AppColors.primary),
            onPressed: _isSaving ? null : _saveRecipe,
            tooltip: 'Сохранить рецепт',
          ),
        ],
      ),
      body: AppScreenBackground(
        child: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Название блюда
            TextFormField(
              controller: _titleController,
              style: TextStyle(color: textPrimary, fontSize: 15),
              decoration: const InputDecoration(
                labelText: 'Название блюда / рецепта *',
                hintText: 'например: Борщ домашний или Сырники',
              ),
              validator: (v) => (v == null || v.trim().isEmpty) ? 'Введите название' : null,
            ),
            const SizedBox(height: 12),

            // Описание / Заметка
            TextFormField(
              controller: _descController,
              style: TextStyle(color: textPrimary, fontSize: 14),
              decoration: const InputDecoration(
                labelText: 'Заметка (необязательно)',
                hintText: 'например: Варить 1 час на медленном огне',
              ),
            ),
            const SizedBox(height: 20),

            // Заголовок секции ингредиентов
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Сырые ингредиенты *',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: textPrimary,
                    ),
                  ),
                ),
                if (_items.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: isDark
                          ? AppColors.primary.withOpacity(0.18)
                          : AppColors.primaryLight,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '${_items.length} шт.',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isDark ? AppColors.sapphire400 : AppColors.primaryDark,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),

            // Список добавленных ингредиентов
            if (_items.isEmpty)
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  children: [
                    Icon(Icons.playlist_add_rounded, color: textSecondary, size: 36),
                    const SizedBox(height: 8),
                    Text(
                      'Ингредиенты пока не добавлены.\nДобавьте продукты, которые входят в состав блюда.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: textSecondary),
                    ),
                  ],
                ),
              )
            else
              Card(
                margin: EdgeInsets.zero,
                color: cardBg,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(color: cardBorder),
                ),
                child: ListView.separated(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: _items.length,
                  separatorBuilder: (_, __) => Divider(height: 1, indent: 16, endIndent: 16, color: cardBorder),
                  itemBuilder: (ctx, idx) {
                    final it = _items[idx];
                    return Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: () => _editIngredient(idx),
                        borderRadius: BorderRadius.circular(12),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      it.name,
                                      style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: textPrimary),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      '${it.weightG.toStringAsFixed(0)} г • ${it.calories.toStringAsFixed(0)} ккал '
                                      '(Б:${it.protein.toStringAsFixed(1)} Ж:${it.fat.toStringAsFixed(1)} У:${it.carbs.toStringAsFixed(1)})',
                                      style: TextStyle(fontSize: 12, color: textSecondary),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                visualDensity: VisualDensity.compact,
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(),
                                icon: const Icon(Icons.edit_outlined, size: 18),
                                color: AppColors.primary,
                                tooltip: 'Изменить вес или штуки',
                                onPressed: () => _editIngredient(idx),
                              ),
                              const SizedBox(width: 8),
                              IconButton(
                                visualDensity: VisualDensity.compact,
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(),
                                icon: const Icon(Icons.close, size: 18, color: AppColors.error),
                                tooltip: 'Удалить',
                                onPressed: () {
                                  setState(() {
                                    _items.removeAt(idx);
                                  });
                                },
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),

            const SizedBox(height: 10),
            _buildAddIngredientButton(isDark),
            const SizedBox(height: 12),

            // Сводка сырого веса
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkCard : const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: cardBorder),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Сырой вес: ${_rawWeight.toStringAsFixed(0)} г',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: textPrimary),
                  ),
                  Text(
                    'Калории: ${_rawCalories.toStringAsFixed(0)} ккал',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: textPrimary),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Поле веса готового блюда (с учетом уварки)
            TextFormField(
              controller: _cookedWeightController,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: TextStyle(color: textPrimary, fontSize: 15),
              decoration: const InputDecoration(
                labelText: 'Вес готового блюда',
                hintText: 'например: 1800',
                helperText: 'Фактический вес готового блюда (г) без учета веса посуды.\nЕсли не указан, равен сумме сырых ингредиентов.',
                helperMaxLines: 2,
                suffixText: 'г',
              ),
            ),

            const SizedBox(height: 20),

            // Карточка рассчитанного КБЖУ на 100 г готового блюда
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.primary.withOpacity(isDark ? 0.12 : 0.08),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppColors.primary.withOpacity(0.3)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.local_fire_department, color: AppColors.primary, size: 20),
                      const SizedBox(width: 6),
                      Text(
                        'КБЖУ готового блюда на 100 г:',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                          color: isDark ? AppColors.sapphire400 : AppColors.primaryDark,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: _MacroPill(
                          label: 'Ккал',
                          value: _cal100g.toStringAsFixed(0),
                          color: AppColors.macroCalorie,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _MacroPill(
                          label: 'Белки',
                          value: '${_pro100g.toStringAsFixed(1)}г',
                          color: AppColors.macroProtein,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _MacroPill(
                          label: 'Жиры',
                          value: '${_fat100g.toStringAsFixed(1)}г',
                          color: AppColors.macroFat,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _MacroPill(
                          label: 'Углев',
                          value: '${_carb100g.toStringAsFixed(1)}г',
                          color: AppColors.macroCarb,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            const SizedBox(height: 28),

            // Кнопка Сохранить
            ElevatedButton.icon(
              icon: _isSaving
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.save),
              label: Text(_isSaving ? 'Сохранение...' : 'Сохранить рецепт'),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              onPressed: _isSaving ? null : _saveRecipe,
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    ),
  );
  }
}

class _MacroPill extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _MacroPill({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bg = isDark ? AppColors.darkCard : Colors.white;
    final border = isDark ? AppColors.darkBorder : color.withOpacity(0.3);
    final textSecondary = isDark ? AppColors.darkTextSecondary : const Color(0xFF64748B);

    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: color),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: TextStyle(fontSize: 11, color: textSecondary),
          ),
        ],
      ),
    );
  }
}

class _AddMethodTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color accentColor;
  final VoidCallback onTap;

  const _AddMethodTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.accentColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tileBg = isDark ? AppColors.darkInput : const Color(0xFFF8FAFC);
    final tileBorder = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    return Material(
      color: tileBg,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tileBorder),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: accentColor.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: accentColor, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: TextStyle(
                        fontSize: 12,
                        color: textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: textSecondary, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}

class _RecipeIngredientPickerSheet extends StatefulWidget {
  final ApiService apiService;
  final int? excludeRecipeId;

  const _RecipeIngredientPickerSheet({
    required this.apiService,
    this.excludeRecipeId,
  });

  @override
  State<_RecipeIngredientPickerSheet> createState() =>
      _RecipeIngredientPickerSheetState();
}

class _RecipeIngredientPickerSheetState
    extends State<_RecipeIngredientPickerSheet> {
  final TextEditingController _searchController = TextEditingController();
  List<RecipeRecord> _allRecipes = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _searchController.addListener(() {
      if (mounted) setState(() {});
    });
    _loadRecipes();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadRecipes() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final list = await widget.apiService.getRecipes();
      if (!mounted) return;
      setState(() {
        _allRecipes = list
            .where((r) => widget.excludeRecipeId == null || r.id != widget.excludeRecipeId)
            .toList();
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardBg = isDark ? AppColors.darkCard : AppColors.lightCard;
    final cardBorder = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final tileBg = isDark ? AppColors.darkInput : const Color(0xFFF8FAFC);
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    final query = _searchController.text.trim().toLowerCase();
    final filtered = query.isEmpty
        ? _allRecipes
        : _allRecipes
            .where((r) =>
                r.title.toLowerCase().contains(query) ||
                (r.description ?? '').toLowerCase().contains(query))
            .toList();

    return SafeArea(
      child: Container(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.78,
        ),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: cardBorder),
        ),
        padding: EdgeInsets.fromLTRB(
          16,
          12,
          16,
          16 + MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: textSecondary.withOpacity(0.35),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Icon(Icons.menu_book_rounded, color: AppColors.macroFat, size: 22),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Добавить из моих рецептов',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.bold,
                      color: textPrimary,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: Icon(Icons.close, color: textSecondary, size: 20),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _searchController,
              style: TextStyle(color: textPrimary, fontSize: 14),
              decoration: InputDecoration(
                hintText: 'Поиск заготовки (тесто, соус...)',
                prefixIcon: Icon(Icons.search, color: textSecondary, size: 20),
                suffixIcon: query.isNotEmpty
                    ? IconButton(
                        icon: Icon(Icons.clear, color: textSecondary, size: 18),
                        onPressed: () => _searchController.clear(),
                      )
                    : null,
                isDense: true,
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              ),
            ),
            const SizedBox(height: 12),
            if (_isLoading)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 32),
                child: Center(
                  child: CircularProgressIndicator(color: AppColors.primary),
                ),
              )
            else if (_error != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 24),
                child: Column(
                  children: [
                    Text(
                      _error!,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: AppColors.error, fontSize: 13),
                    ),
                    const SizedBox(height: 10),
                    TextButton.icon(
                      onPressed: _loadRecipes,
                      icon: const Icon(Icons.refresh),
                      label: const Text('Повторить'),
                    ),
                  ],
                ),
              )
            else if (filtered.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 12),
                child: Text(
                  _allRecipes.isEmpty
                      ? 'Пока нет других сохраненных рецептов.\nСначала создайте рецепт-заготовку, например тесто, и он появится здесь.'
                      : 'Ничего не найдено по запросу.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.5, color: textSecondary),
                ),
              )
            else
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: filtered.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (ctx, i) {
                    final r = filtered[i];
                    final weightVal =
                        (r.cookedWeightG != null && r.cookedWeightG! > 0)
                            ? r.cookedWeightG!
                            : r.totalRawWeightG;
                    return Material(
                      color: tileBg,
                      borderRadius: BorderRadius.circular(14),
                      child: InkWell(
                        onTap: () => Navigator.pop(context, r),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 11),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: cardBorder),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      r.title,
                                      style: TextStyle(
                                        fontSize: 14.5,
                                        fontWeight: FontWeight.w700,
                                        color: textPrimary,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      'Выход: ${weightVal.toStringAsFixed(0)}г • 100г: ${r.calories100g.toStringAsFixed(0)} ккал (Б:${r.protein100g.toStringAsFixed(1)} Ж:${r.fat100g.toStringAsFixed(1)} У:${r.carbs100g.toStringAsFixed(1)})',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Icon(Icons.add_circle_outline,
                                  color: AppColors.primary, size: 22),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}
