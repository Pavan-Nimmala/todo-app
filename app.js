const taskInput = document.getElementById("task-input");
const addBtn = document.getElementById("add-btn");
const taskList = document.getElementById("task-list");
const clearCompletedBtn = document.getElementById("clear-completed");
const taskCount = document.getElementById("task-count");
const prioritySelect = document.getElementById("priority-select");
const dueDateInput = document.getElementById("due-date-input");
const filterButtons = document.querySelectorAll(".filter-btn");

let tasks = [];
let currentFilter = "all";

const priorityOrder = {
  high: 0,
  medium: 1,
  low: 2,
};

// --- Save & Load ---
function saveTasks() {
  localStorage.setItem("tasks", JSON.stringify(tasks));
}

function loadTasks() {
  const stored = localStorage.getItem("tasks");
  if (stored) {
    const parsed = JSON.parse(stored);

    tasks = parsed.map((t, index) => ({
      id: t.id ?? index + 1,
      title: t.title,
      completed: !!t.completed,
      priority: t.priority || "medium",
      dueDate: t.dueDate || null, // "YYYY-MM-DD" or null
    }));
  }
}

// helper to generate a new id
function nextTaskId() {
  if (tasks.length === 0) return 1;
  const maxId = Math.max(...tasks.map((t) => t.id || 0));
  return maxId + 1;
}

// --- Due date helpers ---
function getDueInfo(dueDateStr) {
  if (!dueDateStr) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDateStr);
  if (isNaN(due.getTime())) return null;
  due.setHours(0, 0, 0, 0);

  const diffMs = due - today;
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { label: "Overdue", className: "due-overdue" };
  } else if (diffDays === 0) {
    return { label: "Due Today", className: "due-today" };
  } else if (diffDays === 1) {
    return { label: "Due Tomorrow", className: "due-tomorrow" };
  } else {
    const options = { month: "short", day: "numeric" };
    const formatted = due.toLocaleDateString(undefined, options);
    return { label: `Due ${formatted}`, className: "due-label" };
  }
}

// --- ICS / Calendar export ---
function escapeICS(text) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function downloadICSForTask(task) {
  const now = new Date();

  const dtstamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

  let dtstart;
  if (task.dueDate) {
    const compact = task.dueDate.replace(/-/g, "");
    dtstart = compact;
  } else {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    dtstart = `${yyyy}${mm}${dd}`;
  }

  const uid = `${task.id || Math.random().toString(36).slice(2)}@my-todo-app`;

  const priorityText =
    task.priority === "high"
      ? "High"
      : task.priority === "low"
      ? "Low"
      : "Medium";

  const summary = escapeICS(task.title || "Task");

  let desc = `Task from My To-Do List\nPriority: ${priorityText}`;
  if (task.dueDate) {
    desc += `\nDue: ${task.dueDate}`;
  }
  const description = escapeICS(desc);

  const icsContent =
    "BEGIN:VCALENDAR\r\n" +
    "VERSION:2.0\r\n" +
    "PRODID:-//My Todo App//EN\r\n" +
    "BEGIN:VEVENT\r\n" +
    `UID:${uid}\r\n` +
    `DTSTAMP:${dtstamp}\r\n` +
    `SUMMARY:${summary}\r\n` +
    `DESCRIPTION:${description}\r\n` +
    `DTSTART;VALUE=DATE:${dtstart}\r\n` +
    "END:VEVENT\r\n" +
    "END:VCALENDAR\r\n";

  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const safeTitle =
    (task.title || "task")
      .replace(/[^a-z0-9_\-]+/gi, "_")
      .slice(0, 40) || "task";

  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeTitle}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- 📊 Stats update ---
function updateStats() {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  const high = tasks.filter((t) => t.priority === "high").length;
  const medium = tasks.filter((t) => t.priority === "medium").length;
  const low = tasks.filter((t) => t.priority === "low").length;

  let dueToday = 0;
  let overdue = 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  tasks.forEach((t) => {
    if (!t.dueDate) return;
    const d = new Date(t.dueDate);
    if (isNaN(d.getTime())) return;
    d.setHours(0, 0, 0, 0);
    const diffDays = Math.round(
      (d - today) / (1000 * 60 * 60 * 24)
    );
    if (diffDays === 0) dueToday += 1;
    else if (diffDays < 0) overdue += 1;
  });

  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText("stat-total", total);
  setText("stat-completed", completed);
  setText("stat-percent", `${percent}%`);
  setText("stat-high", high);
  setText("stat-medium", medium);
  setText("stat-low", low);
  setText("stat-due-today", `Due Today: ${dueToday}`);
  setText("stat-overdue", `Overdue: ${overdue}`);
}

