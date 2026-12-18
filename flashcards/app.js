const app = document.getElementById('app');
const card = document.getElementById('card');
const front = document.getElementById('front');
const back = document.getElementById('back');
const progressEl = document.getElementById('progress');
const slide = document.getElementById('slide');
const under = document.getElementById('under');
const lamp = document.getElementById('lamp');
let lampTimer;
let nextPreview;
let drag;
let suppressClick = false;
const toast = document.getElementById('toast');
const modeSelect = document.getElementById('modeSelect');
const continentBtn = document.getElementById('continentBtn');
const continentPanel = document.getElementById('continentPanel');
const continentDropdown = document.getElementById('continentDropdown');
const microstateToggle = document.getElementById('microstateToggle');

const wrongBtn = document.getElementById('wrongBtn');
const rightBtn = document.getElementById('rightBtn');
const flipBtn = document.getElementById('flipBtn');
const backBtn = document.getElementById('backBtn');
const freezeBtn = document.getElementById('freezeBtn');

const countrySearch = document.getElementById('countrySearch');
const searchResults = document.getElementById('searchResults');
const searchToggle = document.getElementById('searchToggle');

const scoreModal = document.getElementById('scoreModal');
const scoreModalTitle = document.getElementById('scoreModalTitle');
const scoreModalList = document.getElementById('scoreModalList');
const clearListBtn = document.getElementById('clearListBtn');
const rightScoreEl = document.getElementById('rightScore');
const wrongScoreEl = document.getElementById('wrongScore');

const MODE_STORAGE_KEY = 'geolearn.mode';
const CONTINENT_STORAGE_KEY = 'geolearn.continent';
const MICROSTATE_STORAGE_KEY = 'geolearn.includeMicrostates';
const WRONG_CODES_KEY = 'geolearn.wrongCodes';
const RIGHT_CODES_KEY = 'geolearn.rightCodes';
const FREEZE_KEY = 'geolearn.freeze';
let freezeMode = localStorage.getItem(FREEZE_KEY) === 'true';
const ALL_CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
let mode = localStorage.getItem(MODE_STORAGE_KEY) || 'outlines';

// Backward compat: old value was a single string like "all" or "Europe"
let selectedContinents = (() => {
  const raw = localStorage.getItem(CONTINENT_STORAGE_KEY);
  if (!raw) return [...ALL_CONTINENTS];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  // Old single-string format
  return raw === 'all' ? [...ALL_CONTINENTS] : [raw];
})();

let includeMicrostates = localStorage.getItem(MICROSTATE_STORAGE_KEY) !== 'false';
let allCards = [];
let cards = [];
let i = 0;
let wrongCodes = new Set(JSON.parse(localStorage.getItem(WRONG_CODES_KEY) || '[]'));
let rightCodes = new Set(JSON.parse(localStorage.getItem(RIGHT_CODES_KEY) || '[]'));
let flipped = false;
let renderedCode = null;
let gradingInProgress = false;
let cardsLoaded = false;
let initError = null;
let activeGradeToken = 0;
let toastTimer = null;
let codeToIndex = new Map();
let emojiMap = new Map();
let activeModalType = null;
let searchMatches = [];
let searchActiveIndex = 0;
let history = [];
let passSize = 0;
let passIndex = 0;
const mobileSearchMedia = window.matchMedia('(max-width: 768px)');

if (!['outlines', 'flags', 'capitals'].includes(mode)) {
  mode = 'outlines';
}

function norm(s) {
  return String(s || '').toLowerCase().trim();
}

function hasCards() {
  return cardsLoaded && cards.length > 0;
}

function isDeckComplete() {
  return cardsLoaded && !initError && cards.length === 0;
}

function getFilterEligibleCodes() {
  const allSelected = selectedContinents.length === ALL_CONTINENTS.length;
  return allCards
    .filter((c) => {
      if (!allSelected && !selectedContinents.includes(c.continent)) return false;
      if (!includeMicrostates && c.microstate) return false;
      return true;
    })
    .map((c) => c.code);
}

