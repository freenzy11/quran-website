/* ============================================================
   app.js — Home page controller.

   Renders the welcome section, Continue Reading, the progress
   dashboard (tiles, week chart, milestones), the Hifz / Khatm
   goal cards, Bookmarks and the closing Daily Ayah panel.
   Every number shown here comes from the storage layer (Store).
   When there is no stored data, the UI shows honest empty
   states — never fabricated reading or memorization data.
   ============================================================ */

(function () {
  "use strict";

  /* --- Helpers ------------------------------------------------- */

  function escapeHTML(value) {
    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;
  }

  function fmt(value) {
    return Number(value).toLocaleString("en-US");
  }

  /* --- Opening: greeting and dates --------------------------- */

  function greetingFor(hour) {
    if (hour < 5)  return "Good night";
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    if (hour < 21) return "Good evening";
    return "Good night";
  }

  function formatGregorian(date) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        weekday: "long", day: "numeric", month: "long", year: "numeric"
      }).format(date);
    } catch (err) {
      return "";
    }
  }

  function formatHijri(date) {
    try {
      return new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
        day: "numeric", month: "long", year: "numeric"
      }).format(date);
    } catch (err) {
      return "";
    }
  }

  function renderOpening() {
    const now = new Date();

    const greeting = document.getElementById("greeting");
    if (greeting) greeting.textContent = greetingFor(now.getHours());

    const gregorian = document.getElementById("date-gregorian");
    if (gregorian) gregorian.textContent = formatGregorian(now);

    const hijri = document.getElementById("date-hijri");
    if (hijri) {
      const text = formatHijri(now);
      hijri.textContent = text;
      const separator = document.querySelector(".date-sep");
      if (!text) {
        hijri.hidden = true;
        if (separator) separator.hidden = true;
      }
    }
  }

  /* --- Continue reading -------------------------------------- */

  function renderContinueReading() {
    const body = document.getElementById("continue-body");
    if (!body) return;

    const emptyState = `
      <div class="continue-empty">
        <p class="continue-empty-text">You haven&rsquo;t started reading yet. The Qur&rsquo;an opens with Al-Fatihah, &ldquo;The Opening&rdquo; &mdash; a short surah of seven ayahs.</p>
        <a class="btn btn-primary" href="pages/quran.html?mode=read&page=1">Begin with Al-Fatihah</a>
      </div>`;

    const position = Store.getPosition();
    const surah = position ? getSurah(position.surah) : null;

    if (!position || !surah) {
      body.innerHTML = emptyState;
      return;
    }

    const meta = [];
    if (position.page) meta.push(`Page ${Number(position.page)}`);
    if (position.ayah) meta.push(`Ayah ${Number(position.ayah)}`);
    if (position.juz) meta.push(`Juz ${Number(position.juz)}`);
    if (meta.length === 0) meta.push(`Surah ${surah.n}`);

    const resumeHref =
      `pages/quran.html?mode=read&page=${Number(position.page) || 1}` +
      (!position.page && position.ayah ? `&surah=${surah.n}&ayah=${Number(position.ayah)}` : "");

    body.innerHTML = `
      <div class="continue-current">
        <div>
          <div class="continue-surah">
            <span class="continue-name">${escapeHTML(surah.name)}</span>
            <span class="continue-arabic" lang="ar" dir="rtl">${escapeHTML(surah.arabic)}</span>
          </div>
          <p class="continue-meta">${escapeHTML(meta.join(" · "))}</p>
        </div>
        <a class="btn btn-primary" href="${resumeHref}">Resume reading</a>
      </div>`;
  }

  /* --- Bookmarks ---------------------------------------------- */

  function renderBookmarks() {
    const list = document.getElementById("bookmarks-body");
    const section = document.getElementById("bookmarks-section");
    if (!list || !section) return;
    const entries = Object.entries(Store.getBookmarks())
      .sort((x, y) => String(y[1]).localeCompare(String(x[1])))
      .slice(0, 5);
    const items = entries.map(([key]) => {
      const [s, n] = key.split(":").map(Number);
      const surah = getSurah(s);
      if (!surah) return "";
      return `<li><a href="pages/quran.html?surah=${s}&ayah=${n}"><span>${escapeHTML(surah.name)}</span><span class="bm-ayah">Ayah ${n}</span></a></li>`;
    }).join("");
    list.innerHTML = items;
    section.hidden = !items;
  }

  /* --- Activity: streak ---------------------------------------- */

  /* Days with any recorded activity: ayahs viewed in the reader
     or khatm pages marked. Nothing is invented — a day counts
     only when one of the trackers has a real record for it. */
  function activeDaysSet() {
    const days = new Set();
    const log = Store.getReadingLog();
    Object.keys(log).forEach((key) => {
      if (Number(log[key]) > 0) days.add(key);
    });
    Store.getKhatmSessions().forEach((session) => {
      Object.values(session.read || {}).forEach((date) => {
        if (date) days.add(String(date).slice(0, 10));
      });
    });
    return days;
  }

  function computeStreak() {
    const days = activeDaysSet();
    if (days.size === 0) return 0;
    const cursor = new Date();
    /* Today without activity yet does not break the streak. */
    if (!days.has(Store.todayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (days.has(Store.todayKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  /* --- Progress dashboard: tiles ------------------------------- */

  function tileHTML(num, label, percent, hint) {
    const width = Math.max(0, Math.min(100, percent));
    return `
      <div class="progress-tile">
        <span class="tile-num">${num}</span>
        <span class="tile-label">${label}</span>
        <div class="progress-bar"><span class="progress-fill" style="width:${width}%"></span></div>
        <span class="tile-hint">${hint}</span>
      </div>`;
  }

  function renderProgressTiles() {
    const wrap = document.getElementById("progress-tiles");
    if (!wrap) return;

    /* Memorized */
    const memorized = Store.countMemorizedAyahs();
    const memPct = (memorized / Store.TOTAL_AYAHS) * 100;
    const surahsDone = Object.keys(Store.getMemorizedSurahMap()).length;
    const memPctText = memPct < 0.1 && memorized > 0 ? "<0.1" : String(Math.round(memPct * 10) / 10);

    /* Khatm */
    const khatm = Store.getActiveKhatm();
    let khatmNum = "—";
    let khatmPct = 0;
    let khatmHint = "Not started — open the reader and begin";
    if (khatm) {
      const read = Store.khatmPagesRead(khatm);
      khatmPct = (read / Store.TOTAL_PAGES) * 100;
      khatmNum = `${Math.round(khatmPct * 10) / 10}%`;
      khatmHint = khatm.pausedAt
        ? `Paused — ${fmt(read)} of ${Store.TOTAL_PAGES} pages`
        : `${fmt(read)} of ${Store.TOTAL_PAGES} pages marked read`;
    }

    /* Today */
    const dailyGoal = Number(Store.getPreferences().dailyGoalAyahs) || 40;
    const today = Store.ayahsViewedOn(Store.todayKey());

    /* Streak */
    const streak = computeStreak();
    const STREAK_MARKS = [7, 30, 90, 365];
    const nextStreakMark = STREAK_MARKS.find((m) => m > streak);
    const streakPct = nextStreakMark ? (streak / nextStreakMark) * 100 : 100;
    const streakHint = streak === 0
      ? "Any activity today starts a new streak"
      : nextStreakMark
        ? `${fmt(streak)} in a row — ${nextStreakMark - streak} to the ${nextStreakMark}-day mark`
        : `${fmt(streak)} days in a row — remarkable`;

    wrap.innerHTML = [
      tileHTML(fmt(memorized), "Ayahs memorized", memPct,
        `${memPctText}% of ${fmt(Store.TOTAL_AYAHS)} · ${surahsDone} surah${surahsDone === 1 ? "" : "s"} complete`),
      tileHTML(khatmNum, "Khatm", khatmPct, khatmHint),
      tileHTML(`${fmt(today)} / ${fmt(dailyGoal)}`, "Today’s ayahs", (today / dailyGoal) * 100,
        today >= dailyGoal
          ? "Daily goal reached — well done"
          : "Viewed in the reader · adjust in Settings"),
      tileHTML(fmt(streak), "Day streak", streakPct, streakHint)
    ].join("");
  }

  /* --- Progress dashboard: week chart --------------------------- */

  function renderWeekChart() {
    const el = document.getElementById("week-chart");
    if (!el) return;

    const log = Store.getReadingLog();
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = Store.todayKey(d);
      days.push({
        label: "SMTWTFS"[d.getDay()],
        count: Number(log[key]) || 0,
        today: i === 0
      });
    }
    const max = Math.max(1, ...days.map((d) => d.count));

    el.innerHTML = days.map((d) => `
      <div class="week-col${d.today ? " is-today" : ""}">
        <span class="week-count">${d.count || ""}</span>
        <span class="week-bar-track"><span class="week-bar" style="height:${Math.max(d.count ? 4 : 2, Math.round((d.count / max) * 100))}%"></span></span>
        <span class="week-day">${d.label}</span>
      </div>`).join("");
  }

  /* --- Progress dashboard: milestones --------------------------- */

  const HIFZ_MILESTONES = [10, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 6236];
  const KHATM_MARKS = [151, 302, 453, 604];   // 25% / 50% / 75% / 100% of the mushaf

  function renderMilestones() {
    const list = document.getElementById("milestone-list");
    if (!list) return;
    const items = [];

    /* Hifz */
    const memorized = Store.countMemorizedAyahs();
    const nextHifz = HIFZ_MILESTONES.find((m) => m > memorized);
    items.push(nextHifz
      ? { label: "Hifz", text: `${fmt(nextHifz)} ayahs memorized — ${fmt(nextHifz - memorized)} to go` }
      : { label: "Hifz", text: "Every ayah of the Qur’an memorized", done: true });

    /* Khatm */
    const khatm = Store.getActiveKhatm();
    if (khatm) {
      const read = Store.khatmPagesRead(khatm);
      const nextMark = KHATM_MARKS.find((q) => q > read);
      items.push(nextMark
        ? { label: "Khatm", text: `${Math.round((nextMark / Store.TOTAL_PAGES) * 100)}% complete — ${fmt(nextMark - read)} pages to go` }
        : { label: "Khatm", text: "Full khatm complete — masha’Allah", done: true });
    } else {
      items.push({ label: "Khatm", text: "Start a khatm in the reader to unlock page milestones" });
    }

    /* Streak */
    const streak = computeStreak();
    const STREAK_MARKS = [7, 30, 90, 365];
    const nextMark = STREAK_MARKS.find((m) => m > streak);
    items.push(nextMark
      ? { label: "Streak", text: `${nextMark} days in a row — ${nextMark - streak} to go` }
      : { label: "Streak", text: `${fmt(streak)}-day streak — keep it alive`, done: true });

    list.innerHTML = items.map((item) => `
      <li class="milestone${item.done ? " is-done" : ""}">
        <span class="milestone-dot" aria-hidden="true"></span>
        <span class="milestone-text"><strong>${item.label}</strong> · ${escapeHTML(item.text)}</span>
      </li>`).join("");
  }

  /* --- Goals: Hifz and Khatm ------------------------------------
     Two goal cards, each with a progress ring, status chips and
     an honest pace read-out. A goal is either limited (deadline
     in N days) or open-ended (no deadline, a chosen daily pace).
     Editing happens inline; every action re-renders from the
     Store. Khatm goals live in the active khatm session. */

  const GOAL_TYPES = [
    {
      key: "memorization",
      label: "Hifz",
      unit: "ayahs",
      done: () => Store.countMemorizedAyahs(),
      action: "pages/quran.html?mode=memorize",
      actionLabel: "Memorize now"
    },
    {
      key: "khatm",
      label: "Khatm",
      unit: "pages",
      done: () => {
        const session = Store.getActiveKhatm();
        return session ? Store.khatmPagesRead(session) : 0;
      },
      action: "pages/quran.html?mode=read",
      actionLabel: "Mark pages"
    }
  ];

  const DAY_PRESETS = [7, 30, 60, 90, 180, 365];

  const goalEditor = { type: null, mode: "deadline" };

  function daysSince(dateKey) {
    const then = Date.parse(`${dateKey}T00:00:00`);
    if (Number.isNaN(then)) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((today - then) / 86400000));
  }

  /* Khatm goal view: an active session doubles as the goal,
     with targetDays as the optional deadline. */
  function khatmGoalView() {
    const session = Store.getActiveKhatm();
    if (!session) return null;
    return {
      mode: session.targetDays ? "deadline" : "open",
      target: Store.TOTAL_PAGES,
      days: session.targetDays ? Number(session.targetDays) : null,
      daily: null,
      startDay: (session.startedAt || "").slice(0, 10),
      session
    };
  }

  function goalProgress(type) {
    const def = GOAL_TYPES.find((g) => g.key === type);
    const done = def ? def.done() : 0;
    const goal =
      type === "khatm"
        ? khatmGoalView()
        : Store.getGoal(type);
    if (!goal) return { def, done, goal: null, percent: 0 };

    const total = Number(goal.target) || Store.TOTAL_AYAHS;
    const percent = total ? Math.min(100, (done / total) * 100) : 0;
    const remaining = Math.max(0, total - done);
    let deadline = null;

    if (goal.mode === "deadline" && goal.days) {
      const elapsed = daysSince(goal.startDay);
      const left = Math.max(0, goal.days - elapsed);
      deadline = {
        elapsed,
        left,
        needed: left > 0 ? Math.ceil(remaining / left) : remaining === 0 ? 0 : null
      };
    }

    /* On-track check: compare the real pace against the promised
       pace, with a small grace margin so one quiet day is not a
       red flag. */
    let onTrack = true;
    if (remaining > 0) {
      if (goal.mode === "deadline" && deadline) {
        const expected = total * (deadline.elapsed / goal.days);
        onTrack = deadline.elapsed === 0 || done >= expected * 0.9;
      } else if (goal.mode === "open" && goal.daily) {
        const elapsedDays = Math.max(1, daysSince(goal.startDay));
        onTrack = (done / elapsedDays) >= goal.daily * 0.9;
      }
    }

    /* Estimated pace to finish */
    let pace = null;
    if (remaining === 0) pace = 0;
    else if (goal.mode === "deadline" && deadline && deadline.left > 0 && deadline.needed) pace = deadline.needed;
    else if (goal.mode === "open" && goal.daily) pace = goal.daily;

    return { def, done, goal, total, percent, deadline, onTrack, remaining, pace };
  }

  function ringSVG(percent, aria) {
    const r = 30;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - Math.max(0, Math.min(1, percent / 100)));
    return `
      <svg class="goal-ring" viewBox="0 0 76 76" role="img" aria-label="${escapeHTML(aria)}">
        <circle class="ring-track" cx="38" cy="38" r="${r}"></circle>
        <circle class="ring-fill" cx="38" cy="38" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
        <text class="ring-text" x="38" y="43" text-anchor="middle">${Math.round(percent)}%</text>
      </svg>`;
  }

  function goalChipHTML(state) {
    const { goal, done, total, deadline, onTrack } = state;
    if (!goal) return "";
    if (done >= total) return `<span class="goal-chip ok">Complete</span>`;
    if (goal.mode === "deadline" && deadline && deadline.left === 0) {
      return `<span class="goal-chip warn">Final day</span>`;
    }
    return `<span class="goal-chip ${onTrack ? "ok" : "warn"}">${onTrack ? "On track" : "Behind pace"}</span>`;
  }

  function goalMetaHTML(def, state) {
    const { goal, done, total, deadline } = state;
    if (!goal) return `${fmt(done)} ${def.unit} on record`;
    let text = `${fmt(done)} of ${fmt(total)} ${def.unit}`;
    if (goal.mode === "deadline" && deadline) {
      text += ` · ${deadline.left} day${deadline.left === 1 ? "" : "s"} left`;
      if (deadline.needed !== null && done < total) text += ` · ${deadline.needed} ${def.unit}/day needed`;
    } else if (goal.mode === "open" && goal.daily && done < total) {
      text += ` · ${goal.daily} ${def.unit}/day pace`;
    }
    return text;
  }

  function goalSubHTML(def, state) {
    const { goal, remaining, pace, done, total } = state;
    if (!goal) {
      return def.key === "khatm"
        ? "Start a khatm to track all 604 pages, with or without a deadline."
        : "Choose how many ayahs to complete and by when.";
    }
    if (done >= total) return "Goal reached — masha’Allah. Set a new one whenever you are ready.";
    if (!pace) return null;
    const days = Math.ceil(remaining / pace);
    const eta = new Date();
    eta.setDate(eta.getDate() + days);
    let etaText = "";
    try {
      etaText = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(eta);
    } catch (err) { etaText = ""; }
    return `About ${fmt(days)} day${days === 1 ? "" : "s"} to go at ${fmt(pace)} ${def.unit}/day · finish around ${etaText}`;
  }

  function renderGoals() {
    const body = document.getElementById("goals-body");
    if (!body) return;

    body.innerHTML = GOAL_TYPES.map((def) => {
      const state = goalProgress(def.key);
      const editing = goalEditor.type === def.key;
      const hasGoal = Boolean(state.goal);

      return `
        <div class="goal-card${editing ? " is-editing" : ""}" data-goal="${def.key}">
          <div class="goal-card-main">
            ${ringSVG(state.percent, `${def.label}: ${Math.round(state.percent)}% complete`)}
            <div class="goal-card-info">
              <div class="goal-card-head">
                <span class="goal-card-title">${def.label}</span>
                ${hasGoal ? `<span class="goal-chip mode">${state.goal.mode === "deadline" ? "Deadline" : "Open-ended"}</span>` : ""}
                ${goalChipHTML(state)}
              </div>
              <p class="goal-card-meta">${goalMetaHTML(def, state)}</p>
              ${goalSubHTML(def, state) ? `<p class="goal-card-sub">${goalSubHTML(def, state)}</p>` : ""}
            </div>
            <div class="goal-card-actions">
              <a class="goal-link" href="${def.action}">${def.actionLabel}→</a>
              <button type="button" class="goal-edit" data-goal-edit="${def.key}">${editing ? "Close" : hasGoal ? "Adjust" : "Set goal"}</button>
              ${hasGoal ? `<button type="button" class="goal-remove" data-goal-remove="${def.key}">Remove</button>` : ""}
            </div>
          </div>
          ${editing ? renderGoalForm(def, state.goal) : ""}
        </div>`;
    }).join("");
  }

  function renderGoalForm(def, goal) {
    const mode = goalEditor.mode;
    const isKhatm = def.key === "khatm";
    const khatmActive = isKhatm && Store.getActiveKhatm();

    const targetValue = goal ? goal.target : (def.key === "memorization" ? 100 : 604);
    const daysValue = goal && goal.days ? goal.days : 30;
    const dailyValue = goal && goal.daily ? goal.daily : 1;

    const targetField = isKhatm
      ? `<p class="goal-form-hint">A full khatm covers all ${Store.TOTAL_PAGES} pages of the mushaf.</p>`
      : `
          <label class="goal-field-label" for="goal-target-${def.key}">Total ${def.unit} to complete</label>
          <input class="goal-input" id="goal-target-${def.key}" type="number" min="1" step="1" value="${targetValue}" inputmode="numeric">`;

    const modeField = `
      <div class="goal-modes" role="radiogroup" aria-label="Deadline or open-ended">
        <button type="button" class="goal-mode-btn${mode === "deadline" ? " is-active" : ""}" data-goal-mode="deadline" aria-pressed="${mode === "deadline"}" role="radio">Limited days · deadline</button>
        <button type="button" class="goal-mode-btn${mode === "open" ? " is-active" : ""}" data-goal-mode="open" aria-pressed="${mode === "open"}" role="radio">No deadline · open-ended</button>
      </div>`;

    const paceHint =
      mode === "deadline"
        ? `<p class="goal-form-hint">A ${daysValue}-day deadline asks for about ${Math.max(1, Math.ceil(Number(targetValue) / Math.max(1, Number(daysValue) || 1)))} ${def.unit} per day.</p>`
        : `<p class="goal-form-hint">Open-ended: keep a steady pace — roughly ${Math.ceil(Number(targetValue) / Math.max(1, Number(dailyValue) || 1))} days at ${dailyValue} ${def.unit} per day.</p>`;

    const paceFields = mode === "deadline"
      ? `
          <label class="goal-field-label" for="goal-days-${def.key}">Days</label>
          <input class="goal-input" id="goal-days-${def.key}" type="number" min="1" max="3650" step="1" value="${daysValue}" inputmode="numeric">
          <span class="goal-presets">${DAY_PRESETS.map((d) => `<button type="button" data-goal-days="${d}">${d}d</button>`).join("")}</span>`
      : `
          <label class="goal-field-label" for="goal-daily-${def.key}">${def.unit} per day</label>
          <input class="goal-input" id="goal-daily-${def.key}" type="number" min="1" step="1" value="${dailyValue}" inputmode="numeric">`;

    return `
      <form class="goal-form" data-goal-form="${def.key}">
        ${targetField}
        ${modeField}
        ${paceFields}
        ${paceHint}
        ${isKhatm && khatmActive ? `<p class="goal-form-hint">An active khatm already has progress — its deadline is updated, marks are kept.</p>` : ""}
        <div class="goal-form-actions">
          <button type="submit" class="btn-quiet goal-save">${isKhatm && !khatmActive ? "Start khatm" : "Save goal"}</button>
          <button type="button" class="btn-quiet btn-danger goal-cancel">Cancel</button>
        </div>
      </form>`;
  }

  function handleGoalClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const body = target.closest("#goals-body");
    if (!body) return;

    const editBtn = target.closest("[data-goal-edit]");
    if (editBtn) {
      const type = editBtn.getAttribute("data-goal-edit");
      goalEditor.type = goalEditor.type === type ? null : type;
      const current = type === "khatm" ? khatmGoalView() : Store.getGoal(type);
      goalEditor.mode = current && current.mode ? current.mode : "deadline";
      renderGoals();
      return;
    }

    const removeBtn = target.closest("[data-goal-remove]");
    if (removeBtn) {
      const type = removeBtn.getAttribute("data-goal-remove");
      if (type === "khatm") {
        const session = Store.getActiveKhatm();
        if (session) Store.stopKhatm();
      } else {
        Store.removeGoal(type);
      }
      goalEditor.type = null;
      renderGoals();
      return;
    }

    const modeBtn = target.closest("[data-goal-mode]");
    if (modeBtn) {
      goalEditor.mode = modeBtn.getAttribute("data-goal-mode");
      renderGoals();
      return;
    }

    const presetBtn = target.closest("[data-goal-days]");
    if (presetBtn) {
      const days = presetBtn.getAttribute("data-goal-days");
      const form = target.closest(".goal-form");
      const input = form ? form.querySelector('input[type="number"][min="1"][max="3650"]') : null;
      if (input) input.value = days;
      presetBtn.parentElement.querySelectorAll(".goal-presets button").forEach((b) => {
        b.classList.toggle("is-active", b === presetBtn);
      });
      return;
    }

    const cancelBtn = target.closest(".goal-cancel");
    if (cancelBtn) {
      goalEditor.type = null;
      renderGoals();
    }
  }

  function handleGoalSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches(".goal-form")) return;
    event.preventDefault();

    const type = form.getAttribute("data-goal-form");
    const mode = goalEditor.mode;
    const def = GOAL_TYPES.find((g) => g.key === type);
    if (!def) return;

    const targetInput = form.querySelector(`#goal-target-${type}`);
    const daysInput = form.querySelector(`#goal-days-${type}`);
    const dailyInput = form.querySelector(`#goal-daily-${type}`);

    const target = type === "khatm"
      ? Store.TOTAL_PAGES
      : Math.floor(Number(targetInput && targetInput.value));
    const days = Math.floor(Number(daysInput && daysInput.value));
    const daily = Math.floor(Number(dailyInput && dailyInput.value));

    if (type === "khatm") {
      const session = Store.getActiveKhatm();
      if (session) {
        Store.updateKhatmSession(session.id, {
          targetDays: mode === "deadline" && days >= 1 ? days : null
        });
      } else {
        Store.startKhatm({
          targetDays: mode === "deadline" && days >= 1 ? days : null
        });
      }
    } else if (mode === "deadline" && days >= 1 && target >= 1) {
      Store.setGoal(type, { mode: "deadline", target, days, daily: 1 });
    } else if (mode === "open" && target >= 1 && daily >= 1) {
      Store.setGoal(type, { mode: "open", target, daily });
    }

    goalEditor.type = null;
    renderAll();
  }

  /* --- Daily ayah — closing panel -------------------------------- */

  function renderDailyAyah() {
    const body = document.getElementById("daily-ayah-body");
    if (!body) return;
    if (typeof DailyAyah === "undefined" || !DailyAyah.getDailyAyah) return;

    const ayah = DailyAyah.getDailyAyah();

    const dateEl = document.getElementById("daily-ayah-date");
    if (dateEl) {
      try {
        dateEl.textContent = new Intl.DateTimeFormat("en-GB", {
          day: "numeric", month: "long", year: "numeric"
        }).format(new Date());
      } catch (err) { dateEl.textContent = ""; }
    }

    /* Deep link into the reader when the reference allows it. */
    const surahMatch = String(ayah.reference || "").match(/^(\d+)/);
    const ayahMatch = String(ayah.reference || "").match(/:(\d+)/);
    const surahNum = surahMatch ? Number(surahMatch[1]) : null;
    const ayahNum = ayahMatch ? Number(ayahMatch[1]) : null;
    const contextHref = surahNum
      ? `pages/quran.html?surah=${surahNum}${ayahNum ? `&ayah=${ayahNum}` : ""}`
      : "pages/quran.html";

    body.innerHTML = `
      <figure class="ayah-figure">
        <svg class="ayah-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <g fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="5.2" y="5.2" width="13.6" height="13.6"/>
            <rect x="5.2" y="5.2" width="13.6" height="13.6" transform="rotate(45 12 12)"/>
          </g>
          <circle cx="12" cy="12" r="1.6" fill="currentColor"/>
        </svg>
        <blockquote class="ayah-quote">
          <p class="ayah-arabic" lang="ar" dir="rtl" translate="no">${escapeHTML(ayah.arabic)}</p>
          <p class="ayah-translation">${escapeHTML(ayah.translation)}</p>
        </blockquote>
        <figcaption class="ayah-ref">Qur’an · ${escapeHTML(ayah.surah)} ${escapeHTML(ayah.reference)}</figcaption>
        <div class="ayah-actions">
          <a class="goal-link" href="${contextHref}">Read in context→</a>
          <button type="button" class="goal-link" data-ayah-copy>Copy</button>
        </div>
      </figure>`;
  }

  function handleAyahCopy(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("[data-ayah-copy]");
    if (!button || typeof DailyAyah === "undefined") return;

    const ayah = DailyAyah.getDailyAyah();
    const text = `${ayah.arabic}\n\n“${ayah.translation}”\n— Qur’an · ${ayah.surah} ${ayah.reference}`;

    const markCopied = () => {
      button.textContent = "Copied";
      window.setTimeout(() => { button.textContent = "Copy"; }, 1800);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied, markCopied);
    } else {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try { document.execCommand("copy"); } catch (err) { /* ignore */ }
      document.body.removeChild(area);
      markCopied();
    }
  }

  /* --- Init ---------------------------------------------------- */

  function renderAll() {
    renderGoals();
    renderProgressTiles();
    renderWeekChart();
    renderMilestones();
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderOpening();
    renderContinueReading();
    renderBookmarks();
    renderAll();
    renderDailyAyah();

    const goalsBody = document.getElementById("goals-body");
    if (goalsBody) {
      goalsBody.addEventListener("click", handleGoalClick);
      goalsBody.addEventListener("submit", handleGoalSubmit);
    }
    document.addEventListener("click", handleAyahCopy);
  });
})();
