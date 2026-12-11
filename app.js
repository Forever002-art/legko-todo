"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const tasksKey = "legko-todo.tasks.v1";
const themeKey = "legko-todo.theme";
const categories = {
  none: "Без категории",
  work: "Работа",
  personal: "Личное",
  shopping: "Покупки",
  health: "Здоровье",
  study: "Учёба",
};

const list = $("#tasks");
const form = $("#add-form");
const input = $("#new-task");
const pickButton = $("#pick-category");
const filterButton = $("#filter-category");
const filterChip = $("#filter-chip");
const filters = document.querySelectorAll("[data-filter]");
const options = $("#options");
const clearButton = $("#clear");
const editor = $("#editor");
const editTitle = $("#edit-title");
const editCategory = $("#edit-category");
const toast = $(".toast");

let statusFilter = "all";
let categoryFilter = "all";
let picked = "none";
let menuTrigger = null;
let editingId = null;
let removed = [];
let undoTimer;
let tasks = loadTasks();

function examples() {
  return [
    { title: "Подготовить презентацию", category: "work" },
    { title: "Купить продукты на неделю", category: "shopping" },
    { title: "Сходить на тренировку", category: "health" },
    { title: "Позвонить родителям", category: "personal", done: true },
    { title: "Ответить на письма", category: "work", done: true },
  ].map((task, i) => ({ id: "demo-" + i, example: true, done: false, ...task }));
}

// Показываем примеры только при первом визите. Пустой массив уже является списком.
function loadTasks() {
  try {
    const raw = localStorage.getItem(tasksKey);
    if (raw === null) return examples();
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) throw new Error("Invalid task list");
    return rows.filter(task => task && typeof task.id === "string" &&
      typeof task.title === "string" && task.title.trim() &&
      typeof task.done === "boolean" && Object.hasOwn(categories, task.category));
  } catch {
    showStorageError("Не удалось загрузить список. Проверьте доступ к хранилищу браузера.");
    return [];
  }
}

function saveTasks() {
  try {
    localStorage.setItem(tasksKey, JSON.stringify(tasks));
    $("#storage-error").hidden = true;
  } catch {
    showStorageError("Изменения не сохранены. Проверьте доступ к хранилищу и свободное место в браузере.");
  }
}

function showStorageError(message) {
  const banner = $("#storage-error");
  banner.textContent = message;
  banner.hidden = false;
}

function icon(id) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#" + id);
  svg.append(use);
  return svg;
}

function announce(message) {
  $("#notice").textContent = message;
}

function updateDate() {
  const today = new Date();
  const formatted = today.toLocaleDateString("ru-RU", {
    weekday: "long", day: "numeric", month: "long",
  });
  $("#date").textContent = formatted[0].toUpperCase() + formatted.slice(1);
  $("#date").dateTime = today.toLocaleDateString("sv-SE");
}

function applyTheme(dark) {
  const button = $("#theme");
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  button.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
  button.setAttribute("aria-label", button.title);
  button.replaceChildren(icon(dark ? "sun" : "moon"));
  $("#theme-color").content = dark ? "#0c1b42" : "#9bd5ff";
}

$("#theme").addEventListener("click", () => {
  document.documentElement.classList.add("switching");
  applyTheme(document.documentElement.dataset.theme !== "dark");
  try {
    localStorage.setItem(themeKey, document.documentElement.dataset.theme);
  } catch {
    showStorageError("Браузер не разрешил сохранить тему.");
  }
});

function makeRow(task) {
  const row = $("#row").content.firstElementChild.cloneNode(true);
  row.dataset.id = task.id;
  row.classList.toggle("done", task.done);
  const checkbox = $("input", row);
  checkbox.checked = task.done;
  checkbox.setAttribute("aria-label", task.title);

  // Название задачи остаётся обычным текстом, даже если содержит HTML.
  $(".task-title", row).textContent = task.title;
  $(".remove", row).setAttribute("aria-label", "Удалить задачу «" + task.title + "»");
  const badge = $(".badge", row);
  if (task.category === "none") {
    badge.hidden = true;
  } else {
    badge.dataset.category = task.category;
    badge.title = "Изменить категорию";
    badge.append(icon(task.category), categories[task.category]);
  }
  return row;
}

function renderSummary() {
  const done = tasks.filter(task => task.done).length;
  const percent = tasks.length ? Math.round(done * 100 / tasks.length) : 0;
  $("#arc").style.strokeDashoffset = 100 - percent;
  $("#percentage").textContent = percent + "%";
  $(".progress").setAttribute("aria-valuenow", percent);
  const summary = "Выполнено " + done + " из " + tasks.length;
  $("#summary-text").textContent = summary;
  $(".progress").setAttribute("aria-valuetext", summary);

  const hasExamples = tasks.some(task => task.example);
  clearButton.hidden = !hasExamples && !done;
  clearButton.replaceChildren(
    icon(hasExamples ? "close" : "trash"),
    hasExamples ? "Убрать примеры" : "Очистить выполненные"
  );
}

