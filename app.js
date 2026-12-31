const STORAGE_KEY = "weekwell-planner-v1";
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const $ = (selector) => document.querySelector(selector);
const makeId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== "object") return { events: [], goals: [], completions: [], goalLogs: [] };
    return {
      events: Array.isArray(saved.events) ? saved.events.filter((event) =>
        event && typeof event.id === "string" && typeof event.title === "string" &&
        Number.isInteger(event.day) && event.day >= 0 && event.day <= 6 &&
        /^\d{2}:\d{2}$/.test(event.start) && /^\d{2}:\d{2}$/.test(event.end)
      ) : [],
      goals: Array.isArray(saved.goals) ? saved.goals.filter((goal) =>
        goal && typeof goal.id === "string" && typeof goal.title === "string" &&
        typeof goal.targetDate === "string" && Number.isFinite(goal.weeklyTarget) &&
        Number.isFinite(goal.yearlyTarget)
      ) : [],
      completions: Array.isArray(saved.completions) ? saved.completions.filter((item) =>
        item && typeof item.eventId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
      ) : [],
      goalLogs: Array.isArray(saved.goalLogs) ? saved.goalLogs.filter((item) =>
        item && typeof item.goalId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
      ) : [],
    };
  } catch {
    return { events: [], goals: [], completions: [], goalLogs: [] };
  }
}

const state = loadState();
let visibleWeek = weekStart(new Date());

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The planner still works for this session when storage is unavailable.
  }
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fromDateKey(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function weekStart(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function getWeekDays(start) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return date;
  });
}

function isSameWeek(first, second) {
  return dateKey(weekStart(first)) === dateKey(weekStart(second));
}

function appendText(parent, tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function renderWeek() {
  const days = getWeekDays(visibleWeek);
  const end = days[6];
  $("#week-range").textContent = `${dateFormat.format(days[0])} – ${dateFormat.format(end)}, ${end.getFullYear()}`;
  const timetable = $("#timetable");
  timetable.replaceChildren();

  days.forEach((date) => {
    const column = document.createElement("section");
    column.className = `day-column${dateKey(date) === dateKey(new Date()) ? " is-today" : ""}`;
    column.setAttribute("aria-label", `${FULL_DAY_NAMES[date.getDay()]}, ${dateFormat.format(date)}`);
    appendText(column, "span", "day-name", DAY_NAMES[date.getDay()]);
    appendText(column, "span", "day-date", String(date.getDate()));
    const eventList = document.createElement("div");
    eventList.className = "event-list";
    const dailyEvents = state.events
      .filter((event) => event.day === date.getDay())
      .sort((first, second) => first.start.localeCompare(second.start));

    if (dailyEvents.length === 0) {
      appendText(eventList, "p", "empty-day", "Nothing planned");
    } else {
      dailyEvents.forEach((event) => {
        const completed = state.completions.some((item) => item.eventId === event.id && item.date === dateKey(date));
        const card = document.createElement("article");
        card.className = `event-card${completed ? " is-complete" : ""}`;
        const topline = document.createElement("div");
        topline.className = "event-topline";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "event-check";
        checkbox.checked = completed;
        checkbox.disabled = date > new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
        checkbox.setAttribute("aria-label", `${completed ? "Mark incomplete" : "Complete"} ${event.title} on ${FULL_DAY_NAMES[date.getDay()]}`);
        checkbox.addEventListener("change", () => {
          const key = dateKey(date);
          if (checkbox.checked) state.completions.push({ eventId: event.id, date: key });
          else state.completions = state.completions.filter((item) => !(item.eventId === event.id && item.date === key));
          saveState();
          render();
        });
        topline.append(checkbox);
        appendText(topline, "span", "event-title", event.title);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "event-remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Remove ${event.title}`);
        remove.addEventListener("click", () => {
          state.events = state.events.filter((item) => item.id !== event.id);
          state.completions = state.completions.filter((item) => item.eventId !== event.id);
          saveState();
          render();
        });
        card.append(topline, remove);
        appendText(card, "span", "event-time", `${event.start} – ${event.end}`);
        eventList.append(card);
      });
    }
    column.append(eventList);
    timetable.append(column);
  });
}

function getGoalLogs(goalId, predicate) {
  return state.goalLogs.filter((item) => item.goalId === goalId && predicate(fromDateKey(item.date))).length;
}

function renderGoals() {
  const list = $("#goal-list");
  list.replaceChildren();
  if (state.goals.length === 0) {
    appendText(list, "p", "empty-goals", "Your next chapter starts with one goal. Add one below to get started.");
    return;
  }

  const today = new Date();
  const year = today.getFullYear();
  state.goals.forEach((goal) => {
    const weeklyCount = getGoalLogs(goal.id, (date) => isSameWeek(date, today));
    const yearlyCount = getGoalLogs(goal.id, (date) => date.getFullYear() === year);
    const item = document.createElement("article");
    item.className = "goal-item";
    const top = document.createElement("div");
    top.className = "goal-top";
    const description = document.createElement("div");
    appendText(description, "h3", "goal-title", goal.title);
    const dueDate = fromDateKey(goal.targetDate);
    appendText(description, "p", "goal-date", `Target date · ${dateFormat.format(dueDate)} ${dueDate.getFullYear()}`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "goal-delete";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      state.goals = state.goals.filter((entry) => entry.id !== goal.id);
      state.goalLogs = state.goalLogs.filter((entry) => entry.goalId !== goal.id);
      saveState();
      render();
    });
    top.append(description, remove);
    item.append(top);

    const progressGrid = document.createElement("div");
    progressGrid.className = "goal-progress-grid";
    [
      { label: "This week", count: weeklyCount, target: goal.weeklyTarget },
      { label: `${year} progress`, count: yearlyCount, target: goal.yearlyTarget },
    ].forEach(({ label, count, target }) => {
      const section = document.createElement("div");
      const row = document.createElement("div");
      row.className = "goal-progress-label";
      appendText(row, "span", "", label);
      appendText(row, "strong", "", `${count} / ${target}`);
      const track = document.createElement("div");
      track.className = "mini-track";
      const bar = document.createElement("span");
      bar.style.width = `${Math.min(100, (count / target) * 100)}%`;
      track.append(bar);
      section.append(row, track);
      progressGrid.append(section);
    });
    item.append(progressGrid);

    const checkIn = document.createElement("button");
    checkIn.type = "button";
    checkIn.className = "button button-secondary goal-cta";
    checkIn.textContent = "Log a check-in +";
    checkIn.addEventListener("click", () => {
      state.goalLogs.push({ goalId: goal.id, date: dateKey(new Date()) });
      saveState();
      render();
    });
    item.append(checkIn);
    list.append(item);
  });
}

