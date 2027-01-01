'use strict';

const DRAFT_KEY = 'tmq_latb_draft_v2';
const LOCAL_BACKUP_KEY = 'tmq_latb_backup_v2';

const STEPS = [
  { key: 'welcome', label: 'Introduction' },
  { key: 'screening', label: 'Prior Familiarity' },
  { key: 'secA', label: 'Section A · Reader Background' },
  { key: 'secB', label: 'Section B · First Impression of the Premise' },
  { key: 'ext0', label: 'Section C · Extract I of V' },
  { key: 'ext1', label: 'Section C · Extract II of V' },
  { key: 'ext2', label: 'Section C · Extract III of V' },
  { key: 'ext3', label: 'Section C · Extract IV of V' },
  { key: 'ext4', label: 'Section C · Extract V of V' },
  { key: 'secD', label: 'Section D · Comparing the Extracts' },
  { key: 'secE', label: 'Section E · Overall Literary Impression' },
  { key: 'secF', label: 'Section F · Reading Intention' },
  { key: 'secG', label: 'Section G · Final Thoughts' },
  { key: 'done', label: 'Submitted' }
];

let EXTRACTS = [];
let STUDY_META = {
  studyTitle: 'The Reader’s Compass',
  workTitle: 'Long After the Bridge',
  author: 'Imran Ali',
  organisation: 'The Midnight Quill',
  estimatedTime: '8–10 minutes'
};

let state = loadInitialState();
let lastRecordBackup = null;
let researcherState = {
  checked: false,
  authenticated: false,
  engine: 'sqlite',
  sheetsMirrorEnabled: false,
  filter: 'AB',
  viewTab: 'summary', // 'summary' | 'responses' | 'optins'
  loading: false,
  analytics: null,
  responses: [],
  subscribers: [],
  loginError: '',
  clearConfirm: false
};

function defaultState() {
  return {
    stepIndex: 0,
    mode: 'survey', // 'survey' | 'groupC' | 'researcher'
    group: null,
    startedAt: null,
    answers: {},
    optEmail: '',
    groupCNote: '',
    submitting: false,
    lastSubmissionId: null,
    syncStatus: '', // '' | 'sending' | 'synced' | 'offline' | 'error'
    syncMessage: '',
    emailStatus: '', // '' | 'saved' | 'invalid' | 'error'
    error: ''
  };
}

function loadInitialState() {
  const base = defaultState();
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object' && typeof saved.stepIndex === 'number') {
        const idx = Math.max(0, Math.min(STEPS.length - 2, saved.stepIndex));
        return {
          ...base,
          stepIndex: idx,
          group: saved.group || null,
          startedAt: saved.startedAt || null,
          answers: saved.answers && typeof saved.answers === 'object' ? saved.answers : {},
          optEmail: typeof saved.optEmail === 'string' ? saved.optEmail : '',
          groupCNote: typeof saved.groupCNote === 'string' ? saved.groupCNote : ''
        };
      }
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  return base;
}

function saveDraft() {
  if (state.stepIndex >= STEPS.length - 1) return;
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
      stepIndex: state.stepIndex,
      group: state.group,
      startedAt: state.startedAt,
      answers: state.answers,
      optEmail: state.optEmail,
      groupCNote: state.groupCNote
    }));
  } catch {
    // Ignore
  }
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore
  }
}

function saveLocalBackup(record) {
  lastRecordBackup = record;
  try {
    const existing = JSON.parse(localStorage.getItem(LOCAL_BACKUP_KEY) || '[]');
    const arr = Array.isArray(existing) ? existing : [];
    arr.push(record);
    localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(arr.slice(-50)));
  } catch {
    // Ignore
  }
}