function getFilteredScoreCodes(sourceSet) {
  const eligibleCodes = new Set(getFilterEligibleCodes());
  return [...sourceSet].filter((code) => eligibleCodes.has(code));
}

function getFilteredScoreCount(sourceSet) {
  return getFilteredScoreCodes(sourceSet).length;
}

function resetPassProgress() {
  passSize = cards.length;
  passIndex = 0;
}

function setGameplayEnabled(enabled) {
  wrongBtn.disabled = !enabled;
  rightBtn.disabled = !enabled;
  flipBtn.disabled = !enabled;
}

function cancelPendingGrade() {
  light('');
  activeGradeToken += 1;
  gradingInProgress = false;
  resetCardVisualState();
}

function scoreMatch(cardItem, query) {
  const q = norm(query);
  if (!q) return -1;

  const code = norm(cardItem.code);
  const name = norm(cardItem.name);

  if (code === q) return 1000;
  if (name === q) return 950;
  if (name.startsWith(q)) return 800 - (name.length - q.length);
  if (code.startsWith(q)) return 760;
  if (name.includes(q)) return 650 - name.indexOf(q);

  // lightweight fuzzy: query chars in order inside name
  let qi = 0;
  for (const ch of name) {
    if (ch === q[qi]) qi += 1;
    if (qi === q.length) return 400;
  }
  return -1;
}

function persistCodes() {
  localStorage.setItem(WRONG_CODES_KEY, JSON.stringify([...wrongCodes]));
  localStorage.setItem(RIGHT_CODES_KEY, JSON.stringify([...rightCodes]));
}

function trackCode(code, ok) {
  if (freezeMode) return;
  if (ok) {
    rightCodes.add(code);
    wrongCodes.delete(code);
  } else {
    wrongCodes.add(code);
    rightCodes.delete(code);
  }
  persistCodes();
}

function clearFilteredCorrectCodes() {
  const eligibleCodes = new Set(getFilterEligibleCodes());
  let removed = 0;

  for (const code of [...rightCodes]) {
    if (!eligibleCodes.has(code)) continue;
    rightCodes.delete(code);
    removed += 1;
  }

  if (removed === 0) return false;

  persistCodes();
  cancelPendingGrade();
  applyFilters();
  showToast(removed === 1 ? 'Cleared 1 correct card' : `Cleared ${removed} correct cards`);
  return true;
}

function clearFilteredScoreCodes(type) {
  const targetSet = type === 'right' ? rightCodes : wrongCodes;
  const filteredCodes = getFilteredScoreCodes(targetSet);

  if (filteredCodes.length === 0) return false;

  for (const code of filteredCodes) {
    targetSet.delete(code);
  }

  persistCodes();
  cancelPendingGrade();
  applyFilters();
  showToast(
    filteredCodes.length === 1
      ? `Cleared 1 ${type === 'right' ? 'correct' : 'wrong'} card`
      : `Cleared ${filteredCodes.length} ${type === 'right' ? 'correct' : 'wrong'} cards`
  );
  return true;
}