function renderProgress() {
  const weekDays = getWeekDays(visibleWeek);
  const planned = state.events.length;
  let completed = 0;
  weekDays.forEach((date) => {
    state.events.filter((event) => event.day === date.getDay()).forEach((event) => {
      if (state.completions.some((item) => item.eventId === event.id && item.date === dateKey(date))) completed += 1;
    });
  });
  const percentage = planned === 0 ? 0 : Math.round((completed / planned) * 100);
  $("#week-progress-label").textContent = `${completed} of ${planned} planned sessions`;
  $("#week-progress-bar").style.width = `${percentage}%`;
  $("#week-progress-note").textContent = planned === 0 ? "Add a few activities to shape your week." : `${percentage}% complete · keep showing up for yourself.`;

  const today = new Date();
  const year = today.getFullYear();
  const annualTarget = state.goals.reduce((total, goal) => total + goal.yearlyTarget, 0);
  const annualCount = state.goalLogs.filter((item) => {
    const date = fromDateKey(item.date);
    return date.getFullYear() === year && date <= today;
  }).length;
  const annualPercentage = annualTarget === 0 ? 0 : Math.min(100, Math.round((annualCount / annualTarget) * 100));
  $("#year-progress-label").textContent = `${annualPercentage}% of annual goals`;
  $("#year-progress-bar").style.width = `${annualPercentage}%`;
  $("#year-progress-note").textContent = annualTarget === 0 ? "Add a goal to give your year a direction." : `${annualCount} of ${annualTarget} check-ins logged this year.`;
}

function render() {
  renderWeek();
  renderGoals();
  renderProgress();
}

$("#previous-week").addEventListener("click", () => {
  visibleWeek = new Date(visibleWeek.getFullYear(), visibleWeek.getMonth(), visibleWeek.getDate() - 7);
  render();
});

$("#next-week").addEventListener("click", () => {
  visibleWeek = new Date(visibleWeek.getFullYear(), visibleWeek.getMonth(), visibleWeek.getDate() + 7);
  render();
});

$("#event-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const title = String(form.get("title")).trim();
  const start = String(form.get("start"));
  const end = String(form.get("end"));
  if (!title || end <= start) {
    $("#event-end").setCustomValidity("Choose an end time after the start time.");
    $("#event-end").reportValidity();
    $("#event-end").setCustomValidity("");
    return;
  }
  state.events.push({
    id: makeId(),
    title,
    day: Number(form.get("day")),
    start,
    end,
  });
  state.events.sort((first, second) => first.start.localeCompare(second.start));
  saveState();
  event.currentTarget.reset();
  $("#event-start").value = "09:00";
  $("#event-end").value = "10:00";
  render();
});

$("#goal-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const title = String(form.get("title")).trim();
  if (!title) {
    event.currentTarget.elements.title.setCustomValidity("Enter a name for this goal.");
    event.currentTarget.elements.title.reportValidity();
    event.currentTarget.elements.title.setCustomValidity("");
    return;
  }
  state.goals.push({
    id: makeId(),
    title,
    targetDate: String(form.get("targetDate")),
    weeklyTarget: Number(form.get("weeklyTarget")),
    yearlyTarget: Number(form.get("yearlyTarget")),
  });
  saveState();
  event.currentTarget.reset();
  event.currentTarget.elements.weeklyTarget.value = 3;
  event.currentTarget.elements.yearlyTarget.value = 100;
  render();
});

const today = new Date();
$("#goal-form").elements.targetDate.min = dateKey(today);
$("#goal-form").elements.targetDate.value = dateKey(new Date(today.getFullYear(), today.getMonth() + 3, today.getDate()));
render();