function resetSurvey() {
  clearDraft();
  lastRecordBackup = null;
  state = defaultState();
  render();
  scrollToTop();
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function classifyGroup(familiarity) {
  if (
    familiarity === 'I had never heard of it.' ||
    familiarity === 'I had heard about it but had not read anything.'
  ) return 'A';
  if (
    familiarity === 'I had seen its premise or synopsis.' ||
    familiarity === 'I had read a short excerpt.' ||
    familiarity === 'I had read one or more chapters.'
  ) return 'B';
  if (familiarity === 'I have read the complete novelette.') return 'C';
  return null;
}

function getVal(key, fallback) {
  return state.answers[key] !== undefined ? state.answers[key] : fallback;
}

function clearInlineError() {
  if (!state.error) return;
  state.error = '';
  const banner = document.getElementById('errorBanner');
  if (banner) {
    banner.textContent = '';
    banner.classList.remove('visible');
  }
}

function showInlineError(msg) {
  state.error = msg;
  const banner = document.getElementById('errorBanner');
  if (banner) {
    banner.textContent = msg;
    banner.classList.add('visible');
    banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function renderRadioGroup(name, options, hint) {
  const current = getVal(name, '');
  let html = hint ? `<p class="q-hint">${esc(hint)}</p>` : '';
  html += `<div class="options-list" role="radiogroup">`;
  options.forEach(opt => {
    const sel = current === opt;
    html += `<label class="option-row ${sel ? 'selected' : ''}">
      <input type="radio" name="${esc(name)}" value="${esc(opt)}" ${sel ? 'checked' : ''} data-action="radio" data-key="${esc(name)}">
      <span>${esc(opt)}</span>
    </label>`;
  });
  html += `</div>`;
  return html;
}

function renderCheckboxGroup(name, options, maxItems, hint) {
  const current = Array.isArray(getVal(name, [])) ? getVal(name, []) : [];
  let html = hint ? `<p class="q-hint">${esc(hint)}</p>` : '';
  html += `<div class="options-list">`;
  options.forEach(opt => {
    const checked = current.includes(opt);
    html += `<label class="option-row ${checked ? 'selected' : ''}">
      <input type="checkbox" value="${esc(opt)}" ${checked ? 'checked' : ''} data-action="check" data-key="${esc(name)}" data-max="${maxItems || 0}">
      <span>${esc(opt)}</span>
    </label>`;
  });
  html += `</div>`;
  return html;
}

function renderLikert(name, lowLabel, highLabel) {
  const current = Number(getVal(name, 0));
  let btns = '';
  for (let i = 1; i <= 5; i++) {
    btns += `<button type="button" class="likert-btn ${current === i ? 'selected' : ''}" data-action="likert" data-key="${esc(name)}" data-val="${i}" aria-pressed="${current === i}" aria-label="${i} out of 5">
      <span class="likert-num">${i}</span>
    </button>`;
  }
  return `<div class="likert-wrap" role="group" data-likert-group="${esc(name)}">
    <div class="likert-grid">${btns}</div>
    <div class="likert-anchors"><span>1 — ${esc(lowLabel)}</span><span>5 — ${esc(highLabel)}</span></div>
  </div>`;
}

function renderTextarea(name, placeholder) {
  const val = getVal(name, '');
  return `<textarea data-action="text" data-key="${esc(name)}" placeholder="${esc(placeholder || 'Optional — share any brief thoughts...')}">${esc(val)}</textarea>`;
}

function renderExtractCard(ext) {
  const paras = ext.paragraphs.map(p => `<p>${esc(p)}</p>`).join('');
  return `<article class="extract-card" aria-label="${esc(ext.label)}: ${esc(ext.title)}">
    <div class="extract-header">
      <div>
        <div class="extract-label">${esc(ext.label)} &middot; ${esc(ext.category)}</div>
        <h3 class="extract-title">${esc(ext.title)}</h3>
      </div>
    </div>
    <p class="extract-context">${esc(ext.context)}</p>
    <div class="extract-body">${paras}</div>
    <div class="extract-foot">
      <span>Excerpt from <em>${esc(STUDY_META.workTitle)}</em> by ${esc(STUDY_META.author)}</span>
      <span>${ext.wordCount} words &middot; Unedited manuscript text</span>
    </div>
  </article>`;
}

function renderNav(showBack, nextText, disableNext) {
  return `<div class="error-banner ${state.error ? 'visible' : ''}" id="errorBanner" role="alert">${esc(state.error)}</div>
  <div class="nav-bar">
    ${showBack ? `<button type="button" class="btn btn-secondary" data-action="back">&larr; Back</button>` : `<span></span>`}
    <button type="button" class="btn btn-primary" data-action="next" ${disableNext ? 'disabled' : ''}>${esc(nextText || 'Continue →')}</button>
  </div>`;
}

function updateHeader() {
  const ind = document.getElementById('stepIndicator');
  const fill = document.getElementById('progressFill');
  const track = document.getElementById('progressTrack');
  const toggleBtn = document.getElementById('toggleResearcherBtn');

  if (state.mode === 'researcher') {
    ind.textContent = 'Researcher View · Analytics & Export';
    fill.style.width = '100%';
    track.setAttribute('aria-valuenow', '100');
    toggleBtn.textContent = 'Return to Survey';
    return;
  }

  toggleBtn.textContent = 'Researcher View';
  if (state.mode === 'groupC') {
    ind.textContent = 'Completed Reader Path';
    fill.style.width = '100%';
    track.setAttribute('aria-valuenow', '100');
    return;
  }

  const s = STEPS[state.stepIndex];
  ind.textContent = s.label;
  const pct = Math.round((state.stepIndex / (STEPS.length - 1)) * 100);
  fill.style.width = `${pct}%`;
  track.setAttribute('aria-valuenow', String(pct));
}

function render() {
  updateHeader();
  const app = document.getElementById('app');

  if (state.mode === 'researcher') {
    app.innerHTML = renderResearcherView();
    bindResearcherEvents();
    return;
  }
  if (state.mode === 'groupC') {
    app.innerHTML = renderGroupCView();
    bindSurveyEvents();
    return;
  }

  const key = STEPS[state.stepIndex].key;
  if (key === 'welcome') app.innerHTML = renderWelcome();
  else if (key === 'screening') app.innerHTML = renderScreening();
  else if (key === 'secA') app.innerHTML = renderSecA();
  else if (key === 'secB') app.innerHTML = renderSecB();
  else if (key.startsWith('ext')) {
    const idx = Number(key.replace('ext', ''));
    app.innerHTML = renderExtractStep(idx);
  }
  else if (key === 'secD') app.innerHTML = renderSecD();
  else if (key === 'secE') app.innerHTML = renderSecE();
  else if (key === 'secF') app.innerHTML = renderSecF();
  else if (key === 'secG') app.innerHTML = renderSecG();
  else if (key === 'done') app.innerHTML = renderDone();

  bindSurveyEvents();
}

function renderWelcome() {
  const hasDraft = Object.keys(state.answers).length > 0 && state.startedAt;
  return `<section class="panel panel-hero">
    <div class="landing-pill"><span class="landing-pill-dot" aria-hidden="true"></span><span>A Public Literary Response Study &middot; ${esc(STUDY_META.organisation)}</span></div>
    <h1 class="hero-title-gradient">${esc(STUDY_META.studyTitle)}</h1>
    <p class="subtitle">An independent audience-interest and reading-response study exploring selected writing from <em>${esc(STUDY_META.workTitle)}</em>, a literary novelette by ${esc(STUDY_META.author)}.</p>
    <p style="color:var(--text-muted);font-size:0.96rem;">
      You will read a brief, spoiler-free premise followed by five short extracts directly from the manuscript—spanning the opening, dialogue, humour, understated friendship, and reflective prose. Honest, critical, neutral, and appreciative responses are equally valuable.
    </p>
    <div class="notice-note">
      <strong>Anonymity &amp; Content Note:</strong> No name, phone number, email address, or personal identifier is required. All research responses are stored anonymously in a dedicated database. Selected extracts avoid spoilers and graphic content, though the complete novelette contains mature psychological themes.
    </div>
    <div class="meta-grid">
      <div class="meta-item"><span>Organisation</span><strong>${esc(STUDY_META.organisation)}</strong></div>
      <div class="meta-item"><span>Format</span><strong>5 short extracts + brief items</strong></div>
      <div class="meta-item"><span>Estimated time</span><strong>${esc(STUDY_META.estimatedTime)}</strong></div>
      <div class="meta-item"><span>Privacy</span><strong>Anonymous by default</strong></div>
    </div>
    <div class="nav-bar" style="border-top:none;margin-top:26px;padding-top:6px;">
      <span style="font-size:0.8rem;color:var(--text-subtle);">Target audience: readers unfamiliar with the full novelette</span>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        ${hasDraft ? `<button type="button" class="btn btn-secondary btn-sm" data-action="restart">Reset Draft</button>` : ''}
        <button type="button" class="btn btn-primary" data-action="start">${hasDraft ? 'Continue Study →' : 'Begin the Study →'}</button>
      </div>
    </div>
  </section>`;
}

function renderScreening() {
  return `<section class="panel">
    <div class="eyebrow">Eligibility &amp; Exposure Check</div>
    <h2>Before we begin</h2>
    <p class="subtitle">To keep prior exposure from distorting the study, please let us know your current familiarity with the manuscript.</p>
    <fieldset class="question-block">
      <legend class="q-label">Before participating, how familiar were you with <em>${esc(STUDY_META.workTitle)}</em>?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('familiarity', [
        'I had never heard of it.',
        'I had heard about it but had not read anything.',
        'I had seen its premise or synopsis.',
        'I had read a short excerpt.',
        'I had read one or more chapters.',
        'I have read the complete novelette.'
      ], 'Select the single option that best describes your familiarity before opening this page.')}
    </fieldset>
    ${renderNav(true, 'Continue →')}
  </section>`;
}

function renderGroupCView() {
  return `<section class="panel">
    <div class="eyebrow">Group C &middot; Completed Reader</div>
    <h2>Thank you for reading <em>${esc(STUDY_META.workTitle)}</em></h2>
    <p class="subtitle">Because this study measures how new and partially exposed readers respond to selected extracts without knowing the full story, completed readers are separated from the primary public-opinion analysis.</p>
    <fieldset class="question-block">
      <legend class="q-label">Optional: If you would like to leave a brief, separate note for ${esc(STUDY_META.organisation)} about your reading experience, you may share it here.</legend>
      <p class="q-hint">Stored separately as Group C feedback and excluded from the primary Groups A &amp; B analysis.</p>
      <textarea id="groupCNoteInput" placeholder="Optional separate thoughts...">${esc(state.groupCNote)}</textarea>
    </fieldset>
    <div class="error-banner ${state.error ? 'visible' : ''}" id="errorBanner" role="alert">${esc(state.error)}</div>
    <div class="nav-bar">
      <button type="button" class="btn btn-secondary" data-action="backFromC" ${state.submitting ? 'disabled' : ''}>&larr; Change Selection</button>
      <button type="button" class="btn btn-primary" data-action="submitGroupC" ${state.submitting ? 'disabled' : ''}>${state.submitting ? 'Saving Note…' : 'Record Separate Note & Finish'}</button>
    </div>
  </section>`;
}

function renderSecA() {
  return `<section class="panel">
    <div class="eyebrow">Section A &middot; Reader Background <span class="badge">Group ${esc(state.group)}</span></div>
    <h2>About your reading habits</h2>
    <p class="subtitle">Five brief questions to help understand the perspectives behind responses.</p>

    <fieldset class="question-block">
      <legend class="q-label">1. How often do you read fiction?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('a_freq', [
        'Daily or almost daily',
        'A few times a week',
        'Once or twice a month',
        'A few times a year',
        'Rarely or almost never'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. Which literary formats do you prefer?<span class="req-dot">*</span></legend>
      ${renderCheckboxGroup('a_formats', [
        'Novels',
        'Novelettes or novellas',
        'Short stories',
        'Essays or creative non-fiction',
        'Poetry',
        'Audiobooks'
      ], 0, 'Select all that apply.')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. Which genres do you enjoy most?<span class="req-dot">*</span></legend>
      ${renderCheckboxGroup('a_genres', [
        'Literary fiction',
        'Psychological drama',
        'Contemporary / slice-of-life',
        'Family or domestic fiction',
        'Mystery or thriller',
        'Romance',
        'Speculative / sci-fi / fantasy',
        'I rarely read fiction'
      ], 0, 'Select all that apply.')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. What usually attracts you most to a book?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('a_attract', [
        'The premise or central question',
        'The writing style and prose voice',
        'Character depth and relationships',
        'Emotional resonance',
        'Plot momentum and suspense',
        'Recommendations from others'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">5. Which writing style do you generally prefer?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('a_style_pref', [
        'Direct, clear, and unadorned',
        'Conversational and dialogue-driven',
        'Descriptive and atmospheric',
        'Reflective, lyrical, or metaphorical',
        'I enjoy different styles depending on the story'
      ])}
    </fieldset>

    ${renderNav(true, 'Continue to Premise →')}
  </section>`;
}

function renderSecB() {
  return `<section class="panel">
    <div class="eyebrow">Section B &middot; First Impression</div>
    <h2>The Premise</h2>
    <p class="subtitle">Please read this spoiler-free description before sharing your initial reaction.</p>

    <div class="premise-card">
      <p>On a cold winter evening, eight-year-old Ishani and her mother pass an elderly man living beneath a city bridge. A small, ordinary promise is made in the fog—one that becomes quietly woven into the years that follow.</p>
      <p>Two decades later, Ishani works at a hectic Kolkata startup, surrounded by eccentric colleagues, unspoken friendships, and dry everyday humour—yet she avoids making promises altogether. Moving between childhood memory and adulthood, <em>${esc(STUDY_META.workTitle)}</em> explores grief, responsibility, guilt, forgiveness, and the small ways people try to keep going.</p>
    </div>

    <fieldset class="question-block">
      <legend class="q-label">1. What is your immediate reaction to this premise?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('b_reaction', [
        'Very interested',
        'Somewhat interested',
        'Neutral / undecided',
        'Not particularly interested',
        'Not interested at all'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. Which part of the premise attracts your attention most?</legend>
      ${renderRadioGroup('b_attract_part', [
        'The childhood promise and its long shadow',
        'The contrast between everyday workplace humour and private grief',
        'The Kolkata setting and winter atmosphere',
        'The psychological focus on guilt and avoidance',
        'None of these stood out to me'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. What, if anything, makes you curious about the story?</legend>
      ${renderTextarea('b_curiosity', 'Optional — briefly note what made you curious, or what felt uncompelling.')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. Does a story moving between childhood and adulthood interest you?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('b_timeline', [
        'Yes, I generally enjoy dual-timeline stories',
        'Sometimes, depending on how it is handled',
        'No strong preference',
        'Usually not',
        'No, I prefer a single timeline'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">5. Would you normally read a story exploring the long-term effects of childhood experiences?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('b_theme_fit', [
        'Yes, definitely',
        'Probably yes',
        'Unsure / depends on mood',
        'Probably not',
        'No, I generally avoid emotionally heavy themes'
      ])}
    </fieldset>

    ${renderNav(true, 'Read Extract I →')}
  </section>`;
}

function renderExtractStep(idx) {
  const ext = EXTRACTS[idx];
  const p = ext.id;
  let specificQs = '';

  if (idx === 0) {
    specificQs = `
      <fieldset class="question-block">
        <legend class="q-label">1. How engaging did you find this opening passage?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q1', 'Not engaging at all', 'Very engaging')}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">2. Does this passage make you curious about these characters?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q2', [
          'Yes, very curious',
          'Somewhat curious',
          'Neutral',
          'Not very curious',
          'Not curious at all'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">3. How did the setting and atmosphere come across to you?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q3', [
          'Vivid and engaging',
          'Clear and pleasant',
          'Ordinary / neutral',
          'Slightly flat or unclear',
          'Did not work for me'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">4. Based on this extract alone, would you want to read what happens next?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q4', 'Definitely not', 'Definitely yes')}
      </fieldset>`;
  } else if (idx === 1) {
    specificQs = `
      <fieldset class="question-block">
        <legend class="q-label">1. What was your overall reaction to this passage?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q1', 'Strongly disliked', 'Strongly liked')}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">2. Did this conversation feel believable?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q2', [
          'Very believable',
          'Mostly believable',
          'Neutral / mixed',
          'Somewhat artificial',
          'Unbelievable'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">3. How effectively did the dialogue communicate emotion?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q3', [
          'Strongly and with restraint',
          'Fairly well',
          'Neutral / modest effect',
          'Felt somewhat overstated or constructed',
          'Did not register emotionally'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">4. Did this exchange hold your attention through to the final line?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q4', 'Lost my attention', 'Held it closely')}
      </fieldset>`;
  } else if (idx === 2) {
    specificQs = `
      <fieldset class="question-block">
        <legend class="q-label">1. What was your overall reaction to this passage?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q1', 'Strongly disliked', 'Strongly liked')}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">2. Did you find the exchange funny or amusing?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q2', [
          'Yes, genuinely funny',
          'Lightly amusing / made me smile',
          'Neutral — neither funny nor unfunny',
          'Tried too hard / fell a bit flat',
          'Did not find it funny at all'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">3. Did the humour feel natural to the characters?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q3', [
          'Very natural',
          'Mostly natural',
          'Neutral / unsure',
          'Slightly forced',
          'Very forced'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">4. Did this passage make you more interested in these characters’ personalities?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q4', 'Less interested', 'Much more interested')}
      </fieldset>`;
  } else if (idx === 3) {
    specificQs = `
      <fieldset class="question-block">
        <legend class="q-label">1. What was your overall reaction to this passage?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q1', 'Strongly disliked', 'Strongly liked')}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">2. Did the interaction between these two characters feel convincing?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q2', [
          'Very convincing',
          'Mostly convincing',
          'Neutral / mixed',
          'Somewhat unconvincing',
          'Unconvincing'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">3. Did the passage create a sense of connection between them?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q3', [
          'Yes, clearly',
          'To some extent',
          'Neutral',
          'Not really',
          'Not at all'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">4. Would you like to know more about these two characters?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q4', 'Definitely not', 'Definitely yes')}
      </fieldset>`;
  } else {
    specificQs = `
      <fieldset class="question-block">
        <legend class="q-label">1. What was your overall reaction to this passage?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q1', 'Strongly disliked', 'Strongly liked')}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">2. How did you respond to the imagery and metaphor?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q2', [
          'Appreciated it strongly',
          'Found it effective',
          'Neutral',
          'Found it slightly overwrought or distracting',
          'Did not appreciate it'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">3. How easy was the language to follow?<span class="req-dot">*</span></legend>
        ${renderRadioGroup(p + '_q3', [
          'Very clear and easy to follow',
          'Mostly easy to follow',
          'Neutral',
          'Slightly dense or awkward',
          'Difficult to follow'
        ])}
      </fieldset>
      <fieldset class="question-block">
        <legend class="q-label">4. Would you enjoy reading a longer work written in this style?<span class="req-dot">*</span></legend>
        ${renderLikert(p + '_q4', 'Definitely not', 'Definitely yes')}
      </fieldset>`;
  }

  const nextLabel = idx < 4 ? `Read ${EXTRACTS[idx + 1].label} →` : 'Compare the Extracts →';

  return `<section class="panel">
    <div class="eyebrow">Section C &middot; Actual Writing &middot; ${esc(ext.label)} of V</div>
    <h2>${esc(ext.title)}</h2>
    <p class="subtitle" style="margin-bottom:10px;">Read the passage below at your own pace, then respond honestly.</p>
    ${renderExtractCard(ext)}
    ${specificQs}
    <fieldset class="question-block">
      <legend class="q-label">5. What did you particularly like or dislike about this passage?</legend>
      ${renderTextarea(p + '_note', 'Optional — any phrase, tone, detail, or friction you noticed.')}
    </fieldset>
    ${renderNav(true, nextLabel)}
  </section>`;
}

function renderSecD() {
  const extOpts = EXTRACTS.map(e => `${e.label} — ${e.title}`);
  return `<section class="panel">
    <div class="eyebrow">Section D &middot; Comparing the Extracts</div>
    <h2>Across all five passages</h2>
    <p class="subtitle">Now that you have read all five extracts, let us compare what worked best and what connected least.</p>

    <fieldset class="question-block">
      <legend class="q-label">1. Which passage did you enjoy most?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('d_most_enjoyed', extOpts)}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. Which passage was least engaging?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('d_least_engaging', [...extOpts, 'None — they felt similarly engaging'])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. Which passage made you most curious about the complete story?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('d_most_curious', [...extOpts, 'None made me especially curious'])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. Which aspect of the writing appealed to you most?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('d_appeal_aspect', [
        'Dialogue',
        'Emotional depth',
        'Humour',
        'Descriptive prose',
        'Character interactions',
        'Psychological introspection',
        'Narrative atmosphere',
        'None particularly appealed to me'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">5. Did the extracts make you more interested in the novelette than the premise alone?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('d_shift', [
        'Much more interested',
        'Slightly more interested',
        'About the same',
        'Slightly less interested',
        'Much less interested'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">6. Briefly, why did those choices stand out?</legend>
      ${renderTextarea('d_note', 'Optional — share what shifted your interest up or down.')}
    </fieldset>

    ${renderNav(true, 'Continue to Overall Impression →')}
  </section>`;
}

function renderSecE() {
  const showOther = getVal('e_style', '') === 'Other';
  return `<section class="panel">
    <div class="eyebrow">Section E &middot; Overall Literary Impression</div>
    <h2>Voice, craft, and readability</h2>
    <p class="subtitle">Please judge only from the five extracts you read—no knowledge of the complete story is assumed.</p>

    <fieldset class="question-block">
      <legend class="q-label">1. Based on these samples, how would you describe the writing style?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('e_style', [
        'Simple and direct',
        'Descriptive',
        'Poetic',
        'Cinematic',
        'Philosophical',
        'Emotionally intimate',
        'A mixture of styles',
        'Other'
      ])}
      <input type="text" id="eStyleOtherWrap" class="other-input ${showOther ? '' : 'hidden'}" data-action="text" data-key="e_style_other" placeholder="How would you describe it?" value="${esc(getVal('e_style_other', ''))}">
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. Overall, did the dialogue feel natural?<span class="req-dot">*</span></legend>
      ${renderLikert('e_dialogue', 'Very unnatural', 'Very natural')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. Did the prose feel distinctive or fairly generic?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('e_distinct', [
        'Clearly distinctive',
        'Somewhat distinctive',
        'In between / hard to tell',
        'Somewhat generic',
        'Very generic'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. Did you find any passage unnecessarily complicated or lengthy?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('e_complex', [
        'No, none felt that way',
        'A minor sentence or two felt dense',
        'Yes, one passage felt unnecessarily lengthy or complicated',
        'Yes, several passages did'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">5. Would you be interested in reading more work written in this style?<span class="req-dot">*</span></legend>
      ${renderLikert('e_more_style', 'Definitely not', 'Definitely yes')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">6. What is the strongest quality you noticed?</legend>
      ${renderTextarea('e_strongest', 'Optional — a craft strength or element that worked for you.')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">7. What is the weakest quality you noticed?</legend>
      ${renderTextarea('e_weakest', 'Optional — anything that felt uneven, awkward, or less effective.')}
    </fieldset>

    ${renderNav(true, 'Continue to Reading Intention →')}
  </section>`;
}

function renderSecF() {
  return `<section class="panel">
    <div class="eyebrow">Section F &middot; Reading Intention</div>
    <h2>Enjoyment vs. actual intent</h2>
    <p class="subtitle">Enjoying short extracts does not always mean wanting to commit to a full work. Please answer candidly.</p>

    <fieldset class="question-block">
      <legend class="q-label">1. After seeing the premise and selected extracts, how interested are you in reading the complete novelette?<span class="req-dot">*</span></legend>
      ${renderLikert('f_interest', 'Not at all interested', 'Very interested')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. If the complete novelette were made available, would you genuinely spend time reading it?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('f_intent', [
        'Yes, I would actively seek it out',
        'Probably yes, if I had free time',
        'Maybe — I am undecided',
        'Probably not',
        'No, I would not read it'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. What is the primary reason you would consider reading it?</legend>
      ${renderRadioGroup('f_reason', [
        'Curiosity about the central story and promise',
        'The characters and their relationships',
        'The balance of humour and emotional weight',
        'The writing voice and atmosphere',
        'Supporting independent or emerging literature',
        'I would not consider reading it'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. What might discourage you from reading it?</legend>
      ${renderRadioGroup('f_barrier', [
        'Mature or emotionally heavy themes',
        'Writing style or phrasing felt uneven',
        'Humour or tone did not match my taste',
        'Pacing felt too slow or reflective',
        'Lack of time or preference for other genres',
        'Nothing in particular'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">5. Would reading a longer sample chapter help you decide?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('f_sample_ch', [
        'Yes, definitely',
        'Possibly',
        'No — I already know how I feel'
      ])}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">6. Would you recommend that someone who enjoys this type of literature explore the work?<span class="req-dot">*</span></legend>
      ${renderRadioGroup('f_recommend', [
        'Yes, I would recommend it',
        'Maybe, depending on the person',
        'No, I would not'
      ])}
    </fieldset>

    ${renderNav(true, 'Continue to Final Thoughts →')}
  </section>`;
}

function renderSecG() {
  const showEmail = getVal('g_updates', '') === 'Yes, I am interested in future TMQ releases';
  return `<section class="panel">
    <div class="eyebrow">Section G &middot; Final Thoughts</div>
    <h2>Closing reflections</h2>
    <p class="subtitle">Every question on this page is optional. Submit whenever you are ready.</p>

    <fieldset class="question-block">
      <legend class="q-label">1. What is your overall impression of the writing you have seen?</legend>
      ${renderTextarea('g_impression', 'Optional — one or two honest sentences.')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">2. What would you like to see more of in a work like this?</legend>
      ${renderTextarea('g_more_of', 'Optional')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">3. Is there anything that might make you avoid reading it?</legend>
      ${renderTextarea('g_avoid', 'Optional')}
    </fieldset>

    <fieldset class="question-block">
      <legend class="q-label">4. Would you like to receive information about future releases from ${esc(STUDY_META.organisation)}?</legend>
      ${renderRadioGroup('g_updates', [
        'Yes, I am interested in future TMQ releases',
        'No, thank you'
      ])}
      <div class="sep-email-box ${showEmail ? '' : 'hidden'}" id="optEmailBox">
        <p class="q-hint" style="margin:0 0 8px;color:var(--text-muted);">
          <strong>Privacy separation:</strong> Entering an email address is completely optional and is saved in an isolated database table—never attached to your anonymous survey responses.
        </p>
        <input type="email" id="optEmailInput" placeholder="Optional email address" value="${esc(state.optEmail)}" autocomplete="email">
      </div>
    </fieldset>

    ${renderNav(true, state.submitting ? 'Submitting Response…' : 'Submit Anonymous Response', state.submitting)}
  </section>`;
}

function renderDone() {
  const statusClass = state.syncStatus === 'synced' ? 'notice-success' : (state.syncStatus === 'offline' || state.syncStatus === 'error' ? 'notice-danger' : '');
  const statusBody = state.syncStatus === 'synced'
    ? `<strong>Recorded in database:</strong> Your anonymous response has been safely stored with ${esc(STUDY_META.organisation)}.` +
      (state.emailStatus === 'saved' ? ' Your separate release-update email was saved in an isolated list.' : '')
    : state.syncStatus === 'sending'
      ? '<strong>Saving response…</strong> Sending your anonymous entry to the database.'
      : `<strong>Saved locally (backup):</strong> ${esc(state.syncMessage || 'Could not reach the server right now. You can retry or download your JSON receipt below.')}`;

  return `<section class="panel panel-hero" style="text-align:center;">
    <div class="eyebrow" style="justify-content:center;">Thank You</div>
    <h2>Your response has been recorded</h2>
    <div class="rule rule-centered"></div>
    <p class="subtitle" style="margin:0 auto 14px;">
      Thank you for spending time with <em>${esc(STUDY_META.workTitle)}</em> and sharing an honest reaction with ${esc(STUDY_META.organisation)}. Your anonymous entry has been assigned to <strong>Group ${esc(state.group)}</strong>.
    </p>
    ${state.lastSubmissionId ? `<div class="submission-id-pill">Receipt ID: ${esc(state.lastSubmissionId)}</div>` : ''}
    <div class="notice-note ${statusClass}" style="max-width:54ch;margin:20px auto 26px;text-align:left;">
      ${statusBody}
    </div>
    <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
      ${state.syncStatus === 'offline' || state.syncStatus === 'error'
        ? `<button type="button" class="btn btn-primary" data-action="retrySubmit">Retry Upload</button>`
        : ''}
      <button type="button" class="btn btn-secondary" data-action="downloadLast">Download Receipt JSON</button>
      <button type="button" class="btn ${state.syncStatus === 'offline' || state.syncStatus === 'error' ? 'btn-secondary' : 'btn-primary'}" data-action="restart">Take Survey Again</button>
    </div>
  </section>`;
}

function validateCurrentStep() {
  const key = STEPS[state.stepIndex].key;
  const req = (k) => {
    const v = state.answers[k];
    if (Array.isArray(v)) return v.length > 0;
    return v !== undefined && v !== null && String(v).trim() !== '';
  };

  if (key === 'screening') {
    if (!req('familiarity')) return 'Please select your familiarity level before continuing.';
  } else if (key === 'secA') {
    if (!req('a_freq') || !req('a_formats') || !req('a_genres') || !req('a_attract') || !req('a_style_pref')) {
      return 'Please complete the required background questions marked with *.';
    }
  } else if (key === 'secB') {
    if (!req('b_reaction') || !req('b_timeline') || !req('b_theme_fit')) {
      return 'Please complete the required premise questions marked with *.';
    }
  } else if (key.startsWith('ext')) {
    const idx = Number(key.replace('ext', ''));
    const p = EXTRACTS[idx].id;
    if (!req(p + '_q1') || !req(p + '_q2') || !req(p + '_q3') || !req(p + '_q4')) {
      return 'Please answer the four rating questions for this extract before continuing.';
    }
  } else if (key === 'secD') {
    if (!req('d_most_enjoyed') || !req('d_least_engaging') || !req('d_most_curious') || !req('d_appeal_aspect') || !req('d_shift')) {
      return 'Please complete the five comparison questions marked with *.';
    }
  } else if (key === 'secE') {
    if (!req('e_style') || !req('e_dialogue') || !req('e_distinct') || !req('e_complex') || !req('e_more_style')) {
      return 'Please complete the required literary impression questions marked with *.';
    }
  } else if (key === 'secF') {
    if (!req('f_interest') || !req('f_intent') || !req('f_sample_ch') || !req('f_recommend')) {
      return 'Please complete the required reading-intention questions marked with *.';
    }
  } else if (key === 'secG') {
    const wantsUpdates = getVal('g_updates', '') === 'Yes, I am interested in future TMQ releases';
    const email = state.optEmail.trim();
    if (wantsUpdates && email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return 'Please enter a valid optional email address, or clear the field to submit anonymously.';
    }
  }
  return '';
}

async function submitToBackend(isGroupC) {
  if (state.submitting) return;
  state.submitting = true;
  state.error = '';

  const durationSeconds = state.startedAt ? Math.round((Date.now() - state.startedAt) / 1000) : null;
  const payloadAnswers = isGroupC
    ? { familiarity: state.answers.familiarity, groupCNote: state.groupCNote }
    : JSON.parse(JSON.stringify(state.answers));

  const payload = { answers: payloadAnswers, durationSeconds };

  // Re-render current button state smoothly
  render();

  try {
    const res = await fetch('/api/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Server could not save your response.');
    }

    state.lastSubmissionId = data.responseId;
    state.group = data.group;
    state.syncStatus = 'synced';
    state.syncMessage = '';
    saveLocalBackup({
      responseId: data.responseId,
      group: data.group,
      includedInPrimaryAnalysis: data.includedInPrimaryAnalysis,
      submittedAt: data.submittedAt,
      durationSeconds,
      answers: payloadAnswers
    });

    // Strictly separate request for optional email opt-in
    const wantsUpdates = !isGroupC && getVal('g_updates', '') === 'Yes, I am interested in future TMQ releases';
    const email = state.optEmail.trim();
    if (wantsUpdates && email) {
      try {
        const subRes = await fetch('/api/subscribers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        });
        state.emailStatus = subRes.ok ? 'saved' : 'error';
      } catch {
        state.emailStatus = 'error';
      }
    }

    clearDraft();
    state.mode = 'survey';
    state.stepIndex = STEPS.length - 1;
    state.submitting = false;
    render();
    scrollToTop();
  } catch (err) {
    state.submitting = false;
    const isNetwork = err instanceof TypeError;
    if (isNetwork) {
      // Save local backup and let respondent retry or download receipt
      const localId = (isGroupC ? 'LOCAL-C-' : 'LOCAL-') + Date.now().toString(36).toUpperCase();
      saveLocalBackup({
        responseId: localId,
        group: state.group,
        includedInPrimaryAnalysis: !isGroupC,
        submittedAt: new Date().toISOString(),
        durationSeconds,
        answers: payloadAnswers
      });
      state.lastSubmissionId = localId;
      state.syncStatus = 'offline';
      state.syncMessage = 'The server could not be reached. Your answers are backed up in this browser.';
      state.mode = 'survey';
      state.stepIndex = STEPS.length - 1;
      render();
      scrollToTop();
    } else {
      showInlineError(err.message || 'Could not submit response. Please try again.');
      render();
    }
  }
}

function bindSurveyEvents() {
  const app = document.getElementById('app');

  // Update radio selection IN-PLACE (no full DOM rebuild / no flash!)
  app.querySelectorAll('[data-action="radio"]').forEach(el => {
    el.addEventListener('change', (e) => {
      const input = e.target;
      const key = input.dataset.key;
      state.answers[key] = input.value;
      clearInlineError();

      const groupEl = input.closest('.options-list');
      if (groupEl) {
        groupEl.querySelectorAll('.option-row').forEach(row => {
          const radio = row.querySelector('input[type="radio"]');
          row.classList.toggle('selected', Boolean(radio && radio.checked));
        });
      }

      if (key === 'e_style') {
        const otherInput = document.getElementById('eStyleOtherWrap');
        if (otherInput) {
          otherInput.classList.toggle('hidden', input.value !== 'Other');
          if (input.value === 'Other') otherInput.focus();
        }
      }
      if (key === 'g_updates') {
        const emailBox = document.getElementById('optEmailBox');
        if (emailBox) {
          const show = input.value === 'Yes, I am interested in future TMQ releases';
          emailBox.classList.toggle('hidden', !show);
        }
      }

      saveDraft();
    });
  });

  // Update checkboxes IN-PLACE
  app.querySelectorAll('[data-action="check"]').forEach(el => {
    el.addEventListener('change', (e) => {
      const input = e.target;
      const key = input.dataset.key;
      const max = Number(input.dataset.max || 0);
      const arr = Array.isArray(state.answers[key]) ? [...state.answers[key]] : [];
      const val = input.value;
      const idx = arr.indexOf(val);

      if (input.checked) {
        if (max && arr.length >= max) {
          input.checked = false;
          showToast(`Select up to ${max} options.`);
          return;
        }
        if (idx < 0) arr.push(val);
      } else if (idx >= 0) {
        arr.splice(idx, 1);
      }
      state.answers[key] = arr;
      input.closest('.option-row')?.classList.toggle('selected', input.checked);
      clearInlineError();
      saveDraft();
    });
  });

  // Update Likert buttons IN-PLACE
  app.querySelectorAll('[data-action="likert"]').forEach(el => {
    el.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const key = btn.dataset.key;
      const val = Number(btn.dataset.val);
      state.answers[key] = val;
      clearInlineError();

      const group = btn.closest('[data-likert-group]');
      if (group) {
        group.querySelectorAll('.likert-btn').forEach(b => {
          const active = Number(b.dataset.val) === val;
          b.classList.toggle('selected', active);
          b.setAttribute('aria-pressed', String(active));
        });
      }
      saveDraft();
    });
  });

  app.querySelectorAll('[data-action="text"]').forEach(el => {
    el.addEventListener('input', (e) => {
      state.answers[e.target.dataset.key] = e.target.value;
      clearInlineError();
      saveDraft();
    });
  });

  const optEmail = document.getElementById('optEmailInput');
  if (optEmail) {
    optEmail.addEventListener('input', (e) => {
      state.optEmail = e.target.value;
      clearInlineError();
      saveDraft();
    });
  }

  const groupCNote = document.getElementById('groupCNoteInput');
  if (groupCNote) {
    groupCNote.addEventListener('input', (e) => {
      state.groupCNote = e.target.value;
      saveDraft();
    });
  }

  const startBtn = app.querySelector('[data-action="start"]');
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      if (!state.startedAt) state.startedAt = Date.now();
      state.stepIndex = Math.max(1, state.stepIndex);
      state.error = '';
      saveDraft();
      render();
      scrollToTop();
    });
  }

  const backBtn = app.querySelector('[data-action="back"]');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      state.error = '';
      if (state.stepIndex > 0) state.stepIndex -= 1;
      saveDraft();
      render();
      scrollToTop();
    });
  }

  const nextBtn = app.querySelector('[data-action="next"]');
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      const err = validateCurrentStep();
      if (err) {
        showInlineError(err);
        return;
      }
      const key = STEPS[state.stepIndex].key;
      if (key === 'screening') {
        state.group = classifyGroup(state.answers.familiarity);
        if (state.group === 'C') {
          state.mode = 'groupC';
          saveDraft();
          render();
          scrollToTop();
          return;
        }
      }
      if (key === 'secG') {
        submitToBackend(false);
        return;
      }
      state.stepIndex += 1;
      state.error = '';
      saveDraft();
      render();
      scrollToTop();
    });
  }

  const backFromC = app.querySelector('[data-action="backFromC"]');
  if (backFromC) {
    backFromC.addEventListener('click', () => {
      state.mode = 'survey';
      state.stepIndex = 1;
      state.error = '';
      render();
    });
  }

  const submitC = app.querySelector('[data-action="submitGroupC"]');
  if (submitC) {
    submitC.addEventListener('click', () => submitToBackend(true));
  }

  const retryBtn = app.querySelector('[data-action="retrySubmit"]');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => submitToBackend(state.group === 'C'));
  }

  app.querySelectorAll('[data-action="restart"]').forEach(btn => {
    btn.addEventListener('click', resetSurvey);
  });

  const dlLast = app.querySelector('[data-action="downloadLast"]');
  if (dlLast) {
    dlLast.addEventListener('click', () => {
      if (!lastRecordBackup) {
        showToast('No receipt available to download.');
        return;
      }
      downloadFile(`${lastRecordBackup.responseId}.json`, JSON.stringify(lastRecordBackup, null, 2), 'application/json');
      showToast('Receipt JSON downloaded.');
    });
  }
}