function openScoreModal(type) {
  activeModalType = type;
  const codes = getFilteredScoreCodes(type === 'right' ? rightCodes : wrongCodes);
  scoreModalTitle.textContent = type === 'right' ? 'Right Answers' : 'Wrong Answers';

  if (codes.length === 0) {
    scoreModalList.innerHTML = '<li><span class="empty-msg">No countries yet.</span></li>';
  } else {
    const sorted = [...codes]
      .map((code) => {
        const c = allCards.find((x) => x.code === code) || cards.find((x) => x.code === code);
        return { code, name: c ? c.name : code, emoji: c ? c.emoji : '' };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    scoreModalList.innerHTML = sorted
      .map((x) => `<li><span class="flag-emoji">${x.emoji}</span> <span class="modal-name">${x.name}</span><button class="remove-btn" data-code="${x.code}" aria-label="Remove ${x.name}">&times;</button></li>`)
      .join('');
  }

  scoreModal.showModal();
}

function hideSearchResults() {
  searchResults.classList.add('hidden');
  searchResults.innerHTML = '';
  searchMatches = [];
  searchActiveIndex = 0;
}

function setMobileSearchOpen(open, { focus = false } = {}) {
  app.classList.toggle('search-open', open);
  searchToggle.setAttribute('aria-expanded', String(open));
  searchToggle.setAttribute('aria-label', open ? 'Close country search' : 'Open country search');

  if (!open) {
    hideSearchResults();
    if (document.activeElement === countrySearch) {
      countrySearch.blur();
    }
    return;
  }

  if (focus) {
    countrySearch.focus();
  }
}

function closeMobileSearch() {
  if (mobileSearchMedia.matches) {
    setMobileSearchOpen(false);
  }
}

function jumpToCountry(code) {
  if (!hasCards()) return;

  const target = codeToIndex.get(code);
  if (target === undefined) return;

  cancelPendingGrade();
  i = target;
  passIndex = target;
  flipped = false;
  resetCardVisualState();
  hideSearchResults();
  render();
  closeMobileSearch();
}

function renderSearchResults() {
  if (!searchMatches.length) {
    hideSearchResults();
    return;
  }

  searchResults.innerHTML = searchMatches
    .map((m, idx) => `
      <li class="${idx === searchActiveIndex ? 'active' : ''}" data-code="${m.code}">
        <span>${m.name}</span>
        <span class="code">${m.code}</span>
      </li>
    `)
    .join('');

  searchResults.classList.remove('hidden');
}

function applyFilters() {
  const prevCard = cards[i];
  const allSelected = selectedContinents.length === ALL_CONTINENTS.length;
  cards = allCards.filter((c) => {
    if (rightCodes.has(c.code)) return false;
    if (!allSelected && !selectedContinents.includes(c.continent)) return false;
    if (!includeMicrostates && c.microstate) return false;
    return true;
  });
  if (cards.length > 1) {
    shuffle(cards);
  }
  codeToIndex = new Map(cards.map((c, idx) => [c.code, idx]));
  // Stay on the same card if it's still in the filtered deck
  if (prevCard) {
    const newIdx = codeToIndex.get(prevCard.code);
    i = newIdx !== undefined ? newIdx : 0;
  } else {
    i = 0;
  }
  resetPassProgress();
  passIndex = i;
  render();
}

function light(result) {
  clearTimeout(lampTimer);
  lamp.className = result;
  if (result) lampTimer = setTimeout(() => lamp.className = '', 650);
}

function shuffle(arr) {
  for (let j = arr.length - 1; j > 0; j--) {
    const k = Math.floor(Math.random() * (j + 1));
    [arr[j], arr[k]] = [arr[k], arr[j]];
  }
  return arr;
}

function showToast(msg, { grading = false } = {}) {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }

  toast.textContent = msg;
  toast.classList.toggle('grading', grading);
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    toastTimer = null;
  }, 900);
}

function flagImage(src, name) {
  return `<img class="flag-img" alt="Flag of ${name}" src="${src}"/>`;
}

function frontContent(c) {
  if (mode === 'flags') {
    return `<div class="visual">${flagImage(c.flagPath, c.name)}</div><div class="label">Tap to reveal</div>`;
  }
  if (mode === 'capitals') {
    return `<div class="label top">${c.name}</div><div class="visual">${flagImage(c.flagPath, c.name)}</div><div class="label muted">Tap to reveal capital</div>`;
  }
  return `<div class="visual"><img alt="Country outline" src="${c.path}"/></div><div class="label">Tap to reveal</div>`;
}

function backContent(c) {
  if (mode === 'flags') {
    return `<div class="visual">${flagImage(c.flagPath, c.name)}</div><div class="label">${c.name}</div>`;
  }
  if (mode === 'capitals') {
    return `<div class="label top">${c.name}</div><div class="visual">${flagImage(c.flagPath, c.name)}</div><div class="label">${c.capital || 'Unknown capital'}</div>`;
  }
  return `<div class="visual"><img alt="Country outline" src="${c.path}"/></div><div class="label">${c.name}</div>`;
}