function renderEmpty() {
  const empty = $(".empty");
  empty.hidden = list.children.length > 0;
  if (empty.hidden) return;
  let heading = "Пока нет задач";
  let hint = "Добавьте первую задачу в поле выше.";
  if (categoryFilter !== "all") {
    heading = "Здесь нет задач";
    hint = "Выберите другую категорию или снимите фильтр.";
  } else if (statusFilter === "done") {
    heading = "Нет выполненных задач";
    hint = "Отметьте задачу, нажав на кружок рядом с ней.";
  } else if (statusFilter === "active" && tasks.length) {
    heading = "Все задачи выполнены!";
    hint = "Можно отдохнуть или добавить новую задачу.";
  }
  $("h2", empty).textContent = heading;
  $("p", empty).textContent = hint;
}

function render() {
  renderSummary();
  const group = tasks.filter(task => categoryFilter === "all" || task.category === categoryFilter);
  const counts = { all: group.length, done: group.filter(t => t.done).length };
  counts.active = counts.all - counts.done;
  for (const button of filters) {
    const filter = button.dataset.filter;
    button.setAttribute("aria-pressed", filter === statusFilter);
    $("span", button).textContent = counts[filter];
    button.setAttribute("aria-label", button.firstChild.textContent.trim() + " " + counts[filter]);
  }
  filterButton.classList.toggle("chosen", categoryFilter !== "all");
  filterChip.hidden = categoryFilter === "all";
  if (!filterChip.hidden) {
    $("span", filterChip).textContent = categories[categoryFilter];
    filterChip.setAttribute("aria-label", "Снять фильтр «" + categories[categoryFilter] + "»");
  }
  const visible = group.filter(task => statusFilter === "all" || task.done === (statusFilter === "done"));
  list.replaceChildren(...visible.map(makeRow));
  renderEmpty();
}

function resetHiddenFilters(task) {
  if (categoryFilter !== "all" && categoryFilter !== task.category) categoryFilter = "all";
  if (statusFilter === "done" && !task.done) statusFilter = "all";
}

function validate(field, error) {
  const valid = !!field.value.trim();
  field.setAttribute("aria-invalid", !valid);
  error.hidden = valid;
  if (!valid) field.focus();
  return valid;
}

function clearValidation(field, error) {
  field.removeAttribute("aria-invalid");
  error.hidden = true;
}

input.addEventListener("input", () => clearValidation(input, $("#input-error")));
editTitle.addEventListener("input", () => clearValidation(editTitle, $("#edit-error")));

form.addEventListener("submit", event => {
  event.preventDefault();
  closeOptions();
  if (!validate(input, $("#input-error"))) return;
  const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + "-" + Math.random();
  const task = { id, title: input.value.trim(), done: false, category: picked };
  tasks.unshift(task);
  saveTasks();
  input.value = "";
  selectCategory("none");
  resetHiddenFilters(task);
  render();
  list.firstElementChild.classList.add("new");
  announce("Добавлена задача «" + task.title + "»");
  if (matchMedia("(pointer: fine)").matches) input.focus();
  else input.blur();
});

function updateAfterRowChange(row, focusSelector, keepFocus) {
  const index = Array.from(list.children).indexOf(row);
  render();
  const next = list.children[index] || list.lastElementChild;
  if (keepFocus) (next ? $(focusSelector, next) : $(".filters [aria-pressed=true]")).focus({ preventScroll: true });
  return next;
}

list.addEventListener("change", event => {
  const row = event.target.closest(".task");
  const task = tasks.find(item => item.id === row.dataset.id);
  task.done = event.target.checked;
  saveTasks();
  const next = updateAfterRowChange(row, "input", event.target.matches(":focus-visible"));
  if (task.done && next?.dataset.id === task.id) next.classList.add("checked");
  announce($("#summary-text").textContent);
});

list.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const row = button.closest(".task");
  const task = tasks.find(item => item.id === row.dataset.id);
  if (button.classList.contains("remove")) {
    const keepFocus = button.matches(":focus-visible");
    removeTasks(item => item.id === task.id, "Задача удалена");
    updateAfterRowChange(row, ".remove", keepFocus);
  } else {
    editingId = task.id;
    editTitle.value = task.title;
    editCategory.value = task.category;
    clearValidation(editTitle, $("#edit-error"));
    editor.showModal();
    if (button.classList.contains("badge")) editCategory.focus();
  }
});

for (const [key, label] of Object.entries(categories)) {
  editCategory.add(new Option(label, key));
}
$("#edit-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!validate(editTitle, $("#edit-error"))) return;
  const task = tasks.find(item => item.id === editingId);
  if (!task) return editor.close();
  const title = editTitle.value.trim().replace(/[\r\n]+/g, " ");
  if (task.title !== title || task.category !== editCategory.value) {
    task.title = title;
    task.category = editCategory.value;
    delete task.example;
    saveTasks();
    resetHiddenFilters(task);
  }
  editor.close();
  render();
  const row = Array.from(list.children).find(item => item.dataset.id === editingId);
  if (row) $(".task-title", row).focus({ preventScroll: true });
  announce("Задача сохранена");
});
$("#cancel").addEventListener("click", () => editor.close());
$("#close-editor").addEventListener("click", () => editor.close());
editTitle.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    $("#edit-form").requestSubmit();
  }
});