/* ==================== Researcher View (Protected Database Dashboard) ==================== */

async function openResearcherView() {
  state.mode = 'researcher';
  render();
  scrollToTop();
  try {
    const res = await fetch('/api/admin/session');
    const data = await res.json();
    researcherState.checked = true;
    researcherState.authenticated = Boolean(data.authenticated);
    researcherState.engine = data.engine || 'sqlite';
    researcherState.sheetsMirrorEnabled = Boolean(data.sheetsMirrorEnabled);
    if (researcherState.authenticated) {
      await loadResearcherData();
    } else {
      render();
    }
  } catch {
    researcherState.checked = true;
    researcherState.loginError = 'Unable to contact server.';
    render();
  }
}

async function loadResearcherData() {
  researcherState.loading = true;
  render();
  try {
    const filter = researcherState.filter;
    const [aRes, rRes, sRes] = await Promise.all([
      fetch(`/api/admin/analytics?filter=${encodeURIComponent(filter)}`),
      fetch(`/api/admin/responses?filter=${encodeURIComponent(filter)}`),
      fetch('/api/admin/subscribers')
    ]);
    if (aRes.status === 401 || rRes.status === 401) {
      researcherState.authenticated = false;
      researcherState.loading = false;
      render();
      return;
    }
    const [analytics, responsesData, subsData] = await Promise.all([
      aRes.json(),
      rRes.json(),
      sRes.json()
    ]);
    researcherState.analytics = analytics;
    researcherState.responses = responsesData.responses || [];
    researcherState.subscribers = subsData.subscribers || [];
    researcherState.engine = analytics.engine || researcherState.engine;
    researcherState.sheetsMirrorEnabled = Boolean(analytics.sheetsMirrorEnabled);
  } catch {
    showToast('Failed to load analytics data.');
  } finally {
    researcherState.loading = false;
    render();
  }
}