// --- Core render (sorting + filtering + edit/delete/calendar) ---
function renderTasks() {
  taskList.innerHTML = "";

  const visible = tasks
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => {
      if (currentFilter === "all") return true;
      return (task.priority || "medium") === currentFilter;
    })
    .sort((a, b) => {
      const pa = priorityOrder[a.task.priority || "medium"];
      const pb = priorityOrder[b.task.priority || "medium"];
      if (pa !== pb) return pa - pb;
      return a.index - b.index;
    });

  visible.forEach(({ task, index }) => {
    const li = document.createElement("li");
    li.classList.add("task-item");
    li.dataset.id = String(task.id);

    // LEFT: dot + text block
    const left = document.createElement("div");
    left.classList.add("task-left");

    const priority = task.priority || "medium";

    const pill = document.createElement("span");
    pill.classList.add("priority-pill", `priority-${priority}`);

    // click dot to cycle priority & animate move
    pill.addEventListener("click", (e) => {
      e.stopPropagation();

      // capture positions
      const firstRects = new Map();
      Array.from(taskList.children).forEach((item) => {
        const id = item.dataset.id;
        if (!id) return;
        firstRects.set(id, item.getBoundingClientRect());
      });

      // update priority
      const current = tasks[index].priority || "medium";
      let next;
      if (current === "high") next = "medium";
      else if (current === "medium") next = "low";
      else next = "high";

      tasks[index].priority = next;
      saveTasks();

      // re-render
      renderTasks();

      // animate from old→new
      const itemsAfter = Array.from(taskList.children);
      itemsAfter.forEach((item) => {
        const id = item.dataset.id;
        if (!id) return;

        const first = firstRects.get(id);
        if (!first) return;

        const last = item.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (dx === 0 && dy === 0) return;

        item.style.transition = "none";
        item.style.transform = `translate(${dx}px, ${dy}px)`;

        requestAnimationFrame(() => {
          item.style.transition = "transform 0.25s ease";
          item.style.transform = "translate(0, 0)";
        });
      });
    });

    // text block: title + due label
    const textBlock = document.createElement("div");
    textBlock.classList.add("task-text-block");

    const title = document.createElement("span");
    title.classList.add("task-title");
    title.textContent = task.title;
    if (task.completed) {
      title.classList.add("completed");
    }

    title.addEventListener("click", () => {
      tasks[index].completed = !tasks[index].completed;
      saveTasks();
      renderTasks();
    });

    textBlock.appendChild(title);

    if (task.dueDate) {
      const info = getDueInfo(task.dueDate);
      if (info) {
        const dueEl = document.createElement("span");
        dueEl.classList.add("due-label");
        if (info.className) {
          dueEl.classList.add(info.className);
        }
        dueEl.textContent = info.label;
        textBlock.appendChild(dueEl);
      }
    }

    left.appendChild(pill);
    left.appendChild(textBlock);

    // RIGHT: edit + calendar + delete
    const right = document.createElement("div");
    right.classList.add("task-right");

    // ✎ Edit button
    const editBtn = document.createElement("button");
    editBtn.textContent = "✎";
    editBtn.classList.add("edit-btn");

    editBtn.addEventListener("click", () => {
      const input = document.createElement("input");
      input.type = "text";
      input.value = task.title;
      input.classList.add("edit-input");

      textBlock.replaceChild(input, title);
      input.focus();
      input.select();

      const finishEdit = (save) => {
        if (!save) {
          renderTasks();
          return;
        }
        const newText = input.value.trim();
        if (newText !== "") {
          tasks[index].title = newText;
          saveTasks();
        }
        renderTasks();
      };

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") finishEdit(true);
        if (e.key === "Escape") finishEdit(false);
      });

      input.addEventListener("blur", () => finishEdit(true));
    });

    // 📅 Calendar button
    const calendarBtn = document.createElement("button");
    calendarBtn.textContent = "📅";
    calendarBtn.classList.add("calendar-btn");
    calendarBtn.title = "Export to Calendar";

    calendarBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      downloadICSForTask(task);
    });

    // ✕ Delete button
    const deleteBtn = document.createElement("button");
    deleteBtn.textContent = "✕";
    deleteBtn.classList.add("delete-btn");
    deleteBtn.addEventListener("click", () => {
      tasks.splice(index, 1);
      saveTasks();
      renderTasks();
    });

    right.appendChild(editBtn);
    right.appendChild(calendarBtn);
    right.appendChild(deleteBtn);

    li.appendChild(left);
    li.appendChild(right);
    taskList.appendChild(li);
  });

  const count = visible.length;
  taskCount.textContent = `${count} task${count === 1 ? "" : "s"}`;

  // update analytics
  updateStats();
}

// --- Add Task ---
addBtn.addEventListener("click", () => {
  const text = taskInput.value.trim();
  if (text === "") return;

  const priority = prioritySelect.value || "medium";
  const dueDate = dueDateInput.value || null;

  const newTask = {
    id: nextTaskId(),
    title: text,
    completed: false,
    priority,
    dueDate,
  };

  tasks.push(newTask);

  taskInput.value = "";
  prioritySelect.value = "medium";
  dueDateInput.value = "";

  saveTasks();
  renderTasks();
});

// ENTER key → Add
taskInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") addBtn.click();
});

// --- Clear Completed ---
clearCompletedBtn.addEventListener("click", () => {
  tasks = tasks.filter((t) => !t.completed);
  saveTasks();
  renderTasks();
});

// --- Filter buttons ---
filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;

    filterButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    renderTasks();
  });
});

// Initial load
loadTasks();
renderTasks();