const completion = '<div class="complete-state"><div class="label top">Congratulations!</div><div class="label muted complete-subtitle">Reset your Correct List or select a new filter to see more cards.</div><button type="button" class="btn neutral complete-reset-btn" data-action="clear-filtered-correct">Clear Correct List</button></div>';

function render() {
  if (hasCards() && (i >= cards.length || i < 0)) i = 0;
  const currentCode = hasCards() ? cards[i].code : null;
  if (currentCode !== renderedCode) {
    resetCardVisualState();
    renderedCode = currentCode;
  }

  backBtn.disabled = history.length === 0;
  if (!hasCards()) {
    under.replaceChildren();
    progressEl.textContent = passSize > 0 ? `${passSize} / ${passSize}` : '0 / 0';
    rightScoreEl.textContent = `✓ ${getFilteredScoreCount(rightCodes)}`;
    wrongScoreEl.textContent = `✕ ${getFilteredScoreCount(wrongCodes)}`;
    setGameplayEnabled(false);

    if (initError) {
      front.innerHTML = '<div class="label">Unable to load cards</div>';
      back.innerHTML = '<div class="label">Please refresh to retry</div>';
      card.classList.remove('flipped');
    } else if (isDeckComplete()) {
      front.innerHTML = completion;
      back.replaceChildren();
      card.classList.remove('flipped');
      resetCardVisualState();
    }
    return;
  }

  setGameplayEnabled(true);
  const c = cards[i];
  // Prepare the next face before a gesture, including the start of a new pass.
  nextPreview = cards[i + 1] ?? shuffle(cards.slice(0, i))[0] ?? c;
  under.innerHTML = frontContent(nextPreview);
  front.innerHTML = frontContent(c);
  back.innerHTML = backContent(c);
  card.classList.toggle('flipped', flipped);

  const progressText = `${Math.min(passIndex + 1, passSize || cards.length)} / ${passSize || cards.length}`;
  const rightText = `✓ ${getFilteredScoreCount(rightCodes)}`;
  const wrongText = `✕ ${getFilteredScoreCount(wrongCodes)}`;
  if (progressEl.textContent !== progressText) progressEl.textContent = progressText;
  if (rightScoreEl.textContent !== rightText) rightScoreEl.textContent = rightText;
  if (wrongScoreEl.textContent !== wrongText) wrongScoreEl.textContent = wrongText;
}

function nextCard(removeCurrent) {
  if (removeCurrent) cards.splice(i, 1);
  else i++;
  passIndex++;
  if (i >= cards.length) {
    cards = shuffle(cards.filter(c => !rightCodes.has(c.code)));
    const first = cards.indexOf(nextPreview);
    if (first > 0) [cards[0], cards[first]] = [cards[first], cards[0]];
    i = 0;
    if (cards.length) resetPassProgress();
  }
  codeToIndex = new Map(cards.map((c, idx) => [c.code, idx]));
  resetCardVisualState();
  render();
}