function renderResearcherView() {
  if (!researcherState.checked) {
    return `<section class="panel loading-panel"><p class="subtitle" style="margin:0;">Checking researcher session…</p></section>`;
  }

  if (!researcherState.authenticated) {
    return `<section class="panel">
      <div class="eyebrow">Researcher Mode &middot; Protected Access</div>
      <h2>Sign in to view database analytics</h2>
      <p class="subtitle">Responses are stored securely on the server database so anonymous respondents cannot view or alter each other’s submissions.</p>
      <form class="login-form" id="researcherLoginForm">
        <label for="researcherPasswordInput">Researcher Password</label>
        <input type="password" id="researcherPasswordInput" autocomplete="current-password" placeholder="Enter your RESEARCHER_PASSWORD" required>
        <div class="error-banner ${researcherState.loginError ? 'visible' : ''}" role="alert">${esc(researcherState.loginError)}</div>
        <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary">Sign In</button>
          <button type="button" class="btn btn-secondary" data-action="exitResearcher">Return to Survey</button>
        </div>
      </form>
    </section>`;
  }

  const a = researcherState.analytics;
  const counts = (a && a.counts) || { A: 0, B: 0, C: 0, total: 0, subscribers: 0 };

  let bodyHtml = '';
  if (researcherState.loading || !a) {
    bodyHtml = `<div class="notice-note" style="text-align:center;padding:24px;">Loading live database records…</div>`;
  } else if (researcherState.viewTab === 'optins') {
    bodyHtml = `
      <h3 class="section-subhead">Isolated Release-Update Opt-Ins (${researcherState.subscribers.length})</h3>
      <p class="q-hint">Stored in a dedicated table with zero link to any anonymous survey response.</p>
      ${researcherState.subscribers.length === 0
        ? `<div class="notice-note" style="text-align:center;">No opt-in email addresses recorded yet.</div>`
        : `<div class="table-wrap">
            <table>
              <thead><tr><th>Email</th><th>Saved At</th></tr></thead>
              <tbody>
                ${researcherState.subscribers.map(s => `
                  <tr>
                    <td>${esc(s.email)}</td>
                    <td class="mono">${esc(s.savedAt.slice(0, 19).replace('T', ' '))}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`}`;
  } else if (researcherState.viewTab === 'responses') {
    bodyHtml = `
      <h3 class="section-subhead">Individual Responses — Filter: ${esc(researcherState.filter)} (${researcherState.responses.length})</h3>
      ${researcherState.responses.length === 0
        ? `<div class="notice-note" style="text-align:center;">No responses recorded for this filter yet.</div>`
        : `<div class="table-wrap">
            <table>
              <thead><tr><th>Receipt ID</th><th>Group</th><th>Submitted</th><th>Duration</th><th>Interest</th><th>Action</th></tr></thead>
              <tbody>
                ${researcherState.responses.map(r => `
                  <tr>
                    <td class="mono">${esc(r.responseId)}</td>
                    <td><span class="badge">${esc(r.group)}</span></td>
                    <td class="mono">${esc(r.submittedAt.slice(0, 16).replace('T', ' '))}</td>
                    <td>${r.durationSeconds != null ? `${Math.round(r.durationSeconds / 60 * 10) / 10}m` : '—'}</td>
                    <td>${r.group === 'C' ? esc((r.answers && r.answers.groupCNote ? r.answers.groupCNote.slice(0, 40) : 'Completed reader')) : (r.answers && r.answers.f_interest ? `${esc(r.answers.f_interest)} / 5` : '—')}</td>
                    <td><button type="button" class="btn btn-danger-outline btn-xs" data-action="deleteOne" data-id="${esc(r.responseId)}">Delete</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`}`;
  } else {
    // Summary tab
    if (a.sampleSize === 0) {
      bodyHtml = `<div class="notice-note" style="text-align:center;padding:28px 20px;">
        <strong>No responses recorded for this filter yet.</strong><br>
        Share your survey link or import exported JSON files to inspect aggregate metrics.
      </div>`;
    } else if (researcherState.filter === 'C') {
      bodyHtml = `
        <h3 class="section-subhead">Separate Group C Notes</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Receipt ID</th><th>Date</th><th>Note</th></tr></thead>
            <tbody>
              ${a.groupCNotes.map(n => `
                <tr>
                  <td class="mono">${esc(n.responseId)}</td>
                  <td class="mono">${esc(n.submittedAt.slice(0, 10))}</td>
                  <td>${esc(n.note || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } else {
      const renderRankTable = (label, items) => `
        <tr>
          <td><strong>${esc(label)}</strong></td>
          <td>${items.length ? items.map(i => `${esc(i.label)} (${i.count})`).join('<br>') : '—'}</td>
        </tr>`;

      bodyHtml = `
        <div class="stat-grid">
          <div class="stat-box"><div class="num">${a.sampleSize}</div><div class="lbl">Filtered Sample (n)</div></div>
          <div class="stat-box"><div class="num">${a.premiseInterestedPct}%</div><div class="lbl">Premise Interested</div></div>
          <div class="stat-box"><div class="num">${a.avgReadInterest !== null ? a.avgReadInterest.toFixed(2) : '—'}</div><div class="lbl">Avg. Read Interest / 5</div></div>
          <div class="stat-box"><div class="num">${a.avgDurationSeconds !== null ? (a.avgDurationSeconds / 60).toFixed(1) + 'm' : '—'}</div><div class="lbl">Avg. Time Spent</div></div>
        </div>

        <h3 class="section-subhead">Average Rating per Extract (1–5)</h3>
        <div style="margin:12px 0 24px;">
          ${a.extractRatings.map(item => `
            <div class="bar-row">
              <div class="bar-meta">
                <span>${esc(item.label)} — ${esc(item.title)}</span>
                <span><strong>${item.avgOverall !== null ? item.avgOverall.toFixed(2) : '—'}</strong> / 5 <span style="color:var(--text-subtle);font-size:0.78rem;">(continue: ${item.avgContinue !== null ? item.avgContinue.toFixed(2) : '—'})</span></span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${item.avgOverall !== null ? Math.round((item.avgOverall / 5) * 100) : 0}%;"></div></div>
            </div>`).join('')}
        </div>

        <div class="table-wrap">
          <table>
            <thead><tr><th>Metric</th><th>Selections</th></tr></thead>
            <tbody>
              ${renderRankTable('Most Enjoyed Extract', a.topEnjoyed)}
              ${renderRankTable('Least Engaging Extract', a.leastEngaging)}
              ${renderRankTable('Most Curious Extract', a.topCurious)}
              ${renderRankTable('Most Appealing Aspect', a.appealAspects)}
              ${renderRankTable('Interest Shift vs. Premise', a.interestShift)}
              ${renderRankTable('Reading Intent', a.readIntent)}
              ${renderRankTable('Would Recommend', a.recommend)}
            </tbody>
          </table>
        </div>

        ${a.qualitative && a.qualitative.length > 0 ? `
          <h3 class="section-subhead">Open-Ended Qualitative Comments</h3>
          ${a.qualitative.map(sec => `
            <details class="details-block">
              <summary>${esc(sec.label)} <span class="badge">${sec.entries.length}</span></summary>
              <div class="details-body">
                ${sec.entries.map(en => `
                  <div class="quote-item">
                    <div class="quote-meta">Group ${esc(en.group)} &middot; ${esc(en.submittedAt.slice(0, 10))} &middot; <span class="mono">${esc(en.responseId)}</span></div>
                    <div>${esc(en.text)}</div>
                  </div>`).join('')}
              </div>
            </details>`).join('')}
        ` : ''}`;
    }
  }

  return `<section class="panel">
    <div class="researcher-top-actions">
      <div class="eyebrow" style="margin:0;">
        Researcher Mode
        <span class="badge badge-ok">${esc(researcherState.engine.toUpperCase())} DB Connected</span>
        ${researcherState.sheetsMirrorEnabled ? `<span class="badge">Sheets Mirror On</span>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" data-action="copyLink">Copy Survey Link</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="refreshData">Refresh</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="logout">Sign Out</button>
      </div>
    </div>

    <h2>Audience-Interest Analytics</h2>
    <p class="subtitle">Live aggregate view from the central database. Group C (completed readers) is strictly excluded from the primary Groups A &amp; B analysis.</p>

    <div class="stat-grid">
      <div class="stat-box"><div class="num">${counts.A}</div><div class="lbl">Group A · Unfamiliar</div></div>
      <div class="stat-box"><div class="num">${counts.B}</div><div class="lbl">Group B · Partial</div></div>
      <div class="stat-box"><div class="num">${counts.C}</div><div class="lbl">Group C · Completed</div></div>
      <div class="stat-box"><div class="num">${counts.subscribers}</div><div class="lbl">Separate Opt-Ins</div></div>
    </div>

    <div class="pill-tabs" aria-label="Exposure group filter">
      <button type="button" class="pill-tab ${researcherState.filter === 'AB' ? 'active' : ''}" data-action="rfilter" data-val="AB">Primary (A + B)</button>
      <button type="button" class="pill-tab ${researcherState.filter === 'A' ? 'active' : ''}" data-action="rfilter" data-val="A">Group A Only</button>
      <button type="button" class="pill-tab ${researcherState.filter === 'B' ? 'active' : ''}" data-action="rfilter" data-val="B">Group B Only</button>
      <button type="button" class="pill-tab ${researcherState.filter === 'C' ? 'active' : ''}" data-action="rfilter" data-val="C">Group C (Separate)</button>
    </div>

    <div class="pill-tabs" aria-label="View section" style="margin-top:-6px;">
      <button type="button" class="pill-tab ${researcherState.viewTab === 'summary' ? 'active' : ''}" data-action="rtab" data-val="summary">Analytics Summary</button>
      <button type="button" class="pill-tab ${researcherState.viewTab === 'responses' ? 'active' : ''}" data-action="rtab" data-val="responses">Responses Table</button>
      <button type="button" class="pill-tab ${researcherState.viewTab === 'optins' ? 'active' : ''}" data-action="rtab" data-val="optins">Separate Opt-Ins</button>
    </div>

    ${bodyHtml}

    <div class="nav-bar">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a class="btn btn-secondary btn-sm" href="/api/admin/export/json">Export JSON</a>
        <a class="btn btn-secondary btn-sm" href="/api/admin/export/csv?filter=ALL">Export CSV</a>
        <a class="btn btn-secondary btn-sm" href="/api/admin/export/subscribers.csv">Export Opt-Ins CSV</a>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          Import JSON
          <input type="file" id="importJsonInput" accept="application/json" style="display:none;">
        </label>
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="askClear">Clear Database</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-action="exitResearcher">Return to Survey</button>
    </div>

    <div class="inline-confirm ${researcherState.clearConfirm ? 'show' : ''}" id="clearConfirmBox">
      <span>Permanently delete all responses and separate email opt-ins from the database?</span>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" data-action="cancelClear">Cancel</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="confirmClear">Yes, Delete All</button>
      </div>
    </div>
  </section>`;
}

function bindResearcherEvents() {
  const app = document.getElementById('app');

  const loginForm = document.getElementById('researcherLoginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('researcherPasswordInput');
      const password = input ? input.value : '';
      researcherState.loginError = '';
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          researcherState.loginError = data.error || 'Incorrect password.';
          render();
          return;
        }
        researcherState.authenticated = true;
        researcherState.engine = data.engine || researcherState.engine;
        researcherState.sheetsMirrorEnabled = Boolean(data.sheetsMirrorEnabled);
        await loadResearcherData();
      } catch {
        researcherState.loginError = 'Unable to sign in right now.';
        render();
      }
    });
  }

  app.querySelectorAll('[data-action="rfilter"]').forEach(el => {
    el.addEventListener('click', (e) => {
      researcherState.filter = e.currentTarget.dataset.val;
      loadResearcherData();
    });
  });

  app.querySelectorAll('[data-action="rtab"]').forEach(el => {
    el.addEventListener('click', (e) => {
      researcherState.viewTab = e.currentTarget.dataset.val;
      render();
    });
  });

  app.querySelectorAll('[data-action="deleteOne"]').forEach(el => {
    el.addEventListener('click', async (e) => {
      const id = e.currentTarget.dataset.id;
      try {
        const res = await fetch(`/api/admin/responses/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) { showToast('Could not delete response.'); return; }
        showToast(`Deleted ${id}`);
        loadResearcherData();
      } catch {
        showToast('Failed to delete response.');
      }
    });
  });

  const refreshBtn = app.querySelector('[data-action="refreshData"]');
  if (refreshBtn) refreshBtn.addEventListener('click', loadResearcherData);

  const copyBtn = app.querySelector('[data-action="copyLink"]');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.origin);
        showToast('Survey link copied to clipboard.');
      } catch {
        showToast(window.location.origin);
      }
    });
  }

  const logoutBtn = app.querySelector('[data-action="logout"]');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
      researcherState.authenticated = false;
      researcherState.analytics = null;
      researcherState.responses = [];
      researcherState.subscribers = [];
      render();
      showToast('Signed out.');
    });
  }

  const impInput = document.getElementById('importJsonInput');
  if (impInput) {
    impInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const res = await fetch('/api/admin/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed)
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Import failed.');
          showToast(`Imported ${data.added} new response(s) (${data.skipped} skipped).`);
          loadResearcherData();
        } catch (err) {
          showToast(err.message || 'Could not parse JSON file.');
        }
      };
      reader.readAsText(file);
    });
  }

  const askClear = app.querySelector('[data-action="askClear"]');
  if (askClear) {
    askClear.addEventListener('click', () => {
      researcherState.clearConfirm = true;
      render();
    });
  }

  const cancelClear = app.querySelector('[data-action="cancelClear"]');
  if (cancelClear) {
    cancelClear.addEventListener('click', () => {
      researcherState.clearConfirm = false;
      render();
    });
  }

  const confirmClear = app.querySelector('[data-action="confirmClear"]');
  if (confirmClear) {
    confirmClear.addEventListener('click', async () => {
      try {
        const res = await fetch('/api/admin/clear', {
          method: 'DELETE',
          headers: { 'X-Confirm-Clear': 'YES' }
        });
        if (!res.ok) throw new Error('Clear failed');
        researcherState.clearConfirm = false;
        showToast('Database cleared.');
        loadResearcherData();
      } catch {
        showToast('Could not clear database.');
      }
    });
  }

  app.querySelectorAll('[data-action="exitResearcher"]').forEach(el => {
    el.addEventListener('click', () => {
      state.mode = 'survey';
      render();
      scrollToTop();
    });
  });
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

