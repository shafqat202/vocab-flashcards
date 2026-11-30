/**
 * Offline Vocabulary Flashcard Application
 * Supports Mode A (Sequential) and Mode B (Random Alphabetical Groups)
 * Zero external dependencies — pure Vanilla JS.
 */

(function () {
  "use strict";

  const STORAGE_KEY = "vocab_cartoons_progress_v1";

  // Fisher-Yates shuffle (returns new array)
  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Core state & learning-mode logic (exported on window.VocabEngine for testing)
   */
  class VocabEngine {
    constructor(records) {
      // Preserve exact original PDF order (PDF 1 first -> PDF 2)
      this.records = records.slice().sort((a, b) => a.order - b.order);
      this.byId = new Map();
      this.groups = new Map(); // Letter -> [record, ...]

      for (const rec of this.records) {
        this.byId.set(rec.id, rec);
        const letter = rec.alphabetical_group || "#";
        if (!this.groups.has(letter)) this.groups.set(letter, []);
        this.groups.get(letter).push(rec);
      }

      // Alphabetical list of non-empty letter groups
      this.letters = Array.from(this.groups.keys()).sort();

      this.state = this.createDefaultState();
    }

    createDefaultState() {
      const firstLetter = this.letters[0] || "A";
      return {
        version: 1,
        mode: "sequential", // "sequential" | "random_alpha"
        seqIndex: 0, // 0 .. records.length (records.length === completed)
        alphaLetter: firstLetter,
        alphaQueues: {}, // letter -> [id, ...] active queue for current session
        alphaHistory: [], // stack of { letter, id, prevQueue } for Prev button in Mode B
        remembered: [], // array of IDs (serialized from Set)
        difficult: [], // array of IDs
        bookmarks: [], // array of IDs
        completedGroups: [], // array of completed letter strings
        showIllustration: true,
        updatedAt: new Date().toISOString(),
      };
    }

    loadState(raw) {
      if (!raw || typeof raw !== "object") return false;
      const def = this.createDefaultState();
      const validIds = this.byId;

      this.state = {
        ...def,
        mode: raw.mode === "random_alpha" ? "random_alpha" : "sequential",
        seqIndex:
          typeof raw.seqIndex === "number" && raw.seqIndex >= 0 && raw.seqIndex <= this.records.length
            ? raw.seqIndex
            : 0,
        alphaLetter: this.groups.has(raw.alphaLetter) ? raw.alphaLetter : def.alphaLetter,
        alphaQueues: {},
        alphaHistory: [],
        remembered: Array.isArray(raw.remembered) ? raw.remembered.filter((id) => validIds.has(id)) : [],
        difficult: Array.isArray(raw.difficult) ? raw.difficult.filter((id) => validIds.has(id)) : [],
        bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks.filter((id) => validIds.has(id)) : [],
        completedGroups: Array.isArray(raw.completedGroups)
          ? raw.completedGroups.filter((lt) => this.groups.has(lt))
          : [],
        showIllustration: typeof raw.showIllustration === "boolean" ? raw.showIllustration : true,
        updatedAt: raw.updatedAt || new Date().toISOString(),
      };

      if (raw.alphaQueues && typeof raw.alphaQueues === "object") {
        for (const [lt, q] of Object.entries(raw.alphaQueues)) {
          if (this.groups.has(lt) && Array.isArray(q)) {
            this.state.alphaQueues[lt] = q.filter((id) => validIds.has(id));
          }
        }
      }
      return true;
    }

    exportState() {
      this.state.updatedAt = new Date().toISOString();
      return JSON.parse(JSON.stringify(this.state));
    }

    // Ensure a letter has an initialized shuffled queue for the current session
    ensureAlphaQueue(letter, forceReshuffle = false) {
      if (!this.groups.has(letter)) return [];
      if (forceReshuffle || !Array.isArray(this.state.alphaQueues[letter])) {
        const ids = this.groups.get(letter).map((r) => r.id);
        this.state.alphaQueues[letter] = shuffleArray(ids);
      }
      return this.state.alphaQueues[letter];
    }

    setMode(mode) {
      this.state.mode = mode === "random_alpha" ? "random_alpha" : "sequential";
      if (this.state.mode === "random_alpha") {
        this.ensureAlphaQueue(this.state.alphaLetter);
      }
    }

    selectLetter(letter, reshuffle = false) {
      if (!this.groups.has(letter)) return;
      this.state.mode = "random_alpha";
      this.state.alphaLetter = letter;
      const q = this.ensureAlphaQueue(letter, reshuffle);
      if (q.length === 0) {
        // Re-open a completed letter by shuffling its words fresh
        this.ensureAlphaQueue(letter, true);
      }
    }

    getCurrentCard() {
      if (this.state.mode === "sequential") {
        if (this.state.seqIndex < 0 || this.state.seqIndex >= this.records.length) {
          return null;
        }
        return this.records[this.state.seqIndex];
      } else {
        const q = this.ensureAlphaQueue(this.state.alphaLetter);
        if (!q.length) return null;
        return this.byId.get(q[0]) || null;
      }
    }

    getUpcomingCards(count = 2) {
      const out = [];
      if (this.state.mode === "sequential") {
        for (let i = 1; i <= count; i++) {
          const r = this.records[this.state.seqIndex + i];
          if (r) out.push(r);
        }
      } else {
        const q = this.ensureAlphaQueue(this.state.alphaLetter);
        for (let i = 1; i <= count; i++) {
          if (q[i] && this.byId.has(q[i])) out.push(this.byId.get(q[i]));
        }
      }
      return out;
    }

    _addUnique(arr, val) {
      if (!arr.includes(val)) arr.push(val);
    }

    _removeVal(arr, val) {
      const idx = arr.indexOf(val);
      if (idx !== -1) arr.splice(idx, 1);
    }

    /**
     * Swipe Right / Mark Remembered
     */
    markRemembered() {
      const card = this.getCurrentCard();
      if (!card) return { action: "none" };

      this._addUnique(this.state.remembered, card.id);
      this._removeVal(this.state.difficult, card.id);

      if (this.state.mode === "sequential") {
        // Mode A: move forward strictly once per entry
        this.state.seqIndex = Math.min(this.records.length, this.state.seqIndex + 1);
        return { action: "remembered", completedSession: this.state.seqIndex >= this.records.length };
      } else {
        // Mode B: remove from active queue
        const letter = this.state.alphaLetter;
        const q = this.ensureAlphaQueue(letter);
        this.state.alphaHistory.push({ letter, prevQueue: q.slice() });
        if (this.state.alphaHistory.length > 50) this.state.alphaHistory.shift();

        q.shift();
        if (q.length === 0) {
          this._addUnique(this.state.completedGroups, letter);
          const nextLetter = this.getNextLetter(letter);
          if (nextLetter) {
            this.state.alphaLetter = nextLetter;
            this.ensureAlphaQueue(nextLetter);
            return { action: "letter_completed", finishedLetter: letter, nextLetter };
          }
          return { action: "all_letters_completed", finishedLetter: letter };
        }
        return { action: "remembered" };
      }
    }

    /**
     * Swipe Left / Mark Difficult
     */
    markDifficult() {
      const card = this.getCurrentCard();
      if (!card) return { action: "none" };

      this._addUnique(this.state.difficult, card.id);
      this._removeVal(this.state.remembered, card.id);

      if (this.state.mode === "sequential") {
        // Mode A: NEVER repeat difficult words; move forward once
        this.state.seqIndex = Math.min(this.records.length, this.state.seqIndex + 1);
        return { action: "difficult", completedSession: this.state.seqIndex >= this.records.length };
      } else {
        // Mode B: send to the END of the current queue
        // Never repeats immediately when other words remain!
        const letter = this.state.alphaLetter;
        const q = this.ensureAlphaQueue(letter);
        this.state.alphaHistory.push({ letter, prevQueue: q.slice() });
        if (this.state.alphaHistory.length > 50) this.state.alphaHistory.shift();

        const currentId = q.shift();
        q.push(currentId);
        return { action: "difficult_requeued", remaining: q.length };
      }
    }

    getNextLetter(currentLetter) {
      const idx = this.letters.indexOf(currentLetter);
      if (idx === -1 || idx + 1 >= this.letters.length) return null;
      return this.letters[idx + 1];
    }

    goPrev() {
      if (this.state.mode === "sequential") {
        if (this.state.seqIndex > 0) {
          this.state.seqIndex -= 1;
          return true;
        }
        return false;
      } else {
        const last = this.state.alphaHistory.pop();
        if (last) {
          this.state.alphaLetter = last.letter;
          this.state.alphaQueues[last.letter] = last.prevQueue;
          return true;
        }
        // Rotate last item to front if no history
        const q = this.ensureAlphaQueue(this.state.alphaLetter);
        if (q.length > 1) {
          q.unshift(q.pop());
          return true;
        }
        return false;
      }
    }

    goNextWithoutMarking() {
      if (this.state.mode === "sequential") {
        if (this.state.seqIndex < this.records.length - 1) {
          this.state.seqIndex += 1;
          return true;
        }
        return false;
      } else {
        const q = this.ensureAlphaQueue(this.state.alphaLetter);
        if (q.length > 1) {
          q.push(q.shift());
          return true;
        }
        return false;
      }
    }

    toggleBookmark(id) {
      if (!id) return false;
      if (this.state.bookmarks.includes(id)) {
        this._removeVal(this.state.bookmarks, id);
        return false;
      } else {
        this.state.bookmarks.push(id);
        return true;
      }
    }

    jumpToWord(id) {
      const rec = this.byId.get(id);
      if (!rec) return false;
      if (this.state.mode === "sequential") {
        const idx = this.records.findIndex((r) => r.id === id);
        if (idx !== -1) this.state.seqIndex = idx;
      } else {
        const lt = rec.alphabetical_group;
        this.state.alphaLetter = lt;
        const q = this.ensureAlphaQueue(lt);
        const existingIdx = q.indexOf(id);
        if (existingIdx !== -1) q.splice(existingIdx, 1);
        q.unshift(id);
      }
      return true;
    }

    getLetterStats(letter) {
      const items = this.groups.get(letter) || [];
      const remSet = new Set(this.state.remembered);
      const remCount = items.filter((r) => remSet.has(r.id)).length;
      const isCompleted = this.state.completedGroups.includes(letter);
      return { total: items.length, remembered: remCount, completed: isCompleted };
    }
  }

  // Export for Node.js automated tests
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { VocabEngine, shuffleArray };
    return;
  }

  // ==================== BROWSER UI CONTROLLER ====================
  let engine = null;
  let isFlipped = false;
  let activeCollectionTab = "all";
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2300);
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(engine.exportState()));
    } catch (e) {
      console.warn("Could not save progress to localStorage:", e);
    }
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        engine.loadState(JSON.parse(raw));
      }
    } catch (e) {
      console.warn("Could not read saved progress:", e);
    }
  }

  function setFlipped(val) {
    isFlipped = Boolean(val);
    $("flashcard").classList.toggle("flipped", isFlipped);
    $("btn-reveal").textContent = isFlipped ? "Show Front" : "Reveal";
  }

  function preloadImages(cards) {
    for (const c of cards) {
      if (c.original_page_image) {
        const im = new Image();
        im.src = c.original_page_image;
      }
      if (c.illustration_image) {
        const im2 = new Image();
        im2.src = c.illustration_image;
      }
    }
  }

  function renderAlphaQuickBar() {
    const bar = $("alpha-quick-bar");
    if (engine.state.mode !== "random_alpha") {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    bar.innerHTML = "";
    for (const lt of engine.letters) {
      const btn = document.createElement("button");
      btn.className = "alpha-chip";
      if (lt === engine.state.alphaLetter) btn.classList.add("active");
      if (engine.state.completedGroups.includes(lt)) btn.classList.add("done");
      btn.textContent = lt;
      btn.title = `Jump to letter ${lt}`;
      btn.addEventListener("click", () => {
        engine.selectLetter(lt);
        saveProgress();
        setFlipped(false);
        render();
        showToast(`Switched to letter ${lt}`);
      });
      bar.appendChild(btn);
    }
  }

  function render() {
    const mode = engine.state.mode;
    $("btn-mode-seq").classList.toggle("active", mode === "sequential");
    $("btn-mode-seq").setAttribute("aria-selected", String(mode === "sequential"));
    $("btn-mode-alpha").classList.toggle("active", mode === "random_alpha");
    $("btn-mode-alpha").setAttribute("aria-selected", String(mode === "random_alpha"));

    const remCount = engine.state.remembered.length;
    const diffCount = engine.state.difficult.length;
    const bmCount = engine.state.bookmarks.length;
    $("overall-stats").textContent = `✓ ${remCount} · ★ ${bmCount} · ! ${diffCount}`;
    $("header-subtitle").textContent = `${engine.records.length} words · Offline ready`;

    renderAlphaQuickBar();

    const card = engine.getCurrentCard();
    if (!card) {
      $("card-wrapper").classList.add("hidden");
      $("empty-state").classList.remove("hidden");
      if (mode === "sequential") {
        $("session-context").textContent = "Sequential · Complete";
        $("session-counter").textContent = `${engine.records.length} / ${engine.records.length}`;
        $("progress-fill").style.width = "100%";
        $("empty-title").textContent = "Sequential Deck Complete!";
        $("empty-desc").textContent = `You went through all ${engine.records.length} entries across both books.`;
        $("btn-empty-primary").textContent = "Start A–Z Random Mode";
        $("btn-empty-secondary").textContent = "Restart Sequential";
      } else {
        $("session-context").textContent = `Letter ${engine.state.alphaLetter} · Complete`;
        $("session-counter").textContent = "0 remaining";
        $("progress-fill").style.width = "100%";
        $("empty-title").textContent = "All Alphabetical Groups Complete!";
        $("empty-desc").textContent = "You have completed every A–Z letter group.";
        $("btn-empty-primary").textContent = "Restart From Letter A";
        $("btn-empty-secondary").textContent = "Switch to Sequential";
      }
      return;
    }

    $("empty-state").classList.add("hidden");
    $("card-wrapper").classList.remove("hidden");

    // Progress bar & header metadata
    if (mode === "sequential") {
      const pos = engine.state.seqIndex + 1;
      const total = engine.records.length;
      $("session-context").textContent = `Sequential · Book ${card.book_number}`;
      $("session-counter").textContent = `${pos} / ${total}`;
      $("progress-fill").style.width = `${(pos / total) * 100}%`;
    } else {
      const lt = engine.state.alphaLetter;
      const q = engine.ensureAlphaQueue(lt);
      const totalInLetter = engine.groups.get(lt).length;
      const doneInLetter = totalInLetter - q.length;
      $("session-context").textContent = `A–Z Random · Group ${lt}`;
      $("session-counter").textContent = `${doneInLetter}/${totalInLetter} done (${q.length} left)`;
      $("progress-fill").style.width = `${(doneInLetter / Math.max(1, totalInLetter)) * 100}%`;
    }

    // Front face
    $("card-headword").textContent = card.headword;
    $("card-pron").textContent = card.pronunciation || "";
    $("card-pos").textContent = card.part_of_speech || "";
    $("card-book-tag").textContent = `Book ${card.book_number} · p.${card.original_page_number}`;
    $("back-word-tag").textContent = card.headword;
    $("back-book-tag").textContent = `Book ${card.book_number} · p.${card.original_page_number}`;

    // Status tag
    const statusTag = $("card-status-tag");
    statusTag.className = "tag tag-status";
    if (engine.state.remembered.includes(card.id)) {
      statusTag.textContent = "Remembered";
      statusTag.classList.add("is-rem");
    } else if (engine.state.difficult.includes(card.id)) {
      statusTag.textContent = "Difficult";
      statusTag.classList.add("is-diff");
    } else {
      statusTag.classList.add("hidden");
    }

    // Bookmark stars
    const isBm = engine.state.bookmarks.includes(card.id);
    for (const btnId of ["btn-bookmark", "btn-bookmark-back"]) {
      const b = $(btnId);
      b.textContent = isBm ? "★" : "☆";
      b.classList.toggle("active", isBm);
    }

    // Front illustration
    const illusWrap = $("front-illus-wrap");
    const illusImg = $("card-illus");
    const toggleBtn = $("btn-toggle-illus");
    if (card.illustration_image) {
      toggleBtn.classList.remove("hidden");
      toggleBtn.textContent = engine.state.showIllustration ? "Hide Cartoon" : "Show Cartoon";
      if (engine.state.showIllustration) {
        illusWrap.classList.remove("hidden");
        illusImg.src = card.illustration_image;
        illusImg.alt = `Cartoon illustration for ${card.headword}`;
      } else {
        illusWrap.classList.add("hidden");
      }
    } else {
      toggleBtn.classList.add("hidden");
      illusWrap.classList.add("hidden");
    }

    // Back original page image
    $("card-back-img").src = card.original_page_image;
    $("card-back-img").alt = `Original PDF page for ${card.headword} (Book ${card.book_number}, page ${card.original_page_number})`;

    preloadImages(engine.getUpcomingCards(2));
  }

  function handleSwipeRight() {
    const res = engine.markRemembered();
    saveProgress();
    setFlipped(false);
    render();
    if (res.action === "letter_completed") {
      showToast(`Completed ${res.finishedLetter}! Moving to ${res.nextLetter}.`);
    } else if (res.action === "all_letters_completed") {
      showToast(`Completed ${res.finishedLetter}! All A–Z groups done!`);
    }
  }

  function handleSwipeLeft() {
    const res = engine.markDifficult();
    saveProgress();
    setFlipped(false);
    render();
    if (res.action === "difficult_requeued") {
      showToast("Marked Difficult — sent to end of queue");
    }
  }

  function openModal(id) {
    $(id).classList.remove("hidden");
  }

  function closeModal(id) {
    $(id).classList.add("hidden");
  }

  function anyModalOpen() {
    return Boolean(document.querySelector(".modal:not(.hidden)"));
  }

  function renderLetterModal() {
    const grid = $("letter-grid");
    grid.innerHTML = "";
    for (const lt of engine.letters) {
      const stats = engine.getLetterStats(lt);
      const tile = document.createElement("button");
      tile.className = "letter-tile";
      if (engine.state.mode === "random_alpha" && engine.state.alphaLetter === lt) {
        tile.classList.add("active");
      }
      if (stats.completed) tile.classList.add("completed");
      tile.innerHTML = `<span class="lt-char">${lt}</span><span class="lt-stat">${stats.remembered}/${stats.total}</span>`;
      tile.addEventListener("click", () => {
        engine.selectLetter(lt);
        saveProgress();
        setFlipped(false);
        closeModal("modal-letters");
        render();
        showToast(`Studying letter ${lt}`);
      });
      grid.appendChild(tile);
    }
  }

  function renderCollectionsModal() {
    const query = ($("search-input").value || "").trim().toLowerCase();
    const bookFilter = $("filter-book").value;

    const bmSet = new Set(engine.state.bookmarks);
    const diffSet = new Set(engine.state.difficult);
    const remSet = new Set(engine.state.remembered);

    $("count-all").textContent = engine.records.length;
    $("count-bookmarks").textContent = bmSet.size;
    $("count-difficult").textContent = diffSet.size;
    $("count-remembered").textContent = remSet.size;

    const filtered = engine.records.filter((r) => {
      if (bookFilter !== "all" && String(r.book_number) !== bookFilter) return false;
      if (activeCollectionTab === "bookmarks" && !bmSet.has(r.id)) return false;
      if (activeCollectionTab === "difficult" && !diffSet.has(r.id)) return false;
      if (activeCollectionTab === "remembered" && !remSet.has(r.id)) return false;
      if (query) {
        const hay = `${r.headword} ${r.pronunciation} book ${r.book_number} p.${r.original_page_number}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const list = $("collection-list");
    list.innerHTML = "";
    if (!filtered.length) {
      list.innerHTML = `<p class="modal-note" style="padding:12px 0;text-align:center;">No matching words found.</p>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const r of filtered.slice(0, 200)) {
      const row = document.createElement("div");
      row.className = "col-item";
      const badges = [];
      if (bmSet.has(r.id)) badges.push(`<span class="tag" style="background:#fef9c3;color:#854d0e;">★</span>`);
      if (remSet.has(r.id)) badges.push(`<span class="tag tag-status is-rem">✓</span>`);
      if (diffSet.has(r.id)) badges.push(`<span class="tag tag-status is-diff">!</span>`);

      row.innerHTML = `
        <div class="col-main">
          <span class="col-word">${r.headword} <small style="font-weight:500;color:#64748b;">${r.pronunciation || ""} ${r.part_of_speech || ""}</small></span>
          <span class="col-sub">Book ${r.book_number} · Page ${r.original_page_number} · Group ${r.alphabetical_group}</span>
        </div>
        <div class="col-badges">${badges.join("")}</div>
      `;
      row.addEventListener("click", () => {
        engine.jumpToWord(r.id);
        saveProgress();
        setFlipped(false);
        closeModal("modal-collections");
        render();
        showToast(`Jumped to ${r.headword}`);
      });
      frag.appendChild(row);
    }
    if (filtered.length > 200) {
      const more = document.createElement("p");
      more.className = "modal-note";
      more.style.textAlign = "center";
      more.textContent = `Showing first 200 of ${filtered.length} matches. Refine search to narrow results.`;
      frag.appendChild(more);
    }
    list.appendChild(frag);
  }

  function renderSettingsModal() {
    $("stat-total").textContent = engine.records.length;
    $("stat-rem").textContent = engine.state.remembered.length;
    $("stat-diff").textContent = engine.state.difficult.length;
    $("stat-bm").textContent = engine.state.bookmarks.length;
  }

  // Touch & Mouse Swipe handling
  function setupSwipeGestures() {
    const wrapper = $("card-wrapper");
    const cardEl = $("flashcard");
    const badgeLeft = $("swipe-badge-left");
    const badgeRight = $("swipe-badge-right");

    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dragging = false;
    let lockedHorizontal = false;

    function onStart(x, y, target) {
      if (target && target.closest("button")) return;
      startX = x;
      startY = y;
      dx = 0;
      dragging = true;
      lockedHorizontal = false;
    }

    function onMove(x, y) {
      if (!dragging) return;
      const curDx = x - startX;
      const curDy = y - startY;
      if (!lockedHorizontal) {
        if (Math.abs(curDx) < 10 && Math.abs(curDy) < 10) return;
        if (Math.abs(curDy) > Math.abs(curDx)) {
          dragging = false;
          return;
        }
        lockedHorizontal = true;
        cardEl.classList.add("dragging");
      }
      dx = curDx;
      const rot = dx * 0.04;
      const flipTransform = isFlipped ? " rotateY(180deg)" : "";
      cardEl.style.transform = `translateX(${dx}px) rotate(${rot}deg)${flipTransform}`;

      const ratio = Math.min(1, Math.abs(dx) / 95);
      badgeRight.style.opacity = dx > 15 ? String(ratio) : "0";
      badgeLeft.style.opacity = dx < -15 ? String(ratio) : "0";
    }

    function onEnd() {
      if (!dragging) return;
      dragging = false;
      cardEl.classList.remove("dragging");
      cardEl.style.transform = "";
      badgeLeft.style.opacity = "0";
      badgeRight.style.opacity = "0";

      if (lockedHorizontal && Math.abs(dx) >= 85) {
        if (dx > 0) handleSwipeRight();
        else handleSwipeLeft();
      }
      lockedHorizontal = false;
      dx = 0;
    }

    wrapper.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });

    wrapper.addEventListener("touchmove", (e) => {
      if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    wrapper.addEventListener("touchend", onEnd);
    wrapper.addEventListener("touchcancel", onEnd);

    // Click card body to flip (ignore buttons)
    cardEl.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      setFlipped(!isFlipped);
    });
  }

  function setupEvents() {
    // Mode switching
    $("btn-mode-seq").addEventListener("click", () => {
      engine.setMode("sequential");
      saveProgress();
      setFlipped(false);
      render();
    });

    $("btn-mode-alpha").addEventListener("click", () => {
      engine.setMode("random_alpha");
      saveProgress();
      setFlipped(false);
      render();
    });

    // Controls
    $("btn-reveal").addEventListener("click", () => setFlipped(!isFlipped));
    $("btn-remembered").addEventListener("click", handleSwipeRight);
    $("btn-difficult").addEventListener("click", handleSwipeLeft);
    $("btn-prev").addEventListener("click", () => {
      if (engine.goPrev()) {
        saveProgress();
        setFlipped(false);
        render();
      }
    });
    $("btn-next").addEventListener("click", () => {
      if (engine.goNextWithoutMarking()) {
        saveProgress();
        setFlipped(false);
        render();
      }
    });

    // Bookmarks
    const toggleBm = () => {
      const card = engine.getCurrentCard();
      if (!card) return;
      const added = engine.toggleBookmark(card.id);
      saveProgress();
      render();
      showToast(added ? `Bookmarked ${card.headword}` : `Removed bookmark`);
    };
    $("btn-bookmark").addEventListener("click", toggleBm);
    $("btn-bookmark-back").addEventListener("click", toggleBm);

    // Toggle cartoon hint on front
    $("btn-toggle-illus").addEventListener("click", () => {
      engine.state.showIllustration = !engine.state.showIllustration;
      saveProgress();
      render();
    });

    // Zoom back page
    $("btn-zoom-page").addEventListener("click", () => {
      const card = engine.getCurrentCard();
      if (!card) return;
      $("zoom-img").src = card.original_page_image;
      openModal("modal-zoom");
    });

    // Empty state actions
    $("btn-empty-primary").addEventListener("click", () => {
      if (engine.state.mode === "sequential") {
        engine.setMode("random_alpha");
      } else {
        engine.selectLetter(engine.letters[0], true);
      }
      saveProgress();
      setFlipped(false);
      render();
    });

    $("btn-empty-secondary").addEventListener("click", () => {
      if (engine.state.mode === "sequential") {
        engine.state.seqIndex = 0;
      } else {
        engine.setMode("sequential");
      }
      saveProgress();
      setFlipped(false);
      render();
    });

    // Modals open/close
    $("btn-open-letters").addEventListener("click", () => {
      renderLetterModal();
      openModal("modal-letters");
    });
    $("btn-open-collections").addEventListener("click", () => {
      renderCollectionsModal();
      openModal("modal-collections");
      setTimeout(() => $("search-input").focus(), 60);
    });
    $("btn-open-settings").addEventListener("click", () => {
      renderSettingsModal();
      openModal("modal-settings");
    });

    document.querySelectorAll("[data-close]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.getAttribute("data-close")));
    });

    // Search & collection tabs
    $("search-input").addEventListener("input", renderCollectionsModal);
    $("filter-book").addEventListener("change", renderCollectionsModal);
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeCollectionTab = btn.getAttribute("data-tab");
        renderCollectionsModal();
      });
    });

    // Backup / Restore / Reset
    $("btn-export-progress").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(engine.exportState(), null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vocab_progress_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Backup JSON downloaded");
    });

    $("input-import-progress").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!engine.loadState(parsed)) throw new Error("Invalid format");
          saveProgress();
          setFlipped(false);
          renderSettingsModal();
          render();
          showToast("Progress restored successfully!");
        } catch (err) {
          showToast("Invalid backup JSON file");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    $("btn-reshuffle-letter").addEventListener("click", () => {
      engine.selectLetter(engine.state.alphaLetter, true);
      saveProgress();
      setFlipped(false);
      closeModal("modal-settings");
      render();
      showToast(`Reshuffled letter ${engine.state.alphaLetter}`);
    });

    $("btn-reset-seq").addEventListener("click", () => {
      engine.state.mode = "sequential";
      engine.state.seqIndex = 0;
      saveProgress();
      setFlipped(false);
      closeModal("modal-settings");
      render();
      showToast("Sequential mode reset to card 1");
    });

    $("btn-reset-all").addEventListener("click", () => {
      if (!confirm("Reset all saved progress, bookmarks, and completed groups?")) return;
      engine.state = engine.createDefaultState();
      saveProgress();
      setFlipped(false);
      renderSettingsModal();
      render();
      showToast("All progress cleared");
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal:not(.hidden)").forEach((m) => m.classList.add("hidden"));
        return;
      }
      if (anyModalOpen() || e.target.tagName === "INPUT" || e.target.tagName === "SELECT") {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped(!isFlipped);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSwipeRight();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSwipeLeft();
      } else if (e.key === "p" || e.key === "P") {
        if (engine.goPrev()) {
          saveProgress();
          setFlipped(false);
          render();
        }
      } else if (e.key === "n" || e.key === "N") {
        if (engine.goNextWithoutMarking()) {
          saveProgress();
          setFlipped(false);
          render();
        }
      } else if (e.key === "b" || e.key === "B") {
        toggleBm();
      } else if (e.key === "/") {
        e.preventDefault();
        renderCollectionsModal();
        openModal("modal-collections");
        setTimeout(() => $("search-input").focus(), 50);
      }
    });

    setupSwipeGestures();
  }

  async function loadVocabularyData() {
    // Prefer fetching vocabulary.json when running over HTTP/HTTPS (local server or PWA)
    if (window.location.protocol.startsWith("http")) {
      try {
        const resp = await fetch("vocabulary.json", { cache: "no-cache" });
        if (resp.ok) return await resp.json();
      } catch (e) {
        console.warn("fetch(vocabulary.json) failed, falling back to bundled data:", e);
      }
    }
    if (Array.isArray(window.VOCAB_DATA) && window.VOCAB_DATA.length > 0) {
      return window.VOCAB_DATA;
    }
    throw new Error("Could not load vocabulary.json");
  }

  async function init() {
    try {
      const records = await loadVocabularyData();
      engine = new VocabEngine(records);
      window.vocabEngine = engine;
      loadProgress();
      setupEvents();
      render();

      // Register offline service worker when served via HTTP/HTTPS
      if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
        navigator.serviceWorker.register("sw.js").catch(() => {});
      }
    } catch (err) {
      $("card-headword").textContent = "Load Error";
      $("header-subtitle").textContent = String(err.message || err);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