function goBack() {
  if (!history.length) return;

  cancelPendingGrade();
  const code = history.pop();

  // Re-insert the card if it was removed (marked correct)
  if (!codeToIndex.has(code)) {
    const original = allCards.find((c) => c.code === code);
    if (!original) return;
    cards.splice(i, 0, original);
    codeToIndex = new Map(cards.map((c, idx) => [c.code, idx]));
  }

  const target = codeToIndex.get(code);
  if (target !== undefined) i = target;
  passIndex = Math.max(passIndex - 1, 0);

  flipped = false;
  resetCardVisualState();
  render();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The pause includes the 220ms flip, leaving the answer readable before exit.
const ANSWER_PREVIEW_MS = 700;

async function grade(ok, swipeDx = null) {
  if (!hasCards() || gradingInProgress || drag) return;
  gradingInProgress = true;
  const gradeToken = ++activeGradeToken;
  const removeCurrent = !freezeMode && ok;
  history.push(cards[i].code);
  trackCode(cards[i].code, ok);

  const current = cards[i];
  const result = ok ? 'Correct!' : 'Wrong';
  light(ok ? 'right' : 'wrong');
  try {
    if (swipeDx === null) {
      flipped = true;
      showToast(result, { grading: true });
      render();
      await sleep(ANSWER_PREVIEW_MS);
    } else {
      const answer = mode === 'capitals' ? current.capital || 'Unknown capital' : current.name;
      showToast(result + ' · ' + answer, { grading: true });
      const exit = Math.sign(swipeDx) * (innerWidth + slide.offsetHeight / 3);
      slide.style.transition = 'transform 240ms cubic-bezier(.25,.55,.6,1)';
      slide.style.transform = motion(exit);
      await Promise.allSettled(slide.getAnimations().map(a => a.finished));
    }
    if (gradeToken === activeGradeToken) nextCard(removeCurrent);
  } finally {
    if (gradeToken === activeGradeToken) gradingInProgress = false;
  }
}

function toggleFlip() {
  if (!hasCards() || gradingInProgress || drag) return;
  flipped = !flipped;
  card.classList.toggle('flipped', flipped);
}

card.addEventListener('click', (e) => {
  if (suppressClick && e.detail) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('[data-action="clear-filtered-correct"]')) {
    clearFilteredCorrectCodes();
    return;
  }
  toggleFlip();
  card.blur();
});

rightBtn.addEventListener('click', () => grade(true));
wrongBtn.addEventListener('click', () => grade(false));
backBtn.addEventListener('click', goBack);
flipBtn.addEventListener('click', toggleFlip);

function syncFreezeButton() {
  freezeBtn.setAttribute('aria-pressed', String(freezeMode));
  freezeBtn.title = freezeMode ? 'Freeze on: grades keep your lists unchanged' : 'Freeze off: grades update your lists';
}
syncFreezeButton();
freezeBtn.addEventListener('click', () => {
  freezeMode = !freezeMode;
  localStorage.setItem(FREEZE_KEY, String(freezeMode));
  syncFreezeButton();
});

window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if ((tag === 'button' && e.key === ' ') || drag || scoreModal.open || tag === 'input' || tag === 'textarea' || tag === 'select') return;

  if (e.key === ' ' || e.key === 'ArrowUp') {
    e.preventDefault();
    toggleFlip();
  } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
    e.preventDefault();
    grade(false);
  } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'f') {
    e.preventDefault();
    grade(true);
  } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'b') {
    e.preventDefault();
    goBack();
  }
});

function resetCardVisualState() {
  under.classList.remove('visible');
  drag = null;
  flipped = false;
  slide.style.transition = card.style.transition = 'none';
  slide.style.transform = '';
  card.classList.remove('flipped');
  void card.offsetHeight;
  card.style.transition = '';
}

function motion(dx) {
  return `translate3d(${dx}px,0,0) rotate(${Math.max(-16, Math.min(16, dx * .045))}deg)`;
}

const SWIPE_DISTANCE = 70;
const TOUCH_EDGE = 8;

slide.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  suppressClick = false;
  if (!hasCards() || gradingInProgress) return;
  drag = { id: e.pointerId, start: e.clientX, startY: e.clientY, dx: 0 };
  card.setPointerCapture(e.pointerId);
});

slide.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.start;
  if (!suppressClick) {
    if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.startY)) return;
    clearTimeout(lampTimer);
    under.classList.add('visible');
    suppressClick = true;
  }
  drag.dx = dx;
  if (cards.length === 1) {
    const complete = dx > 0 && !freezeMode;
    if (complete !== !!under.querySelector('.complete-state')) {
      under.innerHTML = complete ? completion : frontContent(nextPreview);
    }
  }
  slide.style.transition = 'none';
  slide.style.transform = motion(dx);
  lamp.className = Math.abs(dx) < 15 ? '' : dx > 0 ? 'right' : 'wrong';

  // The screen can stop reporting touches before we get a release.
  if (e.pointerType === 'touch' && Math.abs(dx) >= SWIPE_DISTANCE &&
      (dx > 0 ? e.clientX >= innerWidth - TOUCH_EDGE : e.clientX <= TOUCH_EDGE)) {
    endDrag(e);
  }
});