/* ==================== Bootstrap ==================== */

document.getElementById('toggleResearcherBtn').addEventListener('click', () => {
  if (state.mode === 'researcher') {
    state.mode = 'survey';
    render();
    scrollToTop();
  } else {
    openResearcherView();
  }
});

document.getElementById('brandHomeBtn').addEventListener('click', () => {
  state.mode = 'survey';
  if (state.stepIndex === STEPS.length - 1) {
    resetSurvey();
  } else {
    state.stepIndex = 0;
    render();
    scrollToTop();
  }
});

async function init() {
  try {
    const res = await fetch('/api/survey-config');
    if (!res.ok) throw new Error('Config load failed');
    const data = await res.json();
    STUDY_META = data.meta || STUDY_META;
    EXTRACTS = Array.isArray(data.extracts) ? data.extracts : [];
    render();
  } catch {
    document.getElementById('app').innerHTML = `
      <section class="panel" style="text-align:center;">
        <div class="eyebrow" style="justify-content:center;">Connection Issue</div>
        <h2>Could not load the survey</h2>
        <p class="subtitle" style="margin:0 auto 20px;">Please check your connection and reload the page.</p>
        <button type="button" class="btn btn-primary" id="reloadSurveyBtn">Try Again</button>
      </section>`;
    document.getElementById('reloadSurveyBtn')?.addEventListener('click', () => window.location.reload());
  }
}

init();