// Запоминаем позиции задач, чтобы отменить в том числе групповое удаление.
function removeTasks(matches, message) {
  removed = [];
  tasks = tasks.filter((task, index) => {
    if (!matches(task)) return true;
    removed.push({ task, index });
    return false;
  });
  saveTasks();
  $("span", toast).textContent = message;
  toast.hidden = false;
  announce(message + ". Доступна отмена.");
  clearTimeout(undoTimer);
  undoTimer = setTimeout(dismissUndo, 7000);
}

function dismissUndo() {
  clearTimeout(undoTimer);
  toast.hidden = true;
  removed = [];
}

$("#undo").addEventListener("click", () => {
  for (const { task, index } of removed) tasks.splice(index, 0, task);
  dismissUndo();
  saveTasks();
  render();
  announce("Удаление отменено");
});

clearButton.addEventListener("click", () => {
  if (tasks.some(task => task.example)) {
    removeTasks(task => task.example, "Примеры убраны");
  } else {
    removeTasks(task => task.done, "Выполненные задачи удалены");
  }
  categoryFilter = "all";
  statusFilter = "all";
  render();
});

for (const button of filters) {
  button.addEventListener("click", () => {
    statusFilter = button.dataset.filter;
    render();
  });
}
filterChip.addEventListener("click", () => {
  categoryFilter = "all";
  render();
  filterButton.focus();
});

function selectCategory(key) {
  picked = key;
  const selection = $(".selected-category");
  selection.dataset.category = key;
  const label = document.createElement("span");
  label.textContent = categories[key];
  selection.replaceChildren(icon(key === "none" ? "tag" : key));
  if (key !== "none") selection.append(label);
  pickButton.title = "Категория задачи — " + categories[key];
  pickButton.setAttribute("aria-label", pickButton.title);
}

function closeOptions() {
  menuTrigger?.setAttribute("aria-expanded", "false");
  menuTrigger = null;
  options.hidden = true;
}

function positionOptions() {
  if (!menuTrigger) return;
  const rect = menuTrigger.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - 16;
  const above = rect.top - 16;
  const onTop = below < options.scrollHeight && above > below;
  options.style.maxHeight = Math.max(100, onTop ? above : below) + "px";
  options.style.left = Math.max(12, rect.right - options.offsetWidth) + "px";
  options.style.top = (onTop ? rect.top - options.offsetHeight - 6 : rect.bottom + 6) + "px";
}

function openOptions(trigger) {
  const isOpen = menuTrigger === trigger;
  closeOptions();
  if (isOpen) return;
  menuTrigger = trigger;
  trigger.setAttribute("aria-expanded", "true");
  const filtering = trigger === filterButton;
  const choices = filtering ? { all: "Все категории", ...categories } : categories;
  options.replaceChildren();
  options.setAttribute("aria-label", filtering ? "Фильтр по категории" : "Категория задачи");
  for (const [key, label] of Object.entries(choices)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.category = key;
    const selected = key === (filtering ? categoryFilter : picked);
    button.setAttribute("aria-pressed", selected);
    button.append(icon(key === "all" ? "stack" : key === "none" ? "tag" : key), label);
    if (selected) button.append(icon("check"));
    button.addEventListener("click", () => {
      closeOptions();
      if (filtering) {
        categoryFilter = key;
        render();
        trigger.focus();
      } else {
        selectCategory(key);
        input.focus();
      }
    });
    options.append(button);
  }
  options.hidden = false;
  positionOptions();
  $("button[aria-pressed=true]", options).focus({ preventScroll: true });
}

pickButton.addEventListener("click", () => openOptions(pickButton));
filterButton.addEventListener("click", () => openOptions(filterButton));
function closeIfOutside(event) {
  if (menuTrigger && !options.contains(event.target) && !menuTrigger.contains(event.target)) closeOptions();
}
document.addEventListener("pointerdown", closeIfOutside);
document.addEventListener("focusin", closeIfOutside);
document.addEventListener("keydown", event => {
  if (!menuTrigger) return;
  if (event.key === "Escape") {
    menuTrigger.focus();
    closeOptions();
  } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
    event.preventDefault();
    const active = document.activeElement;
    const next = event.key === "ArrowDown"
      ? active.nextElementSibling || options.firstElementChild
      : active.previousElementSibling || options.lastElementChild;
    next.focus();
  }
});
window.addEventListener("resize", positionOptions);
window.addEventListener("scroll", positionOptions, { passive: true });

// Обновляем список при изменениях в другой вкладке.
window.addEventListener("storage", event => {
  if (event.key === themeKey || event.key === null) applyTheme(event.newValue === "dark");
  if (event.key === tasksKey || event.key === null) {
    dismissUndo();
    if (editor.open) editor.close();
    tasks = loadTasks();
    render();
    announce("Список обновлён в другой вкладке");
  }
});

try {
  applyTheme(localStorage.getItem(themeKey) === "dark");
} catch {
  applyTheme(false);
}
selectCategory("none");
updateDate();
setInterval(updateDate, 60000);
document.addEventListener("visibilitychange", updateDate);
render();
