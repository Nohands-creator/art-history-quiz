'use strict';

const $ = id => document.getElementById(id);
const screens = ['home', 'quiz', 'results'];
const letters = ['А', 'Б', 'В', 'Г'];

function normalize(value) {
  return String(value).toLocaleLowerCase('ru').replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}
function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function show(screen) {
  screens.forEach(id => { $(id).hidden = id !== screen; });
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function plural(n, one, few, many) {
  return n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many;
}
const groups = new Map();
for (const artwork of ARTWORKS) {
  if (!groups.has(artwork.group)) groups.set(artwork.group, new Map());
  const categories = groups.get(artwork.group);
  if (!categories.has(artwork.category)) categories.set(artwork.category, []);
  categories.get(artwork.category).push(artwork);
}
const pools = new Map([['all', ARTWORKS]]);
let topicIndex = 0;
for (const [group, categories] of groups) {
  const optgroup = document.createElement('optgroup');
  optgroup.label = group;
  if (categories.size > 1) {
    const id = 'topic-' + topicIndex++;
    const pool = [...categories.values()].flat();
    pools.set(id, pool);
    optgroup.append(new Option('Все разделы (' + pool.length + ')', id));
  }
  for (const [category, artworks] of categories) {
    const id = 'topic-' + topicIndex++;
    pools.set(id, artworks);
    optgroup.append(new Option(category + ' (' + artworks.length + ')', id));
  }
  $('topic').append(optgroup);
}
$('total-count').textContent = ARTWORKS.length;
$('topic-count').textContent = [...groups.values()].reduce((sum, group) => sum + group.size, 0);

// Short titles are accepted only when they identify a single work unambiguously.
// Shared copies in multiple folders do not count as separate works here.
function shortTitle(artwork) {
  const quoted = artwork.title.match(/^«([^»]+)»/);
  if (quoted) return normalize(quoted[1]);
  return normalize(artwork.title.split(/[.,]/)[0]);
}
const aliases = new Map();
for (const item of ARTWORKS) {
  const key = shortTitle(item);
  if (!key || key.length < 3) continue;
  if (!aliases.has(key)) aliases.set(key, new Set());
  aliases.get(key).add(item.image);
}
function isCorrect(item, answer) {
  const typed = normalize(answer);
  if (!typed) return false;
  if (typed === normalize(item.title)) return true;
  const alias = shortTitle(item);
  return typed === alias && aliases.get(alias)?.size === 1;
}

// Draw alternatives from the same category first. Never offer an identical
// label or another entry using exactly the same source image as the answer.
function makeChoices(item) {
  const selected = [item];
  const used = new Set([normalize(item.title), item.image]);
  const sameCategory = ARTWORKS.filter(x => x.group === item.group && x.category === item.category);
  const sameGroup = ARTWORKS.filter(x => x.group === item.group && x.category !== item.category);
  const other = ARTWORKS.filter(x => x.group !== item.group);
  for (const candidate of [...shuffle(sameCategory), ...shuffle(sameGroup), ...shuffle(other)]) {
    if (selected.length >= 4) break;
    const label = normalize(candidate.title);
    if (used.has(label) || used.has(candidate.image)) continue;
    selected.push(candidate);
    used.add(label);
    used.add(candidate.image);
  }
  return shuffle(selected);
}

let state = null;
let originalRound = [];
function updateAvailable() {
  const pool = pools.get($('topic').value);
  const requested = $('limit').value === 'all' ? pool.length : Number($('limit').value);
  const n = Math.min(requested, pool.length);
  $('available').textContent = 'В тренировке: ' + n + ' ' + plural(n, 'вопрос', 'вопроса', 'вопросов');
}
$('topic').addEventListener('change', updateAvailable);
$('limit').addEventListener('change', updateAvailable);
updateAvailable();

$('setup-form').addEventListener('submit', event => {
  event.preventDefault();
  const mode = new FormData(event.currentTarget).get('mode');
  const pool = pools.get($('topic').value);
  const count = $('limit').value === 'all' ? pool.length : Math.min(pool.length, Number($('limit').value));
  originalRound = shuffle(pool).slice(0, count);
  startRound(originalRound, mode);
});
function startRound(items, mode) {
  state = { items: shuffle(items), mode, index: 0, answers: [], locked: false, choices: [] };
  show('quiz');
  renderQuestion();
}
function updateStatus() {
  const correct = state.answers.filter(answer => answer.correct).length;
  const wrong = state.answers.length - correct;
  $('correct-count').textContent = correct + ' верно';
  $('wrong-count').textContent = wrong + ' ' + plural(wrong, 'ошибка', 'ошибки', 'ошибок');
  const percent = Math.round(state.answers.length / state.items.length * 100);
  $('progress-bar').style.width = percent + '%';
  document.querySelector('.progress-track').setAttribute('aria-valuenow', percent);
}
function renderQuestion() {
  const item = state.items[state.index];
  state.locked = false;
  $('progress-label').textContent = 'Вопрос ' + (state.index + 1) + ' из ' + state.items.length;
  $('progress-topic').textContent = item.category;
  $('quiz-mode').textContent = state.mode === 'choice' ? 'Выбор ответа' : 'Самостоятельный ответ';
  $('art-image').src = item.image;
  $('large-image').src = item.image;
  $('choices').replaceChildren();
  $('feedback').hidden = true;
  $('next').hidden = true;
  $('self-correct').hidden = true;
  $('answer-input').value = '';
  $('answer-input').disabled = false;
  $('check-answer').disabled = false;
  $('skip').disabled = false;
  $('choices').hidden = state.mode !== 'choice';
  $('typing-form').hidden = state.mode !== 'typing';
  $('question-title').textContent = state.mode === 'choice' ? 'Как называется это произведение?' : 'Вспомни название произведения';
  if (state.mode === 'choice') {
    state.choices = makeChoices(item);
    state.choices.forEach((choice, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'choice';
      const letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = letters[index];
      const caption = document.createElement('span');
      caption.textContent = choice.title;
      button.append(letter, caption);
      button.addEventListener('click', () => answerChoice(choice));
      $('choices').append(button);
    });
  }
  updateStatus();
  const upcoming = state.items[state.index + 1];
  if (upcoming) { const image = new Image(); image.src = upcoming.image; }
}
function answerChoice(choice) {
  if (state.locked) return;
  const item = state.items[state.index];
  const correct = choice.id === item.id;
  [...$('choices').children].forEach((button, index) => {
    const option = state.choices[index];
    button.disabled = true;
    if (option.id === item.id) button.classList.add('correct');
    else if (option.id === choice.id) button.classList.add('incorrect');
  });
  finishAnswer(correct, choice.title, false);
}
function answerTyping(skip = false) {
  if (state.locked) return;
  const answer = $('answer-input').value.trim();
  if (!skip && !answer) { $('answer-input').focus(); return; }
  const item = state.items[state.index];
  $('answer-input').disabled = true;
  $('check-answer').disabled = true;
  $('skip').disabled = true;
  finishAnswer(!skip && isCorrect(item, answer), skip ? '' : answer, !skip);
}
function finishAnswer(correct, answer, allowOverride) {
  state.locked = true;
  const item = state.items[state.index];
  state.answers.push({ item, answer, correct });
  $('self-correct').hidden = correct || !allowOverride;
  renderFeedback(correct, item);
  $('next').innerHTML = state.index === state.items.length - 1 ? 'Посмотреть результат <span aria-hidden="true">→</span>' : 'Следующий вопрос <span aria-hidden="true">→</span>';
  $('feedback').hidden = false;
  $('next').hidden = false;
  updateStatus();
}
function renderFeedback(correct, item) {
  $('feedback-label').textContent = correct ? '✓ Верно!' : 'Правильный ответ:';
  $('feedback-label').className = correct ? 'good' : 'bad';
  $('feedback-answer').textContent = item.title;
}
$('typing-form').addEventListener('submit', event => { event.preventDefault(); answerTyping(); });
$('answer-input').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    answerTyping();
  }
});
$('skip').addEventListener('click', () => answerTyping(true));
$('self-correct').addEventListener('click', () => {
  const last = state?.answers.at(-1);
  if (!state?.locked || !last || last.correct) return;
  last.correct = true;
  $('self-correct').hidden = true;
  renderFeedback(true, last.item);
  updateStatus();
});
$('next').addEventListener('click', () => {
  if (!state?.locked) return;
  if (++state.index >= state.items.length) showResults();
  else {
    renderQuestion();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
});
$('back-home').addEventListener('click', () => {
  if (!state.answers.length || confirm('Выйти из тренировки? Текущий результат будет сброшен.')) show('home');
});

function showResults() {
  const wrong = state.answers.filter(answer => !answer.correct);
  const right = state.answers.length - wrong.length;
  $('result-title').textContent = wrong.length === 0 ? 'Отличная работа!' : 'Твой результат';
  $('result-score').textContent = right + ' / ' + state.answers.length;
  $('result-percent').textContent = Math.round(right / state.answers.length * 100) + '%';
  $('result-errors').textContent = wrong.length;
  $('retry-wrong').hidden = !wrong.length;
  $('review-section').hidden = !wrong.length;
  $('review-list').replaceChildren();
  for (const answer of wrong) {
    const row = document.createElement('article');
    row.className = 'review-item';
    const img = document.createElement('img');
    img.src = answer.item.image;
    img.loading = 'lazy';
    img.alt = '';
    const info = document.createElement('div');
    const correct = document.createElement('strong');
    correct.textContent = answer.item.title;
    const yours = document.createElement('p');
    yours.textContent = 'Твой ответ: ' + (answer.answer || 'Пропущено');
    info.append(correct, yours);
    row.append(img, info);
    $('review-list').append(row);
  }
  show('results');
}
$('retry-wrong').addEventListener('click', () => {
  const wrong = state.answers.filter(answer => !answer.correct).map(answer => answer.item);
  if (wrong.length) startRound(wrong, state.mode);
});
$('retry-all').addEventListener('click', () => startRound(originalRound, state.mode));
$('result-home').addEventListener('click', () => show('home'));
$('zoom').addEventListener('click', () => $('image-dialog').showModal());
$('art-image').addEventListener('click', () => $('image-dialog').showModal());
$('close-zoom').addEventListener('click', () => $('image-dialog').close());
$('image-dialog').addEventListener('click', event => { if (event.target === $('image-dialog')) $('image-dialog').close(); });

document.addEventListener('keydown', event => {
  if (!state || $('quiz').hidden || $('image-dialog').open || ['TEXTAREA', 'INPUT', 'BUTTON', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (state.locked && event.key === 'Enter') { event.preventDefault(); $('next').click(); }
  else if (!state.locked && state.mode === 'choice' && /^[1-4]$/.test(event.key)) {
    $('choices').children[Number(event.key) - 1]?.click();
  }
});