function endDrag(e) {
  if (drag?.id !== e.pointerId) return;
  // Cancellation and capture loss can report stale or zero coordinates.
  const dx = e.type === 'pointerup' ? e.clientX - drag.start : drag.dx;
  drag = null;
  if (!suppressClick) return;
  if ((e.type === 'pointerup' || e.pointerType === 'touch') && Math.abs(dx) >= SWIPE_DISTANCE) {
    grade(dx > 0, dx);
  } else {
    slide.style.transition = 'transform 180ms ease-out';
    slide.style.transform = '';
    light('');
    Promise.allSettled(slide.getAnimations().map(a => a.finished)).then(() => {
      if (!drag && !gradingInProgress) under.classList.remove('visible');
    });
  }
}
slide.addEventListener('pointerup', endDrag);
slide.addEventListener('pointercancel', endDrag);
slide.addEventListener('lostpointercapture', endDrag);

modeSelect.addEventListener('change', () => {
  cancelPendingGrade();
  mode = modeSelect.value;
  localStorage.setItem(MODE_STORAGE_KEY, mode);
  render();
});

function syncContinentCheckboxes() {
  continentPanel.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    if (cb === microstateToggle) {
      cb.checked = includeMicrostates;
    } else {
      cb.checked = selectedContinents.includes(cb.value);
    }
  });
  updateContinentBtnLabel();
}

function updateContinentBtnLabel() {
  if (selectedContinents.length === ALL_CONTINENTS.length) {
    continentBtn.textContent = 'All Continents';
  } else if (selectedContinents.length === 0) {
    continentBtn.textContent = 'No Continents';
  } else if (selectedContinents.length <= 2) {
    continentBtn.textContent = selectedContinents.join(', ');
  } else {
    continentBtn.textContent = `${selectedContinents.length} Continents`;
  }
}

function persistFilters() {
  localStorage.setItem(CONTINENT_STORAGE_KEY, JSON.stringify(selectedContinents));
  localStorage.setItem(MICROSTATE_STORAGE_KEY, String(includeMicrostates));
}

continentBtn.addEventListener('click', () => {
  continentPanel.classList.toggle('hidden');
});

continentPanel.addEventListener('change', (e) => {
  const cb = e.target;
  if (cb === microstateToggle) {
    includeMicrostates = cb.checked;
  } else {
    const val = cb.value;
    if (cb.checked) {
      if (!selectedContinents.includes(val)) selectedContinents.push(val);
    } else {
      selectedContinents = selectedContinents.filter((c) => c !== val);
    }
  }
  cancelPendingGrade();
  persistFilters();
  updateContinentBtnLabel();
  applyFilters();
});

searchToggle.addEventListener('click', () => {
  const shouldOpen = !app.classList.contains('search-open');
  setMobileSearchOpen(shouldOpen, { focus: shouldOpen });
});

countrySearch.addEventListener('focus', () => {
  countrySearch.value = '';
  hideSearchResults();
});

countrySearch.addEventListener('input', () => {
  if (!hasCards()) {
    hideSearchResults();
    return;
  }

  const q = countrySearch.value;
  if (!q.trim()) {
    hideSearchResults();
    return;
  }

  searchMatches = cards
    .map((c) => ({ c, score: scoreMatch(c, q) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
    .slice(0, 8)
    .map((x) => x.c);

  searchActiveIndex = 0;
  renderSearchResults();
});

countrySearch.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    hideSearchResults();
    closeMobileSearch();
    return;
  }

  if (!searchMatches.length) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    searchActiveIndex = (searchActiveIndex + 1) % searchMatches.length;
    renderSearchResults();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    searchActiveIndex = (searchActiveIndex - 1 + searchMatches.length) % searchMatches.length;
    renderSearchResults();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const chosen = searchMatches[searchActiveIndex];
    if (!chosen) return;
    jumpToCountry(chosen.code);
    countrySearch.value = `${chosen.name} (${chosen.code})`;
  }
});

searchResults.addEventListener('mousedown', (e) => {
  const el = e.target instanceof Element ? e.target : null;
  if (!el) return;

  const li = el.closest('li[data-code]');
  if (!li) return;

  const code = li.dataset.code;
  const chosen = searchMatches.find((x) => x.code === code);
  if (!chosen) return;

  jumpToCountry(chosen.code);
  countrySearch.value = `${chosen.name} (${chosen.code})`;
});

rightScoreEl.addEventListener('click', () => openScoreModal('right'));
wrongScoreEl.addEventListener('click', () => openScoreModal('wrong'));

scoreModal.addEventListener('click', (e) => {
  if (e.target === scoreModal) scoreModal.close();

  const removeBtn = e.target.closest('.remove-btn');
  if (!removeBtn) return;
  cancelPendingGrade();
  const code = removeBtn.dataset.code;
  if (activeModalType === 'right') {
    rightCodes.delete(code);
    persistCodes();
    applyFilters();
  } else {
    wrongCodes.delete(code);
    persistCodes();
  }
  render();
  openScoreModal(activeModalType);
});

clearListBtn.addEventListener('click', () => {
  if (!activeModalType) return;
  clearFilteredScoreCodes(activeModalType);
  scoreModalList.innerHTML = '<li><span class="empty-msg">No countries yet.</span></li>';
  render();
});

document.addEventListener('click', (e) => {
  const target = e.target;

  if (target !== countrySearch && !searchResults.contains(target) && !searchToggle.contains(target)) {
    hideSearchResults();
    closeMobileSearch();
  }

  if (!continentDropdown.contains(target)) {
    continentPanel.classList.add('hidden');
  }
});

(async function init() {
  setGameplayEnabled(false);

  try {
    const [cardsRes, countriesRes] = await Promise.all([
      fetch('data/cards.json'),
      fetch('data/countries.json'),
    ]);

    if (!cardsRes.ok) {
      throw new Error(`Failed to load cards: HTTP ${cardsRes.status}`);
    }

    const rawCards = await cardsRes.json();
    if (!Array.isArray(rawCards) || rawCards.length === 0) {
      throw new Error('Cards payload is empty');
    }

    let codeToContinent = new Map();
    let codeToMicrostate = new Map();
    if (countriesRes.ok) {
      const countries = await countriesRes.json();
      emojiMap = new Map(countries.map((c) => [c.code, c.flag || '']));
      codeToContinent = new Map(countries.map((c) => [c.code, c.continent || '']));
      codeToMicrostate = new Map(countries.map((c) => [c.code, !!c.microstate]));
    }

    allCards = shuffle(
      rawCards.map((c) => ({
        code: c.code,
        path: c.shapePath,
        name: c.name,
        capital: c.capital,
        flagPath: c.flagPath,
        emoji: emojiMap.get(c.code) || '',
        continent: codeToContinent.get(c.code) || '',
        microstate: codeToMicrostate.get(c.code) || false,
      }))
    );

    if (!allCards.length) {
      throw new Error('No cards available after processing');
    }

    modeSelect.value = mode;
    syncContinentCheckboxes();
    applyFilters();

    cardsLoaded = true;
    initError = null;
    setGameplayEnabled(true);
    render();
  } catch (err) {
    console.error(err);
    initError = err;
    cardsLoaded = false;
    allCards = [];
    cards = [];
    passSize = 0;
    passIndex = 0;
    codeToIndex = new Map();
    hideSearchResults();
    setGameplayEnabled(false);
    showToast('Could not load cards');
    render();
  }
})();
