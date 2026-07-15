/**
 * Page render functions.
 * Phase 1 gave every page a proper empty state; Phase 2 rebuilds those
 * using the shared component library (js/core/ui.js) instead of ad-hoc
 * markup, and adds a dev-only "Design Kit" page so Phase 2 can be
 * QA'd visually before any real feature is built on top of it.
 */
import {
  createButton, createCard, openDialog, openBottomSheet,
  createTextField, createTextArea, createSearchBar, createSkeletonList,
  createProgressBar, createProgressRing, createLoadingInline,
  createErrorState, createEmptyState, renderFractionsInText, createSelectField,
  renderMathSegment,
} from '../core/ui.js';
import { db } from '../core/db.js';
import { getStudyQueues, calculateStreak } from '../core/study.js';
import { categoryRepository, flashcardRepository, studySessionRepository, reviewHistoryRepository, aiConversationRepository } from '../core/repositories.js';
import { router } from '../core/router.js';
import { createAiConversationModel, createFlashcardModel, createCategoryModel } from '../core/models.js';

export async function renderHome(container) {
  // Show standard skeleton while fetching async data
  container.innerHTML = '';
  const skeleton = createSkeletonList(3);
  container.appendChild(skeleton);

  const categories = await categoryRepository.getAll();
  const queues = await getStudyQueues(); // Global queues
  const streak = await calculateStreak();

  const todayStr = new Date().toISOString().split('T')[0];
  const sessions = await studySessionRepository.getAll();
  const todaySessions = sessions.filter(s => s.date === todayStr);
  const reviewedToday = todaySessions.reduce((acc, curr) => acc + (curr.cardsReviewed || 0), 0);

  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:var(--space-3);width:100%;max-width:var(--max-content-w);margin:0 auto;';
  container.appendChild(wrap);

  // 1. Study Streak Widget (if active)
  if (streak.currentStreak > 0) {
    const streakWidget = document.createElement('div');
    streakWidget.style.cssText = `
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent);
      padding: var(--space-3);
      border-radius: var(--radius-card);
      display: flex;
      align-items: center;
      gap: var(--space-3);
      color: var(--color-accent);
      font-weight: 700;
      box-shadow: var(--shadow-sm);
    `;
    streakWidget.innerHTML = `
      <div style="font-size:32px; animation: flamePulse 2s infinite ease-in-out; display:flex; align-items:center; justify-content:center;">
        <span class="material-symbols-rounded" style="font-size:36px; color:var(--color-accent);">local_fire_department</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:2px; text-align:right;">
        <span style="font-size:var(--text-body); font-weight:800;">استمرار شما در یادگیری تحسین‌برانگیز است!</span>
        <span style="font-size:var(--text-caption); font-weight:600; opacity:0.9;">${streak.currentStreak.toLocaleString('fa-IR')} روز مطالعه متوالی. هدف روزانه را حفظ کنید!</span>
      </div>
    `;
    wrap.appendChild(streakWidget);
  }

  // 1.5 Daily Study Goal Progress Widget
  if (categories.length > 0) {
    const dailyGoalStr = await db.getSetting('daily_study_goal', '20');
    const dailyGoal = parseInt(dailyGoalStr, 10) || 20;
    const goalProgress = Math.min(100, Math.floor((reviewedToday / dailyGoal) * 100));

    const goalCard = document.createElement('div');
    goalCard.className = 'ds-card';
    goalCard.style.cssText = `
      background: var(--bg-card);
      border: 1px solid var(--border-soft);
      padding: var(--space-3);
      border-radius: var(--radius-card);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      box-shadow: var(--shadow-sm);
    `;
    
    const goalHeader = document.createElement('div');
    goalHeader.style.cssText = 'display:flex; justify-content:space-between; align-items:center;';
    
    const goalTitle = document.createElement('span');
    goalTitle.style.cssText = 'font-size:14px; font-weight:700; color:var(--text-primary); display:flex; align-items:center; gap:var(--space-1);';
    goalTitle.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px; color:var(--color-primary);">track_changes</span> هدف روزانه مطالعه';
    
    const goalStats = document.createElement('span');
    goalStats.style.cssText = 'font-size:12px; font-weight:600; color:var(--text-secondary);';
    goalStats.innerHTML = `${reviewedToday.toLocaleString('fa-IR')} از ${dailyGoal.toLocaleString('fa-IR')} کارت`;
    
    goalHeader.append(goalTitle, goalStats);
    
    const pBar = createProgressBar(goalProgress);
    
    const goalFooter = document.createElement('div');
    goalFooter.style.cssText = 'font-size:12px; color:var(--text-secondary); text-align:right;';
    if (reviewedToday >= dailyGoal) {
      goalFooter.style.cssText = 'font-size:12px; color:var(--text-secondary); text-align:right; display:flex; align-items:center; gap:var(--space-1);';
      goalFooter.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px; color:#10B981;">celebration</span> <span style="color:#10B981; font-weight:700;">هدف امروز انجام شد! کار خود را عالی انجام دادید.</span>';
    } else {
      goalFooter.textContent = `فقط ${(dailyGoal - reviewedToday).toLocaleString('fa-IR')} کارت دیگر برای تکمیل هدف امروز باقی مانده است.`;
    }
    
    goalCard.append(goalHeader, pBar, goalFooter);
    wrap.appendChild(goalCard);
  }

  // 1.6 Pomodoro Focus Timer entry point — always shown, even for brand-new
  // users with no categories yet, since it doesn't depend on flashcard data.
  {
    const pomodoroCard = document.createElement('div');
    pomodoroCard.className = 'ds-card hover-lift';
    pomodoroCard.style.cssText = 'padding:var(--space-3); display:flex; justify-content:space-between; align-items:center; cursor:pointer; gap:var(--space-2);';
    pomodoroCard.addEventListener('click', () => router.navigate('pomodoro'));

    const leftSide = document.createElement('div');
    leftSide.style.cssText = 'display:flex; align-items:center; gap:var(--space-3); text-align:right;';

    const iconBox = document.createElement('div');
    iconBox.style.cssText = 'width:44px; height:44px; border-radius:12px; background:var(--color-secondary-soft); color:var(--color-secondary); display:flex; align-items:center; justify-content:center;';
    iconBox.innerHTML = '<span class="material-symbols-rounded">schedule</span>';

    const infoBox = document.createElement('div');
    infoBox.style.cssText = 'display:flex; flex-direction:column; gap:2px;';

    const title = document.createElement('span');
    title.style.cssText = 'font-weight:700; color:var(--text-primary); font-size:var(--text-body);';
    title.textContent = 'تایمر پومودورو';

    const sub = document.createElement('span');
    sub.style.cssText = 'font-size:var(--text-caption); color:var(--text-tertiary);';
    sub.textContent = 'بدون حواس‌پرتی تمرکز کنید';

    infoBox.append(title, sub);
    leftSide.append(iconBox, infoBox);

    const chevron = document.createElement('span');
    chevron.className = 'material-symbols-rounded';
    chevron.style.color = 'var(--text-tertiary)';
    chevron.textContent = 'chevron_left';

    pomodoroCard.append(leftSide, chevron);
    wrap.appendChild(pomodoroCard);
  }

  // 2. Main FSRS Smart Review Action Card
  const totalDue = queues.due.length + queues.learning.length;
  const totalNew = queues.new.length;

  if (navigator.setAppBadge) {
    if (totalDue > 0) {
      navigator.setAppBadge(totalDue).catch(() => {});
    } else {
      navigator.clearAppBadge().catch(() => {});
    }
  }

  if (totalDue > 0 || totalNew > 0) {
    const mainActionRow = document.createElement('div');
    mainActionRow.className = 'ds-card';
    mainActionRow.style.cssText = `
      background: var(--bg-card);
      border: 1.5px solid var(--border-soft);
      border-radius: var(--radius-card);
      padding: var(--space-4) var(--space-5);
      display: flex;
      flex-flow: row-reverse wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-5);
      box-shadow: var(--shadow-sm);
    `;

    // Right Column: Text & CTA & Live Badges
    const infoCol = document.createElement('div');
    infoCol.style.cssText = `
      flex: 1.2;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-width: 260px;
      text-align: right;
    `;

    const badge = document.createElement('div');
    badge.style.cssText = `
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 800;
      background: var(--color-primary-soft);
      color: var(--color-primary);
      padding: 4px 10px;
      border-radius: var(--radius-pill);
      width: max-content;
    `;
    badge.innerHTML = '<span class="material-symbols-rounded" style="font-size: 12px;">auto_awesome</span>الگوریتم هوشمند FSRS';

    const title = document.createElement('h2');
    title.style.cssText = `
      font-size: 16px;
      font-weight: 800;
      color: var(--text-primary);
      margin: 0;
    `;
    title.textContent = 'برنامه مرور امروز شما';

    const description = document.createElement('p');
    description.style.cssText = `
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
      line-height: var(--lh-normal);
      margin: 0;
    `;
    description.textContent = 'امروز زمان تثبیت آموخته‌ها فرا رسیده است. فلش‌کارت‌های خود را طبق برنامه‌ریزی هوشمندانه مطالعه کنید تا به حافظه بلندمدت سپرده شوند.';

    // Mini literal badges row
    const statsRow = document.createElement('div');
    statsRow.style.cssText = `
      display: flex;
      gap: var(--space-3);
      margin-top: 4px;
      margin-bottom: 4px;
      flex-wrap: wrap;
    `;

    const makeStatItem = (value, label, color, icon) => {
      const item = document.createElement('div');
      item.style.cssText = 'display:flex; align-items:center; gap:4px; font-size:11px; font-weight:700; color:var(--text-secondary);';
      item.innerHTML = `
        <span class="material-symbols-rounded" style="font-size:14px; color:${color};">${icon}</span>
        <span>${label}:</span>
        <span style="font-family:var(--font-mono); color:var(--text-primary); font-weight:800;">${value.toLocaleString('fa-IR')}</span>
      `;
      return item;
    };

    const dueItem = makeStatItem(totalDue, 'آماده مرور', 'var(--color-primary)', 'schedule');
    const newItem = makeStatItem(totalNew, 'کارت جدید', 'var(--color-accent)', 'auto_awesome');
    const doneItem = makeStatItem(reviewedToday, 'خوانده شده', 'var(--color-success)', 'check_circle');

    statsRow.append(dueItem, newItem, doneItem);

    const startBtn = createButton({
      label: 'شروع مرور روزانه',
      icon: 'play_circle',
      variant: 'primary',
      onClick: () => router.navigate('study')
    });
    startBtn.style.marginTop = 'var(--space-2)';
    startBtn.style.width = '100%';
    startBtn.style.height = '42px';

    infoCol.append(badge, title, description, statsRow, startBtn);

    // Left Column: Compact Dynamic Circular Progress Ring
    const visualCol = document.createElement('div');
    visualCol.style.cssText = `
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 6px;
      max-width: 150px;
      width: 100%;
      margin: 0 auto;
    `;

    const totalToday = reviewedToday + totalDue + totalNew;
    const progressPercent = totalToday > 0 ? Math.round((reviewedToday / totalToday) * 100) : 100;

    const ringWrapper = document.createElement('div');
    ringWrapper.style.cssText = `
      position: relative;
      width: 86px;
      height: 86px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform var(--duration-fast) var(--ease-standard);
    `;
    ringWrapper.addEventListener('mouseenter', () => {
      ringWrapper.style.transform = 'scale(1.05)';
    });
    ringWrapper.addEventListener('mouseleave', () => {
      ringWrapper.style.transform = 'none';
    });

    const svgNamespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('width', '86');
    svg.setAttribute('height', '86');
    svg.style.cssText = 'transform: rotate(-90deg); width: 86px; height: 86px;';

    const track = document.createElementNS(svgNamespace, 'circle');
    track.setAttribute('cx', '43');
    track.setAttribute('cy', '43');
    track.setAttribute('r', '37');
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke', 'var(--border-soft)');
    track.setAttribute('stroke-width', '6');
    svg.appendChild(track);

    const fill = document.createElementNS(svgNamespace, 'circle');
    fill.setAttribute('cx', '43');
    fill.setAttribute('cy', '43');
    fill.setAttribute('r', '37');
    fill.setAttribute('fill', 'none');
    const ringColor = progressPercent === 100 ? 'var(--color-success)' : 'var(--color-primary)';
    fill.setAttribute('stroke', ringColor);
    fill.setAttribute('stroke-width', '6');
    fill.setAttribute('stroke-linecap', 'round');

    const circumference = 2 * Math.PI * 37; // ≈ 232.47
    fill.setAttribute('stroke-dasharray', circumference.toString());
    fill.setAttribute('stroke-dashoffset', circumference.toString());
    fill.style.transition = 'stroke-dashoffset 1s cubic-bezier(0.16, 1, 0.3, 1)';
    svg.appendChild(fill);

    ringWrapper.appendChild(svg);

    setTimeout(() => {
      const offset = circumference - (progressPercent / 100) * circumference;
      fill.setAttribute('stroke-dashoffset', offset.toString());
    }, 50);

    const centerText = document.createElement('div');
    centerText.style.cssText = `
      position: absolute;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
    `;
    if (progressPercent === 100) {
      centerText.innerHTML = `
        <span class="material-symbols-rounded" style="font-size: 24px; color: var(--color-success); font-weight: 900;">check</span>
      `;
    } else {
      centerText.innerHTML = `
        <span style="font-family: var(--font-mono); font-size: 16px; font-weight: 800; color: var(--text-primary);">${progressPercent.toLocaleString('fa-IR')}٪</span>
      `;
    }
    ringWrapper.appendChild(centerText);

    const captionLabel = document.createElement('span');
    captionLabel.style.cssText = `
      font-size: 10px;
      font-weight: 700;
      color: var(--text-tertiary);
    `;
    captionLabel.textContent = 'پیشرفت مطالعه امروز';

    visualCol.append(ringWrapper, captionLabel);

    mainActionRow.append(infoCol, visualCol);
    wrap.appendChild(mainActionRow);
  } else if (categories.length > 0) {
    // All up to date
    const upToDateCard = document.createElement('div');
    upToDateCard.className = 'ds-card';
    upToDateCard.style.cssText = 'background:var(--bg-card); border:1.5px solid var(--border-subtle); padding:var(--space-4); text-align:center; display:flex; flex-direction:column; align-items:center; gap:var(--space-2);';
    
    const icon = document.createElement('span');
    icon.className = 'material-symbols-rounded';
    icon.style.cssText = 'font-size:48px; color:var(--color-success);';
    icon.textContent = 'emoji_events';

    const title = document.createElement('h3');
    title.style.cssText = 'font-size:var(--text-section); font-weight:800; color:var(--text-primary); margin:0;';
    title.textContent = 'کارت‌های شما کاملاً به‌روز هستند!';

    const sub = document.createElement('p');
    sub.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); margin:0;';
    sub.textContent = 'کار فوق‌العاده‌ای انجام دادید. الگوریتم FSRS زمان مرور بعدی را اعلام خواهد کرد.';

    upToDateCard.append(icon, title, sub);
    wrap.appendChild(upToDateCard);
  } else {
    // No categories yet, show friendly initial empty state
    wrap.appendChild(
      createEmptyState({
        icon: 'auto_awesome',
        title: 'هنوز چیزی برای مطالعه نیست',
        desc: 'وقتی اولین دسته و فلش‌کارت را در کتابخانه بسازید، برنامه‌ی امروز، پیشرفت روزانه و پیشنهادهای هوش مصنوعی همین‌جا نمایش داده می‌شوند.',
        action: createButton({
          label: 'ساخت اولین دسته در کتابخانه',
          icon: 'library_books',
          onClick: () => router.navigate('library')
        })
      })
    );
    return;
  }

  // 3. Active / Recent Categories List
  if (categories.length > 0) {
    const header = document.createElement('h3');
    header.style.cssText = 'font-size:var(--text-section); font-weight:800; color:var(--text-primary); margin-top:var(--space-3); margin-bottom:var(--space-2); text-align:right;';
    header.textContent = 'دسته‌های فعال شما';
    wrap.appendChild(header);

    const listContainer = document.createElement('div');
    listContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
    wrap.appendChild(listContainer);

    for (const cat of categories) {
      const catQueues = await getStudyQueues(cat.id);
      const catDue = catQueues.due.length + catQueues.learning.length;
      const catNew = catQueues.new.length;

      const catCard = document.createElement('div');
      catCard.className = 'ds-card hover-lift';
      catCard.style.cssText = 'padding:var(--space-3); display:flex; justify-content:space-between; align-items:center; cursor:pointer; gap:var(--space-2);';
      catCard.addEventListener('click', () => router.navigate('category', cat.id));

      const leftSide = document.createElement('div');
      leftSide.style.cssText = 'display:flex; align-items:center; gap:var(--space-3); text-align:right;';

      const iconBox = document.createElement('div');
      iconBox.style.cssText = `width:44px; height:44px; border-radius:12px; background:${cat.themeColor}12; color:${cat.themeColor}; display:flex; align-items:center; justify-content:center;`;
      iconBox.innerHTML = `<span class="material-symbols-rounded">${cat.icon || 'folder'}</span>`;

      const infoBox = document.createElement('div');
      infoBox.style.cssText = 'display:flex; flex-direction:column; gap:2px;';
      
      const title = document.createElement('span');
      title.style.cssText = 'font-weight:700; color:var(--text-primary); font-size:var(--text-body);';
      title.textContent = cat.title;

      const badge = document.createElement('span');
      badge.style.cssText = 'font-size:var(--text-caption); color:var(--text-tertiary);';
      badge.innerHTML = `<span style="font-weight:600; color:var(--color-primary);">${catDue.toLocaleString('fa-IR')} مرور</span> · <span style="font-weight:600; color:var(--color-accent);">${catNew.toLocaleString('fa-IR')} جدید</span>`;

      infoBox.append(title, badge);
      leftSide.append(iconBox, infoBox);

      const actionBtn = document.createElement('button');
      actionBtn.className = 'icon-btn';
      actionBtn.innerHTML = '<span class="material-symbols-rounded">chevron_left</span>';

      catCard.append(leftSide, actionBtn);
      listContainer.appendChild(catCard);
    }
  }

  // 4. Global Quick-Add Button (FAB) (Point 7)
  const globalFab = document.createElement('button');
  globalFab.className = 'fab';
  globalFab.setAttribute('aria-label', 'افزودن سریع');
  globalFab.innerHTML = '<span class="material-symbols-rounded">add</span>';
  globalFab.addEventListener('click', () => openQuickAddSheet());
  container.appendChild(globalFab);
}

// Global Quick-Add Sheet and PDF/Manual flows
async function openQuickAddSheet() {
  const categories = await categoryRepository.getAll();

  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

  const options = [
    { icon: 'description', label: 'تولید کارت از فایل PDF (با هوش مصنوعی)', action: () => startPdfEngineFlow(categories) },
    { icon: 'edit_note', label: 'ایجاد فلش‌کارت دستی', action: () => openManualCardDialog(categories) },
    { icon: 'photo_camera', label: 'ساخت فلش‌کارت با عکس‌برداری (OCR)', action: () => openOcrFlow(categories) },
    { icon: 'create_new_folder', label: 'ایجاد دسته جدید', action: () => openNewCategoryDialog() }
  ];

  options.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'card card-interactive';
    btn.style.cssText = 'display:flex; align-items:center; gap:var(--space-3); padding:var(--space-3); width:100%; border-radius:var(--radius-card); text-align:right; font-weight:700;';
    btn.innerHTML = `
      <span class="material-symbols-rounded" style="color:var(--color-primary); font-size:24px;">${opt.icon}</span>
      <span style="font-size:var(--text-body); color:var(--text-primary);">${opt.label}</span>
    `;
    btn.addEventListener('click', () => {
      overlay.remove(); // close bottom sheet
      opt.action();
    });
    content.appendChild(btn);
  });

  const overlay = openBottomSheet({
    title: 'افزودن سریع (Quick Add)',
    content
  });
}

// PDF Flashcard generator flow (Point 1 - PDF Engine)
async function startPdfEngineFlow(categories) {
  if (categories.length === 0) {
    openDialog({
      title: 'دسته یافت نشد',
      content: 'لطفاً ابتدا یک دسته جدید ایجاد کنید تا بتوان فلش‌کارت‌ها را به آن اضافه کرد.',
      actions: [
        { label: 'ایجاد دسته جدید', variant: 'primary', onClick: () => openNewCategoryDialog() },
        { label: 'انصراف', variant: 'secondary' }
      ]
    });
    return;
  }

  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

  const selectLabel = document.createElement('label');
  selectLabel.className = 'input-label';
  selectLabel.textContent = 'انتخاب دسته هدف:';
  
  const select = document.createElement('select');
  select.className = 'text-input';
  select.style.cssText = 'margin-bottom: var(--space-2);';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.title;
    select.appendChild(opt);
  });

  const uploadBox = document.createElement('div');
  uploadBox.style.cssText = 'border: 2px dashed var(--border-strong); border-radius: var(--radius-card); padding: var(--space-5); text-align: center; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: var(--space-2); background: var(--bg-primary); transition: background var(--duration-fast);';
  uploadBox.innerHTML = `
    <span class="material-symbols-rounded" style="font-size: 48px; color: var(--color-primary);">cloud_upload</span>
    <span style="font-size: 14px; font-weight: 700; color: var(--text-primary);">انتخاب فایل PDF یا رها کردن آن اینجا</span>
    <span style="font-size: 12px; color: var(--text-secondary);">حداکثر حجم ۱۰ مگابایت</span>
  `;

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.pdf';
  fileInput.style.display = 'none';
  uploadBox.appendChild(fileInput);

  uploadBox.addEventListener('click', () => fileInput.click());

  uploadBox.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadBox.style.background = 'var(--color-primary-soft)';
  });
  uploadBox.addEventListener('dragleave', () => {
    uploadBox.style.background = 'var(--bg-primary)';
  });
  uploadBox.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadBox.style.background = 'var(--bg-primary)';
    if (e.dataTransfer.files.length > 0) {
      fileInput.files = e.dataTransfer.files;
      handleFileSelected();
    }
  });

  fileInput.addEventListener('change', () => {
    handleFileSelected();
  });

  content.append(selectLabel, select, uploadBox);

  const dialogOverlay = openDialog({
    title: 'تولید کارت از فایل PDF',
    content,
    actions: [
      { label: 'انصراف', variant: 'secondary' }
    ]
  });

  async function handleFileSelected() {
    const file = fileInput.files[0];
    if (!file) return;

    dialogOverlay.remove();

    const loadingOverlay = document.createElement('div');
    loadingOverlay.className = 'overlay';
    loadingOverlay.style.zIndex = '2000';
    loadingOverlay.innerHTML = `
      <div class="dialog-content" style="text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--space-3);">
        <div class="spinner" style="width: 48px; height: 48px;"></div>
        <h3 id="pdf-loading-text" style="font-size: 16px; font-weight: 700; color: var(--text-primary);">در حال استخراج متن از PDF...</h3>
        <p style="font-size: 13px; color: var(--text-secondary);">این فرآیند به صورت ۱۰۰٪ محلی در مرورگر شما انجام می‌شود.</p>
      </div>
    `;
    document.body.appendChild(loadingOverlay);

    try {
      const { extractTextFromPdf } = await import('../core/pdf-utils.js');
      const extracted = await extractTextFromPdf(file);
      
      const loadingTextEl = document.getElementById('pdf-loading-text');
      if (loadingTextEl) {
        loadingTextEl.textContent = 'در حال تحلیل متن با هوش مصنوعی و تولید فلش‌کارت...';
      }

      const selectedCatId = select.value;
      const category = categories.find(c => c.id === selectedCatId);
      const textToAnalyze = extracted.text.slice(0, 12000);

      const { db } = await import('../core/db.js');
      const apiKey = await db.getSetting('gemini_api_key', '');
      const preferredModel = await db.getSetting('gemini_model', '');

      const { generateCardsWithGemini } = await import('../core/gemini-client.js');
      const data = await generateCardsWithGemini({
        apiKey: apiKey || undefined,
        model: preferredModel || undefined,
        text: textToAnalyze,
        categoryTitle: category ? category.title : 'عمومی'
      });

      loadingOverlay.remove();

      let cards = [];
      try {
        cards = JSON.parse(data.text);
      } catch (pe) {
        const cleanText = data.text.replace(/```json/gi, '').replace(/```/gi, '').trim();
        cards = JSON.parse(cleanText);
      }

      if (!Array.isArray(cards) || cards.length === 0) {
        throw new Error('فرمت پاسخ هوش مصنوعی نامعتبر بود.');
      }

      openApprovalDialog(cards, selectedCatId);

    } catch (err) {
      loadingOverlay.remove();
      console.error(err);
      openDialog({
        title: 'خطا در فرآیند',
        content: err.message || 'مشکلی رخ داد. لطفاً اتصال اینترنت خود را بررسی کرده و مجدداً تلاش کنید.',
        actions: [
          { label: 'تلاش مجدد', variant: 'primary', onClick: () => startPdfEngineFlow(categories) },
          { label: 'بستن', variant: 'secondary' }
        ]
      });
    }
  }
}

// Preview and approve generated flashcards
function openApprovalDialog(initialCards, categoryId) {
  let cards = [...initialCards];

  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); max-height: 50vh; overflow-y: auto; padding-right: 4px;';

  function renderCardList() {
    content.innerHTML = '';
    if (cards.length === 0) {
      content.innerHTML = '<p style="text-align:center; color:var(--text-secondary); padding:var(--space-4);">هیچ کارتی برای تایید باقی نمانده است.</p>';
      return;
    }

    cards.forEach((card, index) => {
      const cardContainer = document.createElement('div');
      cardContainer.className = 'card';
      cardContainer.style.cssText = 'padding:var(--space-3); position:relative; display:flex; flex-direction:column; gap:var(--space-2); border-color: var(--border-strong);';

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'icon-btn';
      deleteBtn.style.cssText = 'position:absolute; left:var(--space-2); top:var(--space-2); width:32px; height:32px;';
      deleteBtn.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px; color:var(--text-primary);">delete</span>';
      deleteBtn.addEventListener('click', () => {
        cards.splice(index, 1);
        renderCardList();
      });
      cardContainer.appendChild(deleteBtn);

      const numLabel = document.createElement('span');
      numLabel.style.cssText = 'font-size:12px; font-weight:700; color:var(--color-primary);';
      numLabel.textContent = `کارت ${(index + 1).toLocaleString('fa-IR')}`;
      cardContainer.appendChild(numLabel);

      const frontGroup = document.createElement('div');
      frontGroup.className = 'input-wrapper';
      const frontLabel = document.createElement('span');
      frontLabel.className = 'input-label';
      frontLabel.textContent = 'روی کارت:';
      const frontInput = document.createElement('input');
      frontInput.className = 'text-input';
      frontInput.value = card.front || card.question || '';
      frontInput.addEventListener('input', (e) => {
        cards[index].front = e.target.value;
      });
      frontGroup.append(frontLabel, frontInput);

      const backGroup = document.createElement('div');
      backGroup.className = 'input-wrapper';
      const backLabel = document.createElement('span');
      backLabel.className = 'input-label';
      backLabel.textContent = 'پشت کارت:';
      const backInput = document.createElement('textarea');
      backInput.className = 'text-area';
      backInput.rows = 2;
      backInput.value = card.back || card.answer || '';
      backInput.addEventListener('input', (e) => {
        cards[index].back = e.target.value;
      });
      backGroup.append(backLabel, backInput);

      cardContainer.append(frontGroup, backGroup);
      content.appendChild(cardContainer);
    });
  }

  renderCardList();

  openDialog({
    title: 'پیش‌نویس کارت‌های تولید شده',
    content,
    actions: [
      { label: 'لغو', variant: 'secondary' },
      {
        label: 'ذخیره همه کارت‌های تایید شده',
        variant: 'primary',
        onClick: async () => {
          if (cards.length === 0) return;

          for (const card of cards) {
            const frontText = card.front || card.question || '';
            const backText = card.back || card.answer || '';
            if (!frontText.trim()) continue;

            const newCard = createFlashcardModel({
              categoryId,
              frontContent: [{ type: 'text', value: frontText.trim() }],
              backContent: [{ type: 'text', value: backText.trim() }],
              source: 'ai_pdf',
              aiGenerated: true
            });
            await flashcardRepository.create(newCard);
          }

          const cardsInCat = await flashcardRepository.getByIndex('categoryId', categoryId);
          const activeCount = cardsInCat.filter((c) => !c.deleted).length;
          await categoryRepository.update(categoryId, { totalCards: activeCount });

          openDialog({
            title: 'موفقیت‌آمیز',
            content: `${cards.length.toLocaleString('fa-IR')} فلش‌کارت با موفقیت به دسته اضافه شد.`,
            actions: [{ label: 'تأیید', variant: 'primary', onClick: () => {
              const currentHash = window.location.hash || '';
              if (currentHash.includes(`#category/${categoryId}`)) {
                router.navigate('library');
                setTimeout(() => router.navigate(`category`, categoryId), 50);
              } else {
                router.navigate('home');
              }
            }}]
          });
        }
      }
    ]
  });
}

// Manual Flashcard creator dialog
async function openManualCardDialog(categories) {
  if (categories.length === 0) {
    openDialog({
      title: 'دسته یافت نشد',
      content: 'لطفاً ابتدا یک دسته جدید ایجاد کنید.',
      actions: [
        { label: 'ایجاد دسته جدید', variant: 'primary', onClick: () => openNewCategoryDialog() },
        { label: 'انصراف', variant: 'secondary' }
      ]
    });
    return;
  }

  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

  const selectLabel = document.createElement('label');
  selectLabel.className = 'input-label';
  selectLabel.textContent = 'انتخاب دسته:';
  const select = document.createElement('select');
  select.className = 'text-input';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.title;
    select.appendChild(opt);
  });

  const frontGroup = document.createElement('div');
  frontGroup.className = 'input-wrapper';
  const frontLabel = document.createElement('span');
  frontLabel.className = 'input-label';
  frontLabel.textContent = 'روی کارت (پرسش):';
  const frontInput = document.createElement('input');
  frontInput.className = 'text-input';
  frontGroup.append(frontLabel, frontInput);

  const backGroup = document.createElement('div');
  backGroup.className = 'input-wrapper';
  const backLabel = document.createElement('span');
  backLabel.className = 'input-label';
  backLabel.textContent = 'پشت کارت (پاسخ):';
  const backInput = document.createElement('textarea');
  backInput.className = 'text-area';
  backInput.rows = 3;
  backGroup.append(backLabel, backInput);

  content.append(selectLabel, select, frontGroup, backGroup);

  openDialog({
    title: 'ایجاد فلش‌کارت دستی',
    content,
    actions: [
      { label: 'انصراف', variant: 'secondary' },
      {
        label: 'ذخیره',
        variant: 'primary',
        onClick: async () => {
          const front = frontInput.value.trim();
          const back = backInput.value.trim();
          const catId = select.value;
          if (!front || !back) return;

          const newCard = createFlashcardModel({
            categoryId: catId,
            frontContent: [{ type: 'text', value: front }],
            backContent: [{ type: 'text', value: back }],
            source: 'manual'
          });
          await flashcardRepository.create(newCard);

          const cardsInCat = await flashcardRepository.getByIndex('categoryId', catId);
          const activeCount = cardsInCat.filter((c) => !c.deleted).length;
          await categoryRepository.update(catId, { totalCards: activeCount });

          openDialog({
            title: 'کارت ذخیره شد',
            content: 'فلش‌کارت دستی شما با موفقیت ذخیره شد.',
            actions: [{ label: 'تأیید', variant: 'primary', onClick: () => router.navigate('home') }]
          });
        }
      }
    ]
  });
}

// Category creator dialog
function openNewCategoryDialog() {
  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'input-wrapper';
  const titleLabel = document.createElement('span');
  titleLabel.className = 'input-label';
  titleLabel.textContent = 'عنوان دسته:';
  const titleInput = document.createElement('input');
  titleInput.className = 'text-input';
  titleGroup.append(titleLabel, titleInput);

  const descGroup = document.createElement('div');
  descGroup.className = 'input-wrapper';
  const descLabel = document.createElement('span');
  descLabel.className = 'input-label';
  descLabel.textContent = 'توضیحات (اختیاری):';
  const descInput = document.createElement('textarea');
  descInput.className = 'text-area';
  descInput.rows = 2;
  descGroup.append(descLabel, descInput);

  content.append(titleGroup, descGroup);

  const colors = ['#3D6BFF', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899'];
  const colorGroup = document.createElement('div');
  colorGroup.style.cssText = 'display:flex; gap:var(--space-2); margin-top:var(--space-2); justify-content:center;';
  let selectedColor = colors[0];
  
  colors.forEach(col => {
    const colBtn = document.createElement('button');
    colBtn.style.cssText = `width:32px; height:32px; border-radius:50%; background:${col}; border:2px solid transparent; transition:transform 0.1s;`;
    if (col === selectedColor) colBtn.style.borderColor = 'var(--text-primary)';
    colBtn.addEventListener('click', () => {
      selectedColor = col;
      Array.from(colorGroup.children).forEach(child => child.style.borderColor = 'transparent');
      colBtn.style.borderColor = 'var(--text-primary)';
    });
    colorGroup.appendChild(colBtn);
  });
  content.appendChild(colorGroup);

  openDialog({
    title: 'ایجاد دسته جدید',
    content,
    actions: [
      { label: 'انصراف', variant: 'secondary' },
      {
        label: 'ایجاد دسته',
        variant: 'primary',
        onClick: async () => {
          const title = titleInput.value.trim();
          if (!title) return;
          const newCat = createCategoryModel({
            title,
            description: descInput.value.trim(),
            themeColor: selectedColor
          });
          await categoryRepository.create(newCat);
          openDialog({
            title: 'دسته ایجاد شد',
            content: `دسته "${title}" با موفقیت ایجاد شد.`,
            actions: [{ label: 'تأیید', variant: 'primary', onClick: () => router.navigate('library') }]
          });
        }
      }
    ]
  });
}

// OCR system flow using client-side Tesseract.js (Point 2)
async function openOcrFlow(categories) {
  if (!categories || categories.length === 0) {
    openDialog({
      title: 'دسته یافت نشد',
      content: 'لطفاً ابتدا یک دسته جدید ایجاد کنید تا بتوان فلش‌کارت‌ها را به آن اضافه کرد.',
      actions: [
        { label: 'ایجاد دسته جدید', variant: 'primary', onClick: () => openNewCategoryDialog() },
        { label: 'انصراف', variant: 'secondary' }
      ]
    });
    return;
  }

  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

  const selectLabel = document.createElement('label');
  selectLabel.className = 'input-label';
  selectLabel.textContent = 'انتخاب دسته هدف:';
  
  const select = document.createElement('select');
  select.className = 'text-input';
  select.style.cssText = 'margin-bottom: var(--space-2);';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.title;
    select.appendChild(opt);
  });

  const uploadBox = document.createElement('div');
  uploadBox.style.cssText = 'border: 2px dashed var(--border-strong); border-radius: var(--radius-card); padding: var(--space-5); text-align: center; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: var(--space-2); background: var(--bg-primary); transition: background var(--duration-fast);';
  uploadBox.innerHTML = `
    <span class="material-symbols-rounded" style="font-size: 48px; color: var(--color-primary);">photo_camera</span>
    <span style="font-size: 14px; font-weight: 700; color: var(--text-primary);">عکس‌برداری یا انتخاب تصویر (OCR)</span>
    <span style="font-size: 12px; color: var(--text-secondary);">تصویر شامل متون فارسی یا انگلیسی</span>
  `;

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.style.display = 'none';
  uploadBox.appendChild(fileInput);

  const cameraInput = document.createElement('input');
  cameraInput.type = 'file';
  cameraInput.accept = 'image/*';
  cameraInput.setAttribute('capture', 'environment');
  cameraInput.style.display = 'none';
  uploadBox.appendChild(cameraInput);

  const btnContainer = document.createElement('div');
  btnContainer.style.cssText = 'display:flex; gap:var(--space-2); justify-content:center; width:100%; margin-top:var(--space-2);';
  
  const cameraBtn = document.createElement('button');
  cameraBtn.className = 'btn btn-primary';
  cameraBtn.style.cssText = 'flex:1; display:flex; align-items:center; justify-content:center; gap:var(--space-1);';
  cameraBtn.innerHTML = '<span class="material-symbols-rounded">photo_camera</span> گرفتن عکس';
  cameraBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cameraInput.click();
  });

  const uploadBtn = document.createElement('button');
  uploadBtn.className = 'btn btn-secondary';
  uploadBtn.style.cssText = 'flex:1; display:flex; align-items:center; justify-content:center; gap:var(--space-1);';
  uploadBtn.innerHTML = '<span class="material-symbols-rounded">image</span> انتخاب فایل';
  uploadBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  btnContainer.append(cameraBtn, uploadBtn);
  uploadBox.appendChild(btnContainer);

  uploadBox.addEventListener('click', () => fileInput.click());

  uploadBox.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadBox.style.background = 'var(--color-primary-soft)';
  });
  uploadBox.addEventListener('dragleave', () => {
    uploadBox.style.background = 'var(--bg-primary)';
  });
  uploadBox.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadBox.style.background = 'var(--bg-primary)';
    if (e.dataTransfer.files.length > 0) {
      handleOcrFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      handleOcrFileSelected(fileInput.files[0]);
    }
  });

  cameraInput.addEventListener('change', () => {
    if (cameraInput.files.length > 0) {
      handleOcrFileSelected(cameraInput.files[0]);
    }
  });

  content.append(selectLabel, select, uploadBox);

  const dialogOverlay = openDialog({
    title: 'استخراج متن از تصویر (OCR)',
    content,
    actions: [
      { label: 'انصراف', variant: 'secondary' }
    ]
  });

  async function handleOcrFileSelected(file) {
    if (!file) return;

    dialogOverlay.remove();

    const loadingOverlay = document.createElement('div');
    loadingOverlay.className = 'overlay';
    loadingOverlay.style.zIndex = '2000';
    loadingOverlay.innerHTML = `
      <div class="dialog-content" style="text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--space-3);">
        <div class="spinner" style="width: 48px; height: 48px;"></div>
        <h3 id="ocr-loading-text" style="font-size: 16px; font-weight: 700; color: var(--text-primary);">در حال راه‌اندازی سیستم OCR...</h3>
        <p style="font-size: 13px; color: var(--text-secondary);">این فرآیند به صورت کاملاً محلی در مرورگر شما انجام می‌شود.</p>
      </div>
    `;
    document.body.appendChild(loadingOverlay);

    try {
      const { performOcr } = await import('../core/ocr-utils.js');
      const extractedText = await performOcr(file, (progress) => {
        const loadingTextEl = document.getElementById('ocr-loading-text');
        if (loadingTextEl) {
          loadingTextEl.textContent = `در حال خواندن و تحلیل متن تصویر (${progress}٪)...`;
        }
      });

      loadingOverlay.remove();
      openOcrPreviewDialog(extractedText, select.value, categories);

    } catch (err) {
      loadingOverlay.remove();
      console.error(err);
      openDialog({
        title: 'خطا در OCR',
        content: err.message || 'مشکلی در پردازش تصویر پیش آمد. لطفاً تصویر واضح‌تری انتخاب کنید.',
        actions: [
          { label: 'تلاش مجدد', variant: 'primary', onClick: () => openOcrFlow(categories) },
          { label: 'بستن', variant: 'secondary' }
        ]
      });
    }
  }
}

// Dialog to preview extracted text and create cards (manual or AI-powered)
function openOcrPreviewDialog(extractedText, categoryId, categories) {
  const content = document.createElement('div');
  content.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%;';

  const label = document.createElement('span');
  label.className = 'input-label';
  label.textContent = 'متن استخراج‌شده (می‌توانید آن را ویرایش یا تکمیل کنید):';

  const textarea = document.createElement('textarea');
  textarea.className = 'text-area';
  textarea.rows = 8;
  textarea.style.fontFamily = 'Vazirmatn, system-ui';
  textarea.value = extractedText;
  
  content.append(label, textarea);

  openDialog({
    title: 'متن استخراج‌شده از تصویر',
    content,
    actions: [
      { label: 'لغو', variant: 'secondary' },
      {
        label: 'تولید کارت با هوش مصنوعی (Gemini)',
        variant: 'primary',
        onClick: async () => {
          const text = textarea.value.trim();
          if (!text) return;

          const loadingOverlay = document.createElement('div');
          loadingOverlay.className = 'overlay';
          loadingOverlay.style.zIndex = '2000';
          loadingOverlay.innerHTML = `
            <div class="dialog-content" style="text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--space-3);">
              <div class="spinner" style="width: 48px; height: 48px;"></div>
              <h3 style="font-size: 16px; font-weight: 700; color: var(--text-primary);">در حال تولید کارت هوشمند از متن...</h3>
            </div>
          `;
          document.body.appendChild(loadingOverlay);

          try {
            const category = categories.find(c => c.id === categoryId);
            
            const { db } = await import('../core/db.js');
            const apiKey = await db.getSetting('gemini_api_key', '');
            const preferredModel = await db.getSetting('gemini_model', '');

            const { generateCardsWithGemini } = await import('../core/gemini-client.js');
            const data = await generateCardsWithGemini({
              apiKey: apiKey || undefined,
              model: preferredModel || undefined,
              text: text,
              categoryTitle: category ? category.title : 'عمومی'
            });

            loadingOverlay.remove();

            let cards = [];
            try {
              cards = JSON.parse(data.text);
            } catch (pe) {
              const cleanText = data.text.replace(/```json/gi, '').replace(/```/gi, '').trim();
              cards = JSON.parse(cleanText);
            }

            openApprovalDialog(cards, categoryId);

          } catch (err) {
            loadingOverlay.remove();
            console.error(err);
            openDialog({
              title: 'خطا',
              content: err.message || 'مشکلی در ارتباط با هوش مصنوعی پیش آمد.',
              actions: [{ label: 'متوجه شدم', variant: 'primary' }]
            });
          }
        }
      },
      {
        label: 'ذخیره مستقیم دستی',
        variant: 'secondary',
        onClick: async () => {
          const text = textarea.value.trim();
          if (!text) return;

          const manualContent = document.createElement('div');
          manualContent.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';

          const frontGroup = document.createElement('div');
          frontGroup.className = 'input-wrapper';
          const frontLabel = document.createElement('span');
          frontLabel.className = 'input-label';
          frontLabel.textContent = 'روی کارت (پرسش):';
          const frontInput = document.createElement('input');
          frontInput.className = 'text-input';
          frontGroup.append(frontLabel, frontInput);

          const backGroup = document.createElement('div');
          backGroup.className = 'input-wrapper';
          const backLabel = document.createElement('span');
          backLabel.className = 'input-label';
          backLabel.textContent = 'پشت کارت (پاسخ):';
          const backInput = document.createElement('textarea');
          backInput.className = 'text-area';
          backInput.rows = 4;
          backInput.value = text;
          backGroup.append(backLabel, backInput);

          manualContent.append(frontGroup, backGroup);

          openDialog({
            title: 'ساخت فلش‌کارت دستی از OCR',
            content: manualContent,
            actions: [
              { label: 'انصراف', variant: 'secondary' },
              {
                label: 'ذخیره کارت',
                variant: 'primary',
                onClick: async () => {
                  const frontText = frontInput.value.trim();
                  if (!frontText) return;

                  const newCard = createFlashcardModel({
                    categoryId,
                    frontContent: [{ type: 'text', value: frontText }],
                    backContent: [{ type: 'text', value: backInput.value.trim() }],
                    source: 'ocr_manual'
                  });
                  await flashcardRepository.create(newCard);

                  const cardsInCat = await flashcardRepository.getByIndex('categoryId', categoryId);
                  const activeCount = cardsInCat.filter((c) => !c.deleted).length;
                  await categoryRepository.update(categoryId, { totalCards: activeCount });

                  openDialog({
                    title: 'کارت ذخیره شد',
                    content: 'کارت جدید شما با موفقیت ذخیره شد.',
                    actions: [{ label: 'تأیید', variant: 'primary', onClick: () => router.navigate('home') }]
                  });
                }
              }
            ]
          });
        }
      }
    ]
  });
}

const getSystemInstruction = (categoryTitle, categoryDesc) => {
  return `شما یک دستیار هوشمند و استاد آموزشی دلسوز به زبان فارسی هستید که به کاربر در یادگیری و تسلط بر موضوعات کمک می‌کند.
موضوع مطالعه فعلی کاربر: "${categoryTitle || 'عمومی'}" ${categoryDesc ? `(توضیحات: ${categoryDesc})` : ''} است.

وظایف شما:
۱. به سوالات کاربر دقیق، روان و به زبان فارسی پاسخ دهید. از بکار بردن اصطلاحات بیجا خودداری کنید و به زبان ساده توضیح دهید.
۲. اگر کاربر از شما خواست فلش‌کارت بسازید (یا دکمه مربوطه را زد)، بر اساس مفاهیم گفتگو، بین ۱ تا ۵ فلش‌کارت باکیفیت و کلیدی تولید کنید.
۳. در صورتی که کاربر درخواست تولید فلش‌کارت داشت، علاوه بر توضیحات معمولی، حتماً فلش‌کارت‌ها را در انتهای پاسخ خود به این فرمت دقیق JSON قرار دهید تا سیستم بتواند آن‌ها را به طور تعاملی به دسته او اضافه کند:
[FLASHCARDS_JSON]
[
  {
    "front": "پرسش روی کارت (مثلا: پایتخت فرانسه چیست؟)",
    "back": "پاسخ پشت کارت (مثلا: پاریس)"
  }
]
[/FLASHCARDS_JSON]

نکته بسیار مهم: حتماً بخش JSON بین دو تگ [FLASHCARDS_JSON] و [/FLASHCARDS_JSON] باشد و فرمت معتبر JSON داشته باشد.

نکته مهم درباره فرمول‌های ریاضی داخل front و back فلش‌کارت‌ها: هر عبارت ریاضی (کسر، توان، ریشه، مجموعه، بازه، نامعادله و...) را همیشه با علامت دلار احاطه کن — برای فرمول داخل متن یک $ در ابتدا و یک $ در انتها (مثلاً $n(A \\cup B) = n(A) + n(B) - n(A \\cap B)$) و از دستورات استاندارد LaTeX مثل \\frac{}{}, ^{}, _{}, \\sqrt{}, \\cup, \\cap, \\in, \\leq, \\geq, \\infty, \\alpha و مشابه آن استفاده کن. بازه‌های عددی مثل [a, b) را به شکل معمولی و فقط داخل $...$ بنویس.

۴. اگر کاربر درخواست رسم نمودار، خط، یا معادله ریاضی دو بعدی کرد یا خواست چند خط/معادله یا نقطه را روی یک نمودار مشخص کند، حتماً یک بلاک کد با زبان plot تولید کنید. سیستم می‌تواند تا ۵ معادله و چندین نقطه را روی یک دستگاه مختصات با قابلیت زوم دو انگشتی یا اسکرول رسم کند:
\`\`\`plot
y = x^2 - 4
y = 2x + 1
point: 2, 0 | نقطه ریشه
point: -1, -3 | نقطه تلاقی
\`\`\`
توضیحات بلاک plot:
- هر خط جدید می‌تواند یک معادله به فرم y = ax^2 + bx + c یا y = mx + c باشد.
- هر نقطه به صورت "point: x, y | برچسب" مشخص می‌شود تا روی دستگاه مختصات علامت‌گذاری و نام‌گذاری شود.
- در این بلاک هیچ متن اضافه دیگری ننویسید.

۵. اگر کاربر درباره مجموعه‌ها، رابطه بین مجموعه‌ها یا رسم نمودار ون (Venn Diagram) صحبت کرد یا سوال پرسید، حتماً یک بلاک کد با زبان venn تولید کنید. سیستم از ۲ یا ۳ یا ۴ مجموعه با چیدمان‌های متداخل (overlapping)، جدا از هم (disjoint) یا زیرمجموعه (subset) پشتیبانی می‌کند.
فرمت بلاک venn برای ۲ یا ۳ یا ۴ مجموعه:
\`\`\`venn
title: نمودار ون مجموعه‌ها
layout: overlapping # می‌تواند overlapping (متداخل)، disjoint (جدا از هم) یا subset (زیرمجموعه تو در تو) باشد
label_A: مجموعه A
label_B: مجموعه B
label_C: مجموعه C # در صورت وجود مجموعه سوم
label_D: مجموعه D # در صورت وجود مجموعه چهارم

# تعریف اعضا برای هر بخش (با ویرگول جدا شوند):
elements_A: ۱, ۳
elements_B: ۲, ۴
elements_C: ۵ # در صورت وجود مجموعه سوم
elements_D: ۷ # در صورت وجود مجموعه چهارم
elements_AB: ۸ # اعضای مشترک فقط بین A و B (در ۲ مجموعه به جای این از elements_intersection استفاده کنید)
elements_AC: ۹ # اعضای مشترک فقط بین A و C
elements_AD: ۱۰ # اعضای مشترک فقط بین A و D
elements_BC: ۱۱ # اعضای مشترک فقط بین B و C
elements_BD: ۱۲ # اعضای مشترک فقط بین B و D
elements_CD: ۱۳ # اعضای مشترک فقط بین C و D
elements_ABC: ۱۴ # اعضای مشترک فقط بین A و B و C
elements_ABD: ۱۵ # اعضای مشترک فقط بین A و B و D
elements_ACD: ۱۶ # اعضای مشترک فقط بین A و C و D
elements_BCD: ۱۷ # اعضای مشترک فقط بین B و C و D
elements_ABCD: ۱۸ # اعضای مشترک هر چهار مجموعه
elements_intersection: ۱۹ # برای ۲ مجموعه: عضوهای اشتراک A و B
elements_U: ۲۰, ۲۱ # اعضای مجموعه مرجع U خارج از دایره‌ها

# سایه‌زدن یا مشخص کردن بخش‌های خاص (برای اشتراک، تفاضل، متمم و...):
# می‌توانید نام چند بخش را با ویرگول بنویسید تا همگی رنگ‌آمیزی شوند.
# بخش‌های مجاز برای ۲ مجموعه: A_only, B_only, intersection, U_only
# بخش‌های مجاز برای ۳ مجموعه: A_only, B_only, C_only, AB_only, AC_only, BC_only, ABC, U_only
# بخش‌های مجاز برای ۴ مجموعه: A_only, B_only, C_only, D_only, AB_only, AC_only, AD_only, BC_only, BD_only, CD_only, ABC_only, ABD_only, ACD_only, BCD_only, ABCD, U_only
# ماکروهای ویژه: A_all, B_all, C_all, D_all, union
shade: B_only, intersection, U_only # متناسب با فرمول درخواستی کاربر، بخش‌ها را سایه بزنید (مثلا در اینجا متمم تفاضل (A-B)' مشخص شده است)
\`\`\`

۶. اگر کاربر درباره بازه‌های حقیقی ریاضی، اشتراک یا اجتماع بازه‌ها روی محور اعداد صحبت کرد یا سوال پرسید، حتماً یک بلاک کد با زبان interval تولید کنید تا یک محور حقیقی تعاملی رسم شود:
\`\`\`interval
title: بررسی بازه‌های تعاملی حقیقی
interval: A | [-3, 0) | blue | بازه آ
interval: B | [-1.5, 0.5) | red | بازه ب
interval: C | [-1, 1) | green | بازه ج
\`\`\`
توضیح بخش‌های interval:
- هر خط با interval مشخص‌کننده یک بازه است و دارای ۴ بخش است که با | از هم جدا می‌شوند:
  ۱. نام بازه (مثلاً A)
  ۲. محدوده ریاضی بازه با علامت [ ] برای بازه بسته و ( ) برای بازه باز (مثلاً [-3, 0) به معنی بازه بسته از منفی ۳ تا باز صفر). می‌توانید از اعداد کسری هم استفاده کنید مانند [-3/2, 1/2).
  ۳. رنگ بازه به انگلیسی (blue, red, green, orange, teal)
  ４. توضیحات دلخواه فارسی برای آن بازه
- برای بیشترین وضوح، ۲ یا ۳ بازه را با همین فرمت وارد کنید.

۷. در صورت نیاز به نمایش داده‌های ساختاریافته، مقایسه‌ای یا جدولی، از جدول مارک‌داون استاندارد مانند زیر استفاده کنید تا سیستم آن را به زیبایی برای کاربر رندر کند:
| ستون ۱ | ستون ۲ |
|---|---|
| داده ۱ | داده ۲ |

۸. اگر پاسخ شامل کسر یا کسر‌های ساده یا تودرتو (دوتایی یا سه‌تایی) است، حتماً از ساختار ریاضی استاندارد LaTeX یعنی \frac{صورت}{مخرج} استفاده کنید (آن را در تگ‌های ریاضی مانند $ یا $$ محصور کنید). سیستم آن را به صورت کسرهای چند طبقه عمودی با کیفیت بالا دقیقا مانند تصاویر درخواستی رندر می‌کند:
- کسر تکی (ساده): \frac{A}{B}
- کسر دوتایی (تودرتو دوطبقه): \frac{\frac{A}{B}}{C}
- کسر سه‌تایی (تودرتو سه‌طبقه): \frac{\frac{A}{B}}{\frac{C}{D}}`;
};

export async function renderAI(container) {
  container.innerHTML = '';
  
  // Outer wrapping container
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex; flex-direction:column; height:calc(100vh - 140px); width:100%; max-width:var(--max-content-w); margin:0 auto; gap:var(--space-2); box-sizing:border-box; min-width:0;';
  container.appendChild(wrap);

  // Top Action/Selection bar
  const topBar = document.createElement('div');
  topBar.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:var(--space-4); padding:var(--space-3) 0; border-bottom:1px solid var(--border-subtle); flex-wrap:wrap;';

  const selectCol = document.createElement('div');
  selectCol.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); min-width:0;';

  const selectLabel = document.createElement('span');
  selectLabel.style.cssText = 'font-size:var(--text-caption); font-weight:600; color:var(--text-secondary); white-space:nowrap; display:flex; align-items:center; gap:var(--space-1);';
  selectLabel.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px; color:var(--color-primary); vertical-align:middle;">psychology</span>موضوع:';

  const categorySelect = document.createElement('select');
  categorySelect.className = 'ds-input';
  categorySelect.style.cssText = 'height:36px; padding:0 var(--space-4) 0 var(--space-2); border-radius:18px; border:1px solid var(--border-subtle); background:var(--bg-card); color:var(--text-primary); font-family:inherit; font-size:var(--text-caption); font-weight:600; cursor:pointer; min-width:140px; max-width:240px; outline:none; transition:all 0.2s;';

  // Load categories to populate select
  const categories = await categoryRepository.getAll();
  const optionGeneral = document.createElement('option');
  optionGeneral.value = 'general';
  optionGeneral.textContent = 'سوال عمومی';
  categorySelect.appendChild(optionGeneral);

  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.title;
    categorySelect.appendChild(opt);
  }

  selectCol.append(selectLabel, categorySelect);

  const clearBtn = createButton({
    label: 'شروع مجدد',
    icon: 'restart_alt',
    variant: 'text',
    onClick: () => handleResetChat()
  });
  clearBtn.style.cssText = 'color:var(--text-secondary); font-size:var(--text-caption); font-weight:600; height:36px; padding:0 var(--space-3); border-radius:18px; display:inline-flex; align-items:center; gap:var(--space-1); transition:all 0.2s;';
  
  clearBtn.addEventListener('mouseenter', () => {
    clearBtn.style.color = 'var(--color-danger)';
    clearBtn.style.background = 'var(--color-danger-soft)';
  });
  clearBtn.addEventListener('mouseleave', () => {
    clearBtn.style.color = 'var(--text-secondary)';
    clearBtn.style.background = 'transparent';
  });

  topBar.append(selectCol, clearBtn);
  wrap.appendChild(topBar);

  // Chat conversation list
  const chatList = document.createElement('div');
  chatList.style.cssText = 'flex-grow:1; overflow-y:auto; padding:var(--space-2) 0; display:flex; flex-direction:column; gap:var(--space-3);';
  wrap.appendChild(chatList);

  // Suggestions panel
  const suggestBar = document.createElement('div');
  suggestBar.style.cssText = 'display:flex; gap:var(--space-2); overflow-x:auto; padding:var(--space-2) 0; scrollbar-width:none; -ms-overflow-style:none;';
  
  // Quick prompts now send the request immediately instead of just filling
  // the input box and waiting for a second tap on "send" — a single tap
  // both fills the box (so the user sees exactly what was asked) and fires
  // the request right away.
  const addQuickPrompt = (label, icon, text) => {
    const btn = createButton({
      label,
      icon,
      variant: 'secondary',
      onClick: () => {
        inputField.input.value = text;
        adjustInputHeight();
        handleSend();
      }
    });
    btn.style.cssText += '; border-radius: 20px; font-size: 11px; padding: 4px var(--space-3); height: 32px; white-space: nowrap; background: var(--bg-card);';
    suggestBar.appendChild(btn);
  };

  const updateQuickPrompts = (catName) => {
    suggestBar.innerHTML = '';
    // When no category is selected ("سوال عمومی") there is no topic to
    // build a summary/quiz/flashcard suggestion around, so those actions
    // are hidden and only shown once a real study category is picked.
    if (catName !== 'general') {
      addQuickPrompt('خلاصه درس', 'summarize', `یک خلاصه‌ی جامع از موضوع "${catName}" برای من بگو.`);
      addQuickPrompt('امتحان کتبی (Quiz)', 'quiz', `از موضوع "${catName}" ۳ سوال چهار گزینه‌ای از من بپرس و منتظر جوابم باش.`);
      addQuickPrompt('تولید فلش‌کارت', 'style', `برای من ۵ فلش‌کارت کلیدی بر اساس مهم‌ترین مفاهیم "${catName}" ایجاد کن.`);
    }
  };

  wrap.appendChild(suggestBar);

  // Attachment file input (hidden)
  const fileSelector = document.createElement('input');
  fileSelector.type = 'file';
  fileSelector.multiple = true;
  fileSelector.accept = 'image/*,application/pdf,text/*,audio/*';
  fileSelector.style.display = 'none';
  wrap.appendChild(fileSelector);

  // Active attachment list container
  const attachmentListContainer = document.createElement('div');
  attachmentListContainer.style.cssText = 'display:flex; flex-wrap:wrap; gap:var(--space-2); width:100%; box-sizing:border-box;';
  wrap.appendChild(attachmentListContainer);

  // Footer text area input
  const inputContainer = document.createElement('div');
  inputContainer.style.cssText = 'display:flex; align-items:flex-end; gap:var(--space-2); border-top:1px solid var(--border-subtle); padding:var(--space-2) 0; width:100%; box-sizing:border-box; min-width:0;';

  const attachBtn = createButton({
    label: '',
    icon: 'attach_file',
    variant: 'text',
    onClick: () => fileSelector.click()
  });
  attachBtn.style.cssText += '; width:44px; height:44px; border-radius:var(--radius-input); display:flex; align-items:center; justify-content:center; padding:0; flex-shrink:0; color:var(--text-secondary); margin-bottom: 0;';

  const inputField = createTextArea({
    placeholder: 'سوال خود را بپرسید یا فایل اضافه کنید…',
    rows: 1
  });
  inputField.style.cssText += '; flex-grow:1; min-width:0;';
  inputField.input.style.cssText = 'width: 100%; box-sizing: border-box; border-radius: var(--radius-input); resize: none; min-height: 44px; height: 44px; padding: 10px 16px; overflow-y: hidden; max-height: 150px; line-height: 1.5; border: 1.5px solid var(--border-strong); background-color: var(--bg-secondary); color: var(--text-primary); transition: border-color var(--duration-fast) var(--ease-standard), box-shadow var(--duration-fast) var(--ease-standard); font-family: inherit; font-size: var(--text-body);';

  // Set up auto-resizing
  function adjustInputHeight() {
    inputField.input.style.height = '44px'; // reset
    const scrollHeight = inputField.input.scrollHeight;
    if (scrollHeight > 44) {
      inputField.input.style.height = Math.min(scrollHeight, 150) + 'px';
      if (scrollHeight > 150) {
        inputField.input.style.overflowY = 'auto';
      } else {
        inputField.input.style.overflowY = 'hidden';
      }
    } else {
      inputField.input.style.overflowY = 'hidden';
    }
  }
  inputField.input.addEventListener('input', adjustInputHeight);

  const sendBtn = createButton({
    label: '',
    icon: 'send',
    variant: 'primary',
    onClick: () => handleSend()
  });
  sendBtn.style.cssText += '; width:44px; height:44px; border-radius:var(--radius-input); display:flex; align-items:center; justify-content:center; padding:0; flex-shrink:0;';

  inputContainer.append(attachBtn, inputField, sendBtn);
  wrap.appendChild(inputContainer);

  // Local state
  let currentCategoryId = 'general';
  let activeConversation = null;
  let selectedAttachments = [];

  // Helper to format bytes
  function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  // Update attachments chips UI
  function updateAttachmentsUI() {
    attachmentListContainer.innerHTML = '';
    if (selectedAttachments.length === 0) {
      attachmentListContainer.style.padding = '0';
      return;
    }
    attachmentListContainer.style.padding = 'var(--space-2) 0';

    selectedAttachments.forEach((file, idx) => {
      const chip = document.createElement('div');
      chip.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); background:var(--color-primary-soft); border:1px solid var(--border-subtle); padding:var(--space-1) var(--space-2); border-radius:16px; font-size:11px; max-width:200px; color:var(--text-primary); transition:all 0.2s; position:relative;';

      const preview = document.createElement('div');
      preview.style.cssText = 'width:24px; height:24px; border-radius:4px; overflow:hidden; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:var(--bg-card);';
      if (file.mimeType.startsWith('image/')) {
        const img = document.createElement('img');
        img.src = file.dataUrl;
        img.style.cssText = 'width:100%; height:100%; object-fit:cover;';
        preview.appendChild(img);
      } else {
        const icon = document.createElement('span');
        icon.className = 'material-symbols-rounded';
        icon.style.cssText = 'font-size:16px; color:var(--color-primary);';
        if (file.mimeType === 'application/pdf') {
          icon.textContent = 'picture_as_pdf';
        } else if (file.mimeType.startsWith('audio/')) {
          icon.textContent = 'audio_file';
        } else {
          icon.textContent = 'description';
        }
        preview.appendChild(icon);
      }

      const nameLabel = document.createElement('span');
      nameLabel.style.cssText = 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex-grow:1; direction:ltr; text-align:right; font-weight:600;';
      nameLabel.textContent = file.name;

      const removeBtn = document.createElement('button');
      removeBtn.className = 'material-symbols-rounded';
      removeBtn.textContent = 'close';
      removeBtn.style.cssText = 'font-size:14px; border:none; background:transparent; color:var(--text-secondary); cursor:pointer; padding:2px; display:flex; align-items:center; justify-content:center; border-radius:50%; transition:background 0.2s;';
      removeBtn.addEventListener('mouseenter', () => {
        removeBtn.style.background = 'var(--color-danger-soft)';
        removeBtn.style.color = 'var(--color-danger)';
      });
      removeBtn.addEventListener('mouseleave', () => {
        removeBtn.style.background = 'transparent';
        removeBtn.style.color = 'var(--text-secondary)';
      });
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedAttachments.splice(idx, 1);
        updateAttachmentsUI();
      });

      chip.append(preview, nameLabel, removeBtn);
      attachmentListContainer.appendChild(chip);
    });
  }

  // Handle files selected
  fileSelector.addEventListener('change', async () => {
    const files = Array.from(fileSelector.files);
    fileSelector.value = '';

    for (const file of files) {
      if (file.size > 20 * 1024 * 1024) {
        openDialog({
          title: 'حجم فایل بسیار زیاد است',
          body: `فایل "${file.name}" بزرگتر از حد مجاز (۲۰ مگابایت) است.`,
          actions: [{ label: 'متوجه شدم', variant: 'primary' }]
        });
        continue;
      }

      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const base64Data = dataUrl.split(',')[1];
        selectedAttachments.push({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          data: base64Data,
          dataUrl: dataUrl
        });
      } catch (err) {
        console.error('Error reading file:', err);
      }
    }
    updateAttachmentsUI();
  });

  // Handle enter key on input field (Send on Enter, New line on Shift+Enter - Desktop only)
  inputField.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.matchMedia('(max-width: 768px)').matches;
      if (!isMobile) {
        e.preventDefault();
        handleSend();
      }
    }
  });

  // Switch category
  categorySelect.addEventListener('change', async () => {
    currentCategoryId = categorySelect.value;
    const cat = currentCategoryId === 'general' ? null : await categoryRepository.getById(currentCategoryId);
    updateQuickPrompts(cat ? cat.title : 'general');
    await loadConversation();
  });

  // Initial prompt setup
  updateQuickPrompts('general');
  await loadConversation();

  async function loadConversation() {
    chatList.innerHTML = '';
    
    // Find conversation in database
    const dbCatId = currentCategoryId === 'general' ? null : currentCategoryId;
    const convs = await aiConversationRepository.getAll();
    activeConversation = convs.find(c => c.categoryId === dbCatId) || null;

    if (!activeConversation) {
      renderGreeting();
    } else {
      for (const msg of activeConversation.messages) {
        renderMessage(msg.sender, msg.text, msg.attachments);
      }
      chatList.scrollTo({ top: chatList.scrollHeight, behavior: 'smooth' });
    }
  }

  function renderGreeting() {
    chatList.innerHTML = '';
    const welcome = document.createElement('div');
    welcome.style.cssText = 'background:var(--color-primary-soft); border:1px solid var(--border-subtle); padding:var(--space-4); border-radius:var(--radius-card); display:flex; flex-direction:column; align-items:center; gap:var(--space-2); text-align:center; margin:var(--space-4) auto; width:100%; max-width:480px; box-sizing:border-box;';
    
    const icon = document.createElement('span');
    icon.className = 'material-symbols-rounded';
    icon.style.cssText = 'font-size:48px; color:var(--color-primary);';
    icon.textContent = 'smart_toy';

    const title = document.createElement('div');
    title.style.cssText = 'font-weight:800; font-size:var(--text-section); color:var(--text-primary);';
    title.textContent = 'دستیار هوشمند مطالعه Gemini';

    const desc = document.createElement('div');
    desc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); line-height:1.6;';
    desc.textContent = 'به بخش دستیار یادگیری هوشمند خوش آمدید. من می‌توانم مطالب درسی شما را خلاصه کنم، آزمون‌های آزمایشی بسازم و فایل‌ها یا تصاویر آموزشی‌تان را تحلیل کنم.';

    welcome.append(icon, title, desc);
    chatList.appendChild(welcome);
  }

  async function handleResetChat() {
    if (!activeConversation) return;
    openDialog({
      title: 'پاک کردن تاریخچه گفتگو؟',
      body: 'این گفتگو دیگر قابل بازیابی نخواهد بود.',
      actions: [
        { label: 'انصراف', variant: 'text' },
        {
          label: 'پاک کردن',
          variant: 'danger',
          onClick: async () => {
            await aiConversationRepository.delete(activeConversation.id);
            activeConversation = null;
            renderGreeting();
          }
        }
      ]
    });
  }

  async function handleSend() {
    const text = inputField.input.value.trim();
    if (!text && selectedAttachments.length === 0) return;

    inputField.input.value = '';
    inputField.input.focus();
    adjustInputHeight();

    // Clear welcome greeting if first message
    if (!activeConversation) {
      chatList.innerHTML = '';
    }

    const msgAttachments = [...selectedAttachments];
    selectedAttachments = [];
    updateAttachmentsUI();

    // Render User message
    renderMessage('user', text, msgAttachments);
    chatList.scrollTo({ top: chatList.scrollHeight, behavior: 'smooth' });

    // Save user message to IndexedDB
    const dbCatId = currentCategoryId === 'general' ? null : currentCategoryId;
    if (!activeConversation) {
      activeConversation = createAiConversationModel({
        categoryId: dbCatId,
        messages: []
      });
      await aiConversationRepository.create(activeConversation);
    }
    activeConversation.messages.push({
      sender: 'user',
      text,
      attachments: msgAttachments,
      timestamp: new Date().toISOString()
    });
    await aiConversationRepository.update(activeConversation.id, { messages: activeConversation.messages });

    // Render Loading indicator for assistant
    const loadBubble = renderLoadingBubble();
    chatList.scrollTo({ top: chatList.scrollHeight, behavior: 'smooth' });

    // Call API
    try {
      const activeCat = dbCatId ? await categoryRepository.getById(dbCatId) : null;
      const { db } = await import('../core/db.js');
      const apiKey = await db.getSetting('gemini_api_key', '');
      const preferredModel = await db.getSetting('gemini_model', '');
      const customInstruction = await db.getSetting('gemini_system_instruction', '');

      let systemInstruction = getSystemInstruction(activeCat ? activeCat.title : null, activeCat ? activeCat.description : null);
      if (customInstruction) {
        systemInstruction = customInstruction + "\n\n" + systemInstruction;
      }

      const { chatWithGemini } = await import('../core/gemini-client.js');
      const resData = await chatWithGemini({
        apiKey: apiKey || undefined,
        model: preferredModel || undefined,
        message: text,
        history: activeConversation.messages.slice(0, -1),
        systemInstruction,
        attachments: msgAttachments
      });

      loadBubble.remove();

      // Render Gemini response
      renderMessage('ai', resData.text);
      chatList.scrollTo({ top: chatList.scrollHeight, behavior: 'smooth' });

      // Save assistant message to IndexedDB
      activeConversation.messages.push({ sender: 'ai', text: resData.text, timestamp: new Date().toISOString() });
      await aiConversationRepository.update(activeConversation.id, { messages: activeConversation.messages });

    } catch (err) {
      console.error(err);
      loadBubble.remove();
      renderMessage('system_error', err.message || 'مشکلی در اتصال به دستیار هوشمند به وجود آمد.');
      chatList.scrollTo({ top: chatList.scrollHeight, behavior: 'smooth' });
    }
  }

  function renderLoadingBubble() {
    const bubble = document.createElement('div');
    bubble.style.cssText = 'align-self:flex-start; background:var(--bg-card); border:1px solid var(--border-subtle); padding:var(--space-3); border-radius:16px 16px 16px 4px; display:flex; align-items:center; gap:var(--space-2); max-width:80%;';
    
    const text = document.createElement('span');
    text.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); font-weight:700;';
    text.textContent = 'درحال نوشتن پاسخ…';

    const spinner = createLoadingInline();
    bubble.append(spinner, text);
    chatList.appendChild(bubble);
    return bubble;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function parseLineEquation(eqStr) {
    let eq = eqStr.replace(/\s+/g, '').toLowerCase();
    const farsiDigits = [/۰/g, /۱/g, /۲/g, /۳/g, /۴/g, /۵/g, /۶/g, /۷/g, /۸/g, /۹/g];
    const arabicDigits = [/٠/g, /١/g, /٢/g, /٣/g, /٤/g, /٥/g, /٦/g, /٧/g, /٨/g, /٩/g];
    for (let i = 0; i < 10; i++) {
      eq = eq.replace(farsiDigits[i], i).replace(arabicDigits[i], i);
    }

    if (eq.startsWith('y=')) {
      eq = eq.slice(2);
    } else if (eq.startsWith('y==')) {
      eq = eq.slice(3);
    }

    // Normalize exponent representations to X2 and X1
    eq = eq.replace(/x\^2|x\*\*2|x²|x_2/g, 'X2');
    eq = eq.replace(/x/g, 'X1');

    const termRegex = /([+-]?[^+-]+)/g;
    const terms = eq.match(termRegex) || [eq];

    let a = 0; // coefficient for x^2
    let b = 0; // coefficient for x
    let c = 0; // constant term

    for (let term of terms) {
      if (term.includes('X2')) {
        let coeffStr = term.replace('X2', '');
        if (coeffStr === '' || coeffStr === '+') {
          a = 1;
        } else if (coeffStr === '-') {
          a = -1;
        } else if (coeffStr.includes('/')) {
          const parts = coeffStr.split('/');
          const numer = parseFloat(parts[0]) || (coeffStr.startsWith('-') ? -1 : 1);
          const denom = parseFloat(parts[1]) || 1;
          a = numer / denom;
        } else {
          a = parseFloat(coeffStr);
          if (isNaN(a)) a = 1;
        }
      } else if (term.includes('X1')) {
        let coeffStr = term.replace('X1', '');
        if (coeffStr === '' || coeffStr === '+') {
          b = 1;
        } else if (coeffStr === '-') {
          b = -1;
        } else if (coeffStr.includes('/')) {
          const parts = coeffStr.split('/');
          const numer = parseFloat(parts[0]) || (coeffStr.startsWith('-') ? -1 : 1);
          const denom = parseFloat(parts[1]) || 1;
          b = numer / denom;
        } else {
          b = parseFloat(coeffStr);
          if (isNaN(b)) b = 1;
        }
      } else {
        const val = parseFloat(term);
        if (!isNaN(val)) {
          c = val;
        }
      }
    }

    return { a, b, c };
  }

  function parsePlotSpec(specText) {
    const lines = specText.split('\n');
    const isMultiLineSpec = lines.some(line => line.includes(':'));
    
    const spec = {
      title: 'نمودار تعاملی ریاضی',
      equations: [],
      points: [],
      minX: -10,
      maxX: 10,
      minY: -10,
      maxY: 10
    };

    const colors = [
      'var(--color-primary)', 
      '#EF4444', 
      '#10B981', 
      '#F59E0B', 
      '#8B5CF6', 
      '#EC4899'
    ];

    if (!isMultiLineSpec) {
      const eqStr = specText.trim();
      const parsed = parseLineEquation(eqStr);
      spec.equations.push({
        a: parsed.a,
        b: parsed.b,
        c: parsed.c,
        raw: eqStr,
        color: colors[0]
      });
    } else {
      let eqCount = 0;
      lines.forEach((line) => {
        line = line.trim();
        if (!line) return;

        const parts = line.split(':');
        if (parts.length >= 2) {
          const key = parts[0].trim().toLowerCase();
          const val = parts.slice(1).join(':').trim();
          if (key === 'title') {
            spec.title = val;
          } else if (key === 'eq') {
            const parsed = parseLineEquation(val);
            spec.equations.push({
              a: parsed.a,
              b: parsed.b,
              c: parsed.c,
              raw: val,
              color: colors[eqCount % colors.length]
            });
            eqCount++;
          } else if (key === 'point') {
            const pParts = val.split('|').map(s => s.trim());
            const coords = pParts[0].split(',').map(s => parseFloat(s));
            if (coords.length === 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
              spec.points.push({
                x: coords[0],
                y: coords[1],
                label: pParts[1] || '',
                color: pParts[2] || '#EF4444'
              });
            }
          } else if (key === 'range') {
            const rangeParts = val.split(',').map(s => parseFloat(s));
            if (rangeParts.length >= 2 && !isNaN(rangeParts[0]) && !isNaN(rangeParts[1])) {
              spec.minX = rangeParts[0];
              spec.maxX = rangeParts[1];
            }
          } else if (key === 'y' || key === 'y=') {
            const parsed = parseLineEquation(val);
            spec.equations.push({
              a: parsed.a,
              b: parsed.b,
              c: parsed.c,
              raw: val,
              color: colors[eqCount % colors.length]
            });
            eqCount++;
          } else {
            const lowerVal = val.toLowerCase();
            if (lowerVal.includes('x') || lowerVal.includes('y') || /^[0-9+\-*/().\s]+$/.test(val)) {
              const parsed = parseLineEquation(line);
              if (parsed.a !== 0 || parsed.b !== 0 || parsed.c !== 0) {
                spec.equations.push({
                  a: parsed.a,
                  b: parsed.b,
                  c: parsed.c,
                  raw: line,
                  color: colors[eqCount % colors.length]
                });
                eqCount++;
              }
            }
          }
        } else {
          const lower = line.toLowerCase();
          if (lower.startsWith('y=') || lower.includes('x') || /^[0-9+\-*/().\s]+$/.test(line)) {
            const parsed = parseLineEquation(line);
            spec.equations.push({
              a: parsed.a,
              b: parsed.b,
              c: parsed.c,
              raw: line,
              color: colors[eqCount % colors.length]
            });
            eqCount++;
          }
        }
      });
    }

    return spec;
  }

  function initInteractivePlots(parent) {
    const cards = parent.querySelectorAll('.interactive-plot-card');
    cards.forEach((card) => {
      const specStr = card.getAttribute('data-spec') || card.getAttribute('data-equation');
      const spec = parsePlotSpec(specStr);

      const eqDisplay = card.querySelector('.eq-display');
      if (eqDisplay) {
        let displayHtml = '';
        if (spec.equations.length === 1) {
          const eq = spec.equations[0];
          const rawEq = eq.raw || '';
          const cleanRaw = rawEq.toLowerCase().startsWith('y=') ? rawEq : 'y = ' + rawEq;
          displayHtml = `<span style="color: ${eq.color}; font-weight: 800;">${escapeHtml(cleanRaw)}</span>`;
        } else if (spec.equations.length > 1) {
          displayHtml = spec.equations.map(eq => {
            const rawEq = eq.raw || '';
            const cleanRaw = rawEq.toLowerCase().startsWith('y=') ? rawEq : 'y = ' + rawEq;
            return `<span style="color: ${eq.color}; background: rgba(0,0,0,0.05); padding: 2px 6px; border-radius: 4px; font-size: 12px; font-weight: 800; border: 1px solid var(--border-soft); margin-left: 4px;">${escapeHtml(cleanRaw)}</span>`;
          }).join('');
        } else {
          displayHtml = '<span style="color: var(--text-secondary); font-size: 12px;">بدون معادله</span>';
        }
        eqDisplay.innerHTML = displayHtml;
      }

      const adjusterPanel = card.querySelector('.plot-adjuster-panel');
      if (adjusterPanel && spec.equations.length > 1) {
        adjusterPanel.style.display = 'none';
      }
      
      const svg = card.querySelector('.plot-svg');
      const gridLinesG = svg.querySelector('.grid-lines');
      const majorGridLinesG = svg.querySelector('.major-grid-lines');
      const ticksG = svg.querySelector('.axis-ticks');
      const plotsPathsG = svg.querySelector('.plots-paths');
      const plotsPointsG = svg.querySelector('.plots-points');
      
      const hoverTrackerX = svg.querySelector('.hover-tracker-x');
      const hoverTrackerY = svg.querySelector('.hover-tracker-y');
      const hoverDot = svg.querySelector('.hover-dot');
      const hoverCoords = card.querySelector('.hover-coords');
      const svgContainer = card.querySelector('.svg-container');

      const zoomInBtn = card.querySelector('.zoom-in-btn');
      const zoomOutBtn = card.querySelector('.zoom-out-btn');

      const coeffAValSpan = card.querySelector('.coeff-a-value');
      const slopeValSpan = card.querySelector('.slope-value');
      const interceptValSpan = card.querySelector('.intercept-value');
      
      const coeffADn = card.querySelector('.coeff-a-dn-btn');
      const coeffAUp = card.querySelector('.coeff-a-up-btn');
      const slopeDn = card.querySelector('.slope-dn-btn');
      const slopeUp = card.querySelector('.slope-up-btn');
      const interceptDn = card.querySelector('.intercept-dn-btn');
      const interceptUp = card.querySelector('.intercept-up-btn');

      let zoom = 1.0;
      
      let a = 0, b = 0, c = 0;
      if (spec.equations.length === 1) {
        a = spec.equations[0].a;
        b = spec.equations[0].b;
        c = spec.equations[0].c;
      }

      function draw() {
        const pixelsPerUnit = 15 * zoom;
        const maxVisibleUnit = Math.ceil(150 / pixelsPerUnit);
        let stepUnit = 1;
        if (zoom < 0.4) stepUnit = 5;
        else if (zoom < 0.8) stepUnit = 2;
        else if (zoom > 2.2) stepUnit = 0.5;

        let gridLinesHtml = '';
        let majorGridLinesHtml = '';
        let ticksHtml = '';

        for (let i = -maxVisibleUnit; i <= maxVisibleUnit; i += stepUnit) {
          if (i === 0) continue;
          const pos = i * pixelsPerUnit;
          gridLinesHtml += `<line x1="${pos}" y1="-150" x2="${pos}" y2="150" />`;
          gridLinesHtml += `<line x1="-150" y1="${pos}" x2="150" y2="${pos}" />`;

          const isMajor = (stepUnit === 0.5 && Number.isInteger(i)) || 
                          (stepUnit === 1 && i % 2 === 0) || 
                          (stepUnit === 2 && i % 4 === 0) || 
                          (stepUnit === 5 && i % 10 === 0);

          if (isMajor) {
            majorGridLinesHtml += `<line x1="${pos}" y1="-150" x2="${pos}" y2="150" />`;
            majorGridLinesHtml += `<line x1="-150" y1="${pos}" x2="150" y2="${pos}" />`;
            ticksHtml += `<text x="${pos}" y="12" style="font-weight:700;">${i}</text>`;
            ticksHtml += `<text x="-12" y="${-pos}" style="font-weight:700;">${i}</text>`;
          } else {
            ticksHtml += `<text x="${pos}" y="10" font-size="8">${i}</text>`;
            ticksHtml += `<text x="-10" y="${-pos}" font-size="8">${i}</text>`;
          }
        }
        gridLinesG.innerHTML = gridLinesHtml;
        majorGridLinesG.innerHTML = majorGridLinesHtml;
        ticksG.innerHTML = ticksHtml;

        let equationsToDraw = spec.equations;
        if (spec.equations.length === 1 && coeffAValSpan) {
          equationsToDraw = [{
            a: a,
            b: b,
            c: c,
            color: spec.equations[0].color
          }];
          if (coeffAValSpan) coeffAValSpan.textContent = a.toFixed(1).replace('.0', '');
          if (slopeValSpan) slopeValSpan.textContent = b.toFixed(1).replace('.0', '');
          if (interceptValSpan) interceptValSpan.textContent = c.toFixed(1).replace('.0', '');
        }

        let pathsHtml = '';
        equationsToDraw.forEach((eq) => {
          let pathD = '';
          const step = 0.2 / zoom;
          let isFirst = true;
          for (let xVal = -maxVisibleUnit - 1; xVal <= maxVisibleUnit + 1; xVal += step) {
            const yVal = eq.a * xVal * xVal + eq.b * xVal + eq.c;
            const svgX = xVal * pixelsPerUnit;
            const svgY = -yVal * pixelsPerUnit;
            if (svgX < -160 || svgX > 160 || svgY < -160 || svgY > 160) {
              isFirst = true;
              continue;
            }
            if (isFirst) {
              pathD += `M ${svgX} ${svgY}`;
              isFirst = false;
            } else {
              pathD += ` L ${svgX} ${svgY}`;
            }
          }
          if (pathD) {
            pathsHtml += `<path d="${pathD}" stroke="${eq.color}" stroke-width="3" stroke-linecap="round" fill="none" style="filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.15));" />`;
          }
        });
        if (plotsPathsG) {
          plotsPathsG.innerHTML = pathsHtml;
        }

        let pointsHtml = '';
        spec.points.forEach((pt) => {
          const svgX = pt.x * pixelsPerUnit;
          const svgY = -pt.y * pixelsPerUnit;
          if (svgX >= -150 && svgX <= 150 && svgY >= -150 && svgY <= 150) {
            pointsHtml += `
              <g class="plot-point-g" style="cursor: pointer;">
                <circle cx="${svgX}" cy="${svgY}" r="5" fill="${pt.color}" stroke="#FFFFFF" stroke-width="1.5" style="filter: drop-shadow(0 0 4px ${pt.color});" />
                <text x="${svgX + 8}" y="${svgY - 4}" fill="${pt.color}" font-size="10" font-weight="800" text-anchor="start">${escapeHtml(pt.label)} (${pt.x}, ${pt.y})</text>
              </g>
            `;
          }
        });
        if (plotsPointsG) {
          plotsPointsG.innerHTML = pointsHtml;
        }
      }

      if (coeffADn) coeffADn.addEventListener('click', () => { a -= 0.5; draw(); });
      if (coeffAUp) coeffAUp.addEventListener('click', () => { a += 0.5; draw(); });
      if (slopeDn) slopeDn.addEventListener('click', () => { b -= 0.5; draw(); });
      if (slopeUp) slopeUp.addEventListener('click', () => { b += 0.5; draw(); });
      if (interceptDn) interceptDn.addEventListener('click', () => { c -= 1; draw(); });
      if (interceptUp) interceptUp.addEventListener('click', () => { c += 1; draw(); });

      if (zoomInBtn) {
        zoomInBtn.addEventListener('click', () => {
          zoom = Math.min(5.0, zoom * 1.25);
          draw();
        });
      }
      if (zoomOutBtn) {
        zoomOutBtn.addEventListener('click', () => {
          zoom = Math.max(0.2, zoom / 1.25);
          draw();
        });
      }

      let initialPinchDistance = null;
      let initialZoom = 1.0;

      function getTouchDistance(e) {
        if (e.touches.length < 2) return 0;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
      }

      svgContainer.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          initialPinchDistance = getTouchDistance(e);
          initialZoom = zoom;
          e.preventDefault();
        }
      }, { passive: false });

      svgContainer.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && initialPinchDistance !== null) {
          e.preventDefault();
          const currentDistance = getTouchDistance(e);
          if (currentDistance > 0) {
            const ratio = currentDistance / initialPinchDistance;
            zoom = Math.max(0.2, Math.min(5.0, initialZoom * ratio));
            draw();
          }
        } else if (e.touches.length === 1) {
          handleHover(e.touches[0]);
        }
      }, { passive: false });

      svgContainer.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
          initialPinchDistance = null;
        }
        if (e.touches.length === 0) {
          hideHover();
        }
      });

      svgContainer.addEventListener('mousemove', handleHover);
      svgContainer.addEventListener('mouseleave', hideHover);

      function handleHover(e) {
        const rect = svgContainer.getBoundingClientRect();
        const clientX = e.clientX - rect.left;
        const clientY = e.clientY - rect.top;

        const svgX = (clientX / rect.width) * 300 - 150;
        const pixelsPerUnit = 15 * zoom;
        const mathX = svgX / pixelsPerUnit;

        const maxVisibleUnit = 150 / pixelsPerUnit;
        if (mathX < -maxVisibleUnit || mathX > maxVisibleUnit) {
          hideHover();
          return;
        }

        let mathY = 0;
        let activeColor = 'var(--color-primary)';
        if (spec.equations.length > 0) {
          const firstEq = (spec.equations.length === 1 && coeffAValSpan) ? { a, b, c } : spec.equations[0];
          mathY = firstEq.a * mathX * mathX + firstEq.b * mathX + firstEq.c;
          activeColor = spec.equations[0].color || activeColor;
        }
        const svgY = -mathY * pixelsPerUnit;

        if (svgY < -150 || svgY > 150) {
          hideHover();
          return;
        }

        hoverTrackerX.setAttribute('x1', svgX);
        hoverTrackerX.setAttribute('x2', svgX);
        hoverTrackerX.setAttribute('stroke', activeColor);
        hoverTrackerX.style.display = 'block';

        hoverTrackerY.setAttribute('y1', svgY);
        hoverTrackerY.setAttribute('y2', svgY);
        hoverTrackerY.setAttribute('stroke', activeColor);
        hoverTrackerY.style.display = 'block';

        hoverDot.setAttribute('cx', svgX);
        hoverDot.setAttribute('cy', svgY);
        hoverDot.setAttribute('fill', activeColor);
        hoverDot.style.display = 'block';

        hoverCoords.style.opacity = '1';
        hoverCoords.textContent = `(x: ${mathX.toFixed(1).replace('.0', '')}, y: ${mathY.toFixed(1).replace('.0', '')})`;
      }

      function hideHover() {
        hoverTrackerX.style.display = 'none';
        hoverTrackerY.style.display = 'none';
        hoverDot.style.display = 'none';
        hoverCoords.style.opacity = '0';
      }

      draw();
    });
  }

  function toPersianDigits(str) {
    if (!str) return '';
    const farsi = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    return str.toString().replace(/[0-9]/g, w => farsi[+w]);
  }

  function parseVennSpec(specText) {
    const lines = specText.split('\n');
    const spec = {
      title: 'نمودار ون مجموعه‌ها',
      label_A: 'A',
      label_B: 'B',
      label_C: '',
      label_D: '',
      elements_A: [],
      elements_B: [],
      elements_C: [],
      elements_D: [],
      elements_AB: [],
      elements_AC: [],
      elements_AD: [],
      elements_BC: [],
      elements_BD: [],
      elements_CD: [],
      elements_ABC: [],
      elements_ABD: [],
      elements_ACD: [],
      elements_BCD: [],
      elements_ABCD: [],
      elements_intersection: [],
      elements_U: [],
      shade: 'none',
      layout: 'overlapping'
    };

    lines.forEach((line) => {
      const parts = line.split(':');
      if (parts.length >= 2) {
        const key = parts[0].trim().toLowerCase();
        const val = parts.slice(1).join(':').trim();
        if (key === 'title') spec.title = val;
        else if (key === 'label_a') spec.label_A = val;
        else if (key === 'label_b') spec.label_B = val;
        else if (key === 'label_c') spec.label_C = val;
        else if (key === 'label_d') spec.label_D = val;
        else if (key === 'elements_a') spec.elements_A = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_b') spec.elements_B = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_c') spec.elements_C = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_d') spec.elements_D = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_ab') spec.elements_AB = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_ac') spec.elements_AC = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_ad') spec.elements_AD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_bc') spec.elements_BC = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_bd') spec.elements_BD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_cd') spec.elements_CD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_abc') spec.elements_ABC = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_abd') spec.elements_ABD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_acd') spec.elements_ACD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_bcd') spec.elements_BCD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_abcd') spec.elements_ABCD = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_intersection') spec.elements_intersection = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'elements_u') spec.elements_U = val.split(',').map(s => s.trim()).filter(Boolean);
        else if (key === 'shade') spec.shade = val;
        else if (key === 'layout') spec.layout = val.toLowerCase().trim();
      }
    });

    return spec;
  }

  function evaluateSetExpression(expr, hasA, hasB, hasC = false, hasD = false) {
    try {
      let clean = expr.toLowerCase().trim();
      // 1. Complement after closing parenthesis: (x)' or (x)c
      // Loop to handle nested parenthesis from inside out
      let prev = '';
      while (clean !== prev) {
        prev = clean;
        clean = clean.replace(/\(([^()]+)\)['’c]/gi, '!($1)');
      }
      // 2. Complement after variable: a' or ac
      clean = clean.replace(/\b([a-d])['’c]/gi, '!$1');
      // 3. Subtraction operator: X - Y
      clean = clean.replace(/\s*-\s*([a-d]|\()/gi, ' && !$1');
      // 4. Union operators (u, ∪, +, or, |)
      clean = clean.replace(/[∪u+|]|\bor\b/gi, ' || ');
      // 5. Intersection operators (n, ∩, *, and, &)
      clean = clean.replace(/[∩n*&]|\band\b/gi, ' && ');
      // 6. Map variables to actual boolean values
      clean = clean.replace(/\ba\b/gi, hasA ? 'true' : 'false');
      clean = clean.replace(/\bb\b/gi, hasB ? 'true' : 'false');
      clean = clean.replace(/\bc\b/gi, hasC ? 'true' : 'false');
      clean = clean.replace(/\bd\b/gi, hasD ? 'true' : 'false');
      
      // Safely evaluate containing only boolean operators and literals
      if (/^[truefals!&|()\s]+$/.test(clean)) {
        return Function(`"use strict"; return (${clean});`)();
      }
      return false;
    } catch (e) {
      console.error('Error evaluating set expression:', expr, e);
      return false;
    }
  }

  function parseIntervalSpec(specText) {
    const lines = specText.split('\n');
    const spec = {
      title: 'بازه روی محور اعداد',
      intervals: []
    };

    lines.forEach((line) => {
      const parts = line.split(':');
      if (parts.length >= 2) {
        const key = parts[0].trim().toLowerCase();
        const val = parts.slice(1).join(':').trim();
        if (key === 'title') {
          spec.title = val;
        } else if (key === 'interval') {
          const iParts = val.split('|').map(s => s.trim());
          if (iParts.length >= 2) {
            const label = iParts[0];
            const rangeStr = iParts[1];
            const color = iParts[2] || 'var(--color-primary)';
            const desc = iParts[3] || '';
            spec.intervals.push({ label, rangeStr, color, desc });
          }
        }
      }
    });

    return spec;
  }

  function parseRange(rangeStr) {
    const clean = rangeStr.trim();
    if (clean.length < 5) return null;
    const startChar = clean[0];
    const endChar = clean[clean.length - 1];
    const inner = clean.slice(1, -1);
    const parts = inner.split(',').map(s => s.trim());
    if (parts.length === 2) {
      const startValStr = parts[0];
      const endValStr = parts[1];
      
      const evalVal = (str) => {
        if (str.includes('/')) {
          const p = str.split('/');
          return parseFloat(p[0]) / parseFloat(p[1]);
        }
        return parseFloat(str);
      };

      const startVal = evalVal(startValStr);
      const endVal = evalVal(endValStr);

      return {
        startOpen: startChar === '(',
        startVal,
        startLabel: startValStr,
        endOpen: endChar === ')',
        endVal,
        endLabel: endValStr
      };
    }
    return null;
  }

  function intersectIntervals(i1, i2) {
    const r1 = parseRange(i1.rangeStr);
    const r2 = parseRange(i2.rangeStr);
    if (!r1 || !r2) return null;

    let startVal, startOpen;
    if (r1.startVal > r2.startVal) {
      startVal = r1.startVal;
      startOpen = r1.startOpen;
    } else if (r2.startVal > r1.startVal) {
      startVal = r2.startVal;
      startOpen = r2.startOpen;
    } else {
      startVal = r1.startVal;
      startOpen = r1.startOpen || r2.startOpen;
    }

    let endVal, endOpen;
    if (r1.endVal < r2.endVal) {
      endVal = r1.endVal;
      endOpen = r1.endOpen;
    } else if (r2.endVal < r1.endVal) {
      endVal = r2.endVal;
      endOpen = r2.endOpen;
    } else {
      endVal = r1.endVal;
      endOpen = r1.endOpen || r2.endOpen;
    }

    if (startVal > endVal || (startVal === endVal && (startOpen || endOpen))) {
      return null;
    }

    const startChar = startOpen ? '(' : '[';
    const endChar = endOpen ? ')' : ']';
    const startLabel = (startVal === r1.startVal) ? r1.startLabel : r2.startLabel;
    const endLabel = (endVal === r1.endVal) ? r1.endLabel : r2.endLabel;

    return {
      rangeStr: `${startChar}${startLabel}, ${endLabel}${endChar}`,
      startVal,
      startOpen,
      endVal,
      endOpen
    };
  }

  function unionIntervals(i1, i2) {
    const r1 = parseRange(i1.rangeStr);
    const r2 = parseRange(i2.rangeStr);
    if (!r1 || !r2) return null;

    const r1Start = r1.startVal;
    const r1End = r1.endVal;
    const r2Start = r2.startVal;
    const r2End = r2.endVal;

    const overlap = !(r1End < r2Start || r2End < r1Start || 
                      (r1End === r2Start && r1.endOpen && r2.startOpen) ||
                      (r2End === r1Start && r2.endOpen && r1.startOpen));

    if (overlap) {
      let startVal, startOpen, startLabel;
      if (r1Start < r2Start) {
        startVal = r1Start;
        startOpen = r1.startOpen;
        startLabel = r1.startLabel;
      } else if (r2Start < r1Start) {
        startVal = r2Start;
        startOpen = r2.startOpen;
        startLabel = r2.startLabel;
      } else {
        startVal = r1Start;
        startOpen = r1.startOpen && r2.startOpen;
        startLabel = r1.startLabel;
      }

      let endVal, endOpen, endLabel;
      if (r1End > r2End) {
        endVal = r1End;
        endOpen = r1.endOpen;
        endLabel = r1.endLabel;
      } else if (r2End > r1End) {
        endVal = r2End;
        endOpen = r2.endOpen;
        endLabel = r2.endLabel;
      } else {
        endVal = r1End;
        endOpen = r1.endOpen && r2.endOpen;
        endLabel = r1.endLabel;
      }

      const startChar = startOpen ? '(' : '[';
      const endChar = endOpen ? ')' : ']';
      return {
        rangeStr: `${startChar}${startLabel}, ${endLabel}${endChar}`,
        startVal,
        startOpen,
        endVal,
        endOpen
      };
    } else {
      return {
        rangeStr: `${i1.rangeStr} ∪ ${i2.rangeStr}`,
        isSplit: true
      };
    }
  }

  function renderSvgTickLabel(x, y, labelStr) {
    if (labelStr.includes('/')) {
      const isNeg = labelStr.startsWith('-');
      const cleanStr = isNeg ? labelStr.slice(1) : labelStr;
      const p = cleanStr.split('/');
      const num = toPersianDigits(p[0]);
      const den = toPersianDigits(p[1]);
      
      let html = `<g transform="translate(${x}, ${y + 8})">`;
      if (isNeg) {
        html += `<text x="-10" y="-1" font-size="10" fill="var(--text-primary)" text-anchor="middle" font-weight="700">-</text>`;
        html += `<line x1="-5" x2="7" y1="-4" y2="-4" stroke="var(--text-primary)" stroke-width="1" />`;
        html += `<text x="1" y="-9" font-size="8" fill="var(--text-primary)" text-anchor="middle" font-weight="700">${num}</text>`;
        html += `<text x="1" y="3" font-size="8" fill="var(--text-primary)" text-anchor="middle" font-weight="700">${den}</text>`;
      } else {
        html += `<line x1="-6" x2="6" y1="-4" y2="-4" stroke="var(--text-primary)" stroke-width="1" />`;
        html += `<text x="0" y="-9" font-size="8" fill="var(--text-primary)" text-anchor="middle" font-weight="700">${num}</text>`;
        html += `<text x="0" y="3" font-size="8" fill="var(--text-primary)" text-anchor="middle" font-weight="700">${den}</text>`;
      }
      html += `</g>`;
      return html;
    } else {
      return `<text x="${x}" y="${y + 10}" font-size="10" fill="var(--text-primary)" text-anchor="middle" font-weight="700">${toPersianDigits(labelStr)}</text>`;
    }
  }

  function initVennDiagrams(parent) {
    const cards = parent.querySelectorAll('.interactive-venn-card');
    cards.forEach((card) => {
      const specStr = card.getAttribute('data-spec');
      const spec = parseVennSpec(specStr);
      const isFourSets = (spec.label_D && spec.label_D.trim() !== '') || spec.elements_D.length > 0;
      const isThreeSets = !isFourSets && ((spec.label_C && spec.label_C.trim() !== '') || spec.elements_C.length > 0);
      
      const svg = card.querySelector('.venn-svg');
      const hoverInfo = card.querySelector('.hover-info');
      const resultDisplay = card.querySelector('.result-display');
      const resultTitle = card.querySelector('.result-title');
      const resultDesc = card.querySelector('.result-desc');
      const resultSet = card.querySelector('.result-set');
      
      // Regions
      const rURect = svg.querySelector('.U-rect');
      
      // Shaded state
      const shaded = isFourSets ? {
        A_only: false,
        B_only: false,
        C_only: false,
        D_only: false,
        AB_only: false,
        AC_only: false,
        AD_only: false,
        BC_only: false,
        BD_only: false,
        CD_only: false,
        ABC_only: false,
        ABD_only: false,
        ACD_only: false,
        BCD_only: false,
        ABCD: false,
        U_only: false
      } : isThreeSets ? {
        A_only: false,
        B_only: false,
        C_only: false,
        AB_only: false,
        AC_only: false,
        BC_only: false,
        ABC: false,
        U_only: false
      } : {
        A_only: false,
        B_only: false,
        intersection: false,
        U_only: false
      };

      // Populate elements spatially
      const renderElementsInGroup = (group, elements, centerX, centerY, scaleX = 1, scaleY = 1) => {
        if (!group) return;
        group.innerHTML = '';
        const K = elements.length;
        elements.forEach((el, i) => {
          let cx = centerX;
          let cy = centerY;
          if (K > 1) {
            const angle = (i * 2 * Math.PI) / K;
            const radius = K > 3 ? 18 : 10;
            cx = centerX + radius * Math.cos(angle) * scaleX;
            cy = centerY + radius * Math.sin(angle) * scaleY;
          }
          const textNode = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          textNode.setAttribute('x', cx.toString());
          textNode.setAttribute('y', cy.toString());
          textNode.setAttribute('dominant-baseline', 'middle');
          textNode.setAttribute('font-size', '9');
          textNode.setAttribute('font-weight', '800');
          textNode.setAttribute('fill', 'var(--text-secondary)');
          textNode.setAttribute('text-anchor', 'middle');
          textNode.textContent = toPersianDigits(el);
          group.appendChild(textNode);
        });
      };

      const gA = svg.querySelector('.elements-A-group');
      const gB = svg.querySelector('.elements-B-group');
      const gU = svg.querySelector('.elements-U-group');

      if (isFourSets) {
        const gC = svg.querySelector('.elements-C-group');
        const gD = svg.querySelector('.elements-D-group');
        const gAB = svg.querySelector('.elements-AB-group');
        const gAC = svg.querySelector('.elements-AC-group');
        const gAD = svg.querySelector('.elements-AD-group');
        const gBC = svg.querySelector('.elements-BC-group');
        const gBD = svg.querySelector('.elements-BD-group');
        const gCD = svg.querySelector('.elements-CD-group');
        const gABC = svg.querySelector('.elements-ABC-group');
        const gABD = svg.querySelector('.elements-ABD-group');
        const gACD = svg.querySelector('.elements-ACD-group');
        const gBCD = svg.querySelector('.elements-BCD-group');
        const gABCD = svg.querySelector('.elements-ABCD-group');

        if (spec.layout === 'disjoint') {
          renderElementsInGroup(gA, spec.elements_A, 70, 75);
          renderElementsInGroup(gB, spec.elements_B, 150, 75);
          renderElementsInGroup(gC, spec.elements_C, 230, 75);
          renderElementsInGroup(gD, spec.elements_D, 150, 145);
        } else if (spec.layout === 'subset') {
          renderElementsInGroup(gA, spec.elements_A, 150, 35);
          renderElementsInGroup(gB, spec.elements_B, 150, 60);
          renderElementsInGroup(gC, spec.elements_C, 150, 90);
          renderElementsInGroup(gD, spec.elements_D, 150, 110);
        } else { // overlapping
          renderElementsInGroup(gA, spec.elements_A, 80, 60);
          renderElementsInGroup(gB, spec.elements_B, 220, 60);
          renderElementsInGroup(gC, spec.elements_C, 80, 170);
          renderElementsInGroup(gD, spec.elements_D, 220, 170);
          
          renderElementsInGroup(gAB, spec.elements_AB, 150, 60);
          renderElementsInGroup(gAC, spec.elements_AC, 80, 115);
          renderElementsInGroup(gAD, spec.elements_AD, 135, 100);
          renderElementsInGroup(gBC, spec.elements_BC, 165, 100);
          renderElementsInGroup(gBD, spec.elements_BD, 220, 115);
          renderElementsInGroup(gCD, spec.elements_CD, 150, 170);
          
          renderElementsInGroup(gABC, spec.elements_ABC, 125, 105);
          renderElementsInGroup(gABD, spec.elements_ABD, 150, 85);
          renderElementsInGroup(gACD, spec.elements_ACD, 125, 125);
          renderElementsInGroup(gBCD, spec.elements_BCD, 175, 125);
          
          renderElementsInGroup(gABCD, spec.elements_ABCD, 150, 115);
        }
      } else if (isThreeSets) {
        const gC = svg.querySelector('.elements-C-group');
        const gAB = svg.querySelector('.elements-AB-group');
        const gAC = svg.querySelector('.elements-AC-group');
        const gBC = svg.querySelector('.elements-BC-group');
        const gABC = svg.querySelector('.elements-ABC-group');

        renderElementsInGroup(gA, spec.elements_A, 85, 80);
        renderElementsInGroup(gB, spec.elements_B, 215, 80);
        renderElementsInGroup(gC, spec.elements_C, 150, 160);
        renderElementsInGroup(gAB, spec.elements_AB, 150, 75);
        renderElementsInGroup(gAC, spec.elements_AC, 115, 125);
        renderElementsInGroup(gBC, spec.elements_BC, 185, 125);
        renderElementsInGroup(gABC, spec.elements_ABC, 150, 105);
      } else {
        const gIntersect = svg.querySelector('.elements-intersection-group');
        renderElementsInGroup(gA, spec.elements_A, 85, 100);
        renderElementsInGroup(gB, spec.elements_B, 215, 100);
        renderElementsInGroup(gIntersect, spec.elements_intersection, 150, 100, 0.5, 1.4);
      }
      
      // Render U elements in corners of the rectangle
      if (gU) {
        gU.innerHTML = '';
        spec.elements_U.forEach((el, i) => {
          const positions = isFourSets ? [
            { x: 45, y: 205 },
            { x: 255, y: 205 },
            { x: 45, y: 45 },
            { x: 255, y: 45 }
          ] : isThreeSets ? [
            { x: 45, y: 175 },
            { x: 255, y: 175 },
            { x: 45, y: 55 },
            { x: 255, y: 55 }
          ] : [
            { x: 45, y: 155 },
            { x: 255, y: 155 },
            { x: 45, y: 55 },
            { x: 255, y: 55 }
          ];
          const pos = positions[i % positions.length];
          const textNode = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          textNode.setAttribute('x', pos.x.toString());
          textNode.setAttribute('y', pos.y.toString());
          textNode.setAttribute('dominant-baseline', 'middle');
          textNode.setAttribute('font-size', '9');
          textNode.setAttribute('font-weight', '800');
          textNode.setAttribute('fill', 'var(--text-secondary)');
          textNode.setAttribute('text-anchor', 'middle');
          textNode.textContent = toPersianDigits(el);
          gU.appendChild(textNode);
        });
      }

      const updateShading = () => {
        if (isFourSets) {
          const rAPath = svg.querySelector('.A-path');
          const rBPath = svg.querySelector('.B-path');
          const rCPath = svg.querySelector('.C-path');
          const rDPath = svg.querySelector('.D-path');
          const rABPath = svg.querySelector('.AB-path');
          const rACPath = svg.querySelector('.AC-path');
          const rADPath = svg.querySelector('.AD-path');
          const rBCPath = svg.querySelector('.BC-path');
          const rBDPath = svg.querySelector('.BD-path');
          const rCDPath = svg.querySelector('.CD-path');
          const rABCPath = svg.querySelector('.ABC_only-path');
          const rABDPath = svg.querySelector('.ABD_only-path');
          const rACDPath = svg.querySelector('.ACD_only-path');
          const rBCDPath = svg.querySelector('.BCD_only-path');
          const rABCDPath = svg.querySelector('.ABCD-path');

          rURect.setAttribute('fill', shaded.U_only ? 'rgba(239, 68, 68, 0.12)' : 'transparent');
          if (rAPath) rAPath.setAttribute('fill', shaded.A_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rBPath) rBPath.setAttribute('fill', shaded.B_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rCPath) rCPath.setAttribute('fill', shaded.C_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rDPath) rDPath.setAttribute('fill', shaded.D_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rABPath) rABPath.setAttribute('fill', shaded.AB_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rACPath) rACPath.setAttribute('fill', shaded.AC_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rADPath) rADPath.setAttribute('fill', shaded.AD_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rBCPath) rBCPath.setAttribute('fill', shaded.BC_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rBDPath) rBDPath.setAttribute('fill', shaded.BD_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rCDPath) rCDPath.setAttribute('fill', shaded.CD_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rABCPath) rABCPath.setAttribute('fill', shaded.ABC_only ? 'rgba(61, 107, 255, 0.40)' : 'var(--bg-sunken)');
          if (rABDPath) rABDPath.setAttribute('fill', shaded.ABD_only ? 'rgba(61, 107, 255, 0.40)' : 'var(--bg-sunken)');
          if (rACDPath) rACDPath.setAttribute('fill', shaded.ACD_only ? 'rgba(61, 107, 255, 0.40)' : 'var(--bg-sunken)');
          if (rBCDPath) rBCDPath.setAttribute('fill', shaded.BCD_only ? 'rgba(61, 107, 255, 0.40)' : 'var(--bg-sunken)');
          if (rABCDPath) rABCDPath.setAttribute('fill', shaded.ABCD ? 'rgba(61, 107, 255, 0.45)' : 'var(--bg-sunken)');
        } else if (isThreeSets) {
          const rAPath = svg.querySelector('.A-path');
          const rBPath = svg.querySelector('.B-path');
          const rCPath = svg.querySelector('.C-path');
          const rABPath = svg.querySelector('.AB-path');
          const rACPath = svg.querySelector('.AC-path');
          const rBCPath = svg.querySelector('.BC-path');
          const rABCPath = svg.querySelector('.ABC-path');

          rURect.setAttribute('fill', shaded.U_only ? 'rgba(239, 68, 68, 0.12)' : 'transparent');
          if (rAPath) rAPath.setAttribute('fill', shaded.A_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rBPath) rBPath.setAttribute('fill', shaded.B_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rCPath) rCPath.setAttribute('fill', shaded.C_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rABPath) rABPath.setAttribute('fill', shaded.AB_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rACPath) rACPath.setAttribute('fill', shaded.AC_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rBCPath) rBCPath.setAttribute('fill', shaded.BC_only ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
          if (rABCPath) rABCPath.setAttribute('fill', shaded.ABC ? 'rgba(61, 107, 255, 0.45)' : 'var(--bg-sunken)');
        } else {
          const rAPath = svg.querySelector('.A-path');
          const rBPath = svg.querySelector('.B-path');
          const rIntersectionPath = svg.querySelector('.intersection-path');

          rURect.setAttribute('fill', shaded.U_only ? 'rgba(239, 68, 68, 0.12)' : 'transparent');
          if (rAPath) rAPath.setAttribute('fill', shaded.A_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rBPath) rBPath.setAttribute('fill', shaded.B_only ? 'rgba(61, 107, 255, 0.25)' : 'var(--bg-sunken)');
          if (rIntersectionPath) rIntersectionPath.setAttribute('fill', shaded.intersection ? 'rgba(61, 107, 255, 0.35)' : 'var(--bg-sunken)');
        }
      };

      // Set initial shading based on spec
      const initialShade = spec.shade ? spec.shade.toLowerCase().trim() : 'none';
      if (initialShade !== 'none') {
        const parts = initialShade.split(',').map(s => s.trim()).filter(Boolean);
        
        // Check if all parts are simple region codes or presets
        const validRegionKeys = isFourSets ? [
          'a_only', 'b_only', 'c_only', 'd_only',
          'ab_only', 'ac_only', 'ad_only', 'bc_only', 'bd_only', 'cd_only',
          'abc_only', 'abd_only', 'acd_only', 'bcd_only', 'abcd', 'u_only'
        ] : isThreeSets ? [
          'a_only', 'b_only', 'c_only', 'ab_only', 'ac_only', 'bc_only', 'abc', 'u_only'
        ] : [
          'a_only', 'b_only', 'intersection', 'u_only'
        ];
        
        const presets = [
          'a_all', 'b_all', 'c_all', 'd_all',
          'union', 'union_abc', 'union_abcd',
          'intersection', 'intersection_abc', 'intersection_abcd'
        ];
        
        const allPartsValid = parts.every(p => validRegionKeys.includes(p) || presets.includes(p));
        
        if (allPartsValid) {
          parts.forEach((p) => {
            if (isFourSets) {
              if (p === 'a_only') shaded.A_only = true;
              else if (p === 'b_only') shaded.B_only = true;
              else if (p === 'c_only') shaded.C_only = true;
              else if (p === 'd_only') shaded.D_only = true;
              else if (p === 'ab_only') shaded.AB_only = true;
              else if (p === 'ac_only') shaded.AC_only = true;
              else if (p === 'ad_only') shaded.AD_only = true;
              else if (p === 'bc_only') shaded.BC_only = true;
              else if (p === 'bd_only') shaded.BD_only = true;
              else if (p === 'cd_only') shaded.CD_only = true;
              else if (p === 'abc_only') shaded.ABC_only = true;
              else if (p === 'abd_only') shaded.ABD_only = true;
              else if (p === 'acd_only') shaded.ACD_only = true;
              else if (p === 'bcd_only') shaded.BCD_only = true;
              else if (p === 'abcd') shaded.ABCD = true;
              else if (p === 'u_only') shaded.U_only = true;
              else if (p === 'intersection' || p === 'intersection_abcd') shaded.ABCD = true;
              else if (p === 'a_all') {
                shaded.A_only = shaded.AB_only = shaded.AC_only = shaded.AD_only = shaded.ABC_only = shaded.ABD_only = shaded.ACD_only = shaded.ABCD = true;
              } else if (p === 'b_all') {
                shaded.B_only = shaded.AB_only = shaded.BC_only = shaded.BD_only = shaded.ABC_only = shaded.ABD_only = shaded.BCD_only = shaded.ABCD = true;
              } else if (p === 'c_all') {
                shaded.C_only = shaded.AC_only = shaded.BC_only = shaded.CD_only = shaded.ABC_only = shaded.ACD_only = shaded.BCD_only = shaded.ABCD = true;
              } else if (p === 'd_all') {
                shaded.D_only = shaded.AD_only = shaded.BD_only = shaded.CD_only = shaded.ABD_only = shaded.ACD_only = shaded.BCD_only = shaded.ABCD = true;
              } else if (p === 'union' || p === 'union_abcd') {
                Object.keys(shaded).forEach(k => { if (k !== 'U_only') shaded[k] = true; });
              }
            } else if (isThreeSets) {
              if (p === 'a_only') shaded.A_only = true;
              else if (p === 'b_only') shaded.B_only = true;
              else if (p === 'c_only') shaded.C_only = true;
              else if (p === 'ab_only') shaded.AB_only = true;
              else if (p === 'ac_only') shaded.AC_only = true;
              else if (p === 'bc_only') shaded.BC_only = true;
              else if (p === 'abc') shaded.ABC = true;
              else if (p === 'u_only') shaded.U_only = true;
              else if (p === 'intersection' || p === 'intersection_abc') shaded.ABC = true;
              else if (p === 'a_all') {
                shaded.A_only = shaded.AB_only = shaded.AC_only = shaded.ABC = true;
              } else if (p === 'b_all') {
                shaded.B_only = shaded.AB_only = shaded.BC_only = shaded.ABC = true;
              } else if (p === 'c_all') {
                shaded.C_only = shaded.AC_only = shaded.BC_only = shaded.ABC = true;
              } else if (p === 'union' || p === 'union_abc') {
                shaded.A_only = shaded.B_only = shaded.C_only = shaded.AB_only = shaded.AC_only = shaded.BC_only = shaded.ABC = true;
              }
            } else {
              if (p === 'a_only') shaded.A_only = true;
              else if (p === 'b_only') shaded.B_only = true;
              else if (p === 'intersection') shaded.intersection = true;
              else if (p === 'u_only') shaded.U_only = true;
              else if (p === 'a_all') {
                shaded.A_only = shaded.intersection = true;
              } else if (p === 'b_all') {
                shaded.B_only = shaded.intersection = true;
              } else if (p === 'union') {
                shaded.A_only = shaded.B_only = shaded.intersection = true;
              }
            }
          });
        } else {
          // Parse as a mathematical set expression! E.g. (A-B)'
          const expr = initialShade;
          if (isFourSets) {
            shaded.A_only = evaluateSetExpression(expr, true, false, false, false);
            shaded.B_only = evaluateSetExpression(expr, false, true, false, false);
            shaded.C_only = evaluateSetExpression(expr, false, false, true, false);
            shaded.D_only = evaluateSetExpression(expr, false, false, false, true);
            shaded.AB_only = evaluateSetExpression(expr, true, true, false, false);
            shaded.AC_only = evaluateSetExpression(expr, true, false, true, false);
            shaded.AD_only = evaluateSetExpression(expr, true, false, false, true);
            shaded.BC_only = evaluateSetExpression(expr, false, true, true, false);
            shaded.BD_only = evaluateSetExpression(expr, false, true, false, true);
            shaded.CD_only = evaluateSetExpression(expr, false, false, true, true);
            shaded.ABC_only = evaluateSetExpression(expr, true, true, true, false);
            shaded.ABD_only = evaluateSetExpression(expr, true, true, false, true);
            shaded.ACD_only = evaluateSetExpression(expr, true, false, true, true);
            shaded.BCD_only = evaluateSetExpression(expr, false, true, true, true);
            shaded.ABCD = evaluateSetExpression(expr, true, true, true, true);
            shaded.U_only = evaluateSetExpression(expr, false, false, false, false);
          } else if (isThreeSets) {
            shaded.A_only = evaluateSetExpression(expr, true, false, false);
            shaded.B_only = evaluateSetExpression(expr, false, true, false);
            shaded.C_only = evaluateSetExpression(expr, false, false, true);
            shaded.AB_only = evaluateSetExpression(expr, true, true, false);
            shaded.AC_only = evaluateSetExpression(expr, true, false, true);
            shaded.BC_only = evaluateSetExpression(expr, false, true, true);
            shaded.ABC = evaluateSetExpression(expr, true, true, true);
            shaded.U_only = evaluateSetExpression(expr, false, false, false);
          } else {
            shaded.A_only = evaluateSetExpression(expr, true, false);
            shaded.B_only = evaluateSetExpression(expr, false, true);
            shaded.intersection = evaluateSetExpression(expr, true, true);
            shaded.U_only = evaluateSetExpression(expr, false, false);
          }
        }
      }
      updateShading();

      // Mouse enter/leave tooltips for regions
      const regionNames = isFourSets ? {
        A_only: `بخش اختصاصی ${spec.label_A} (فاقد اشتراک)`,
        B_only: `بخش اختصاصی ${spec.label_B} (فاقد اشتراک)`,
        C_only: `بخش اختصاصی ${spec.label_C} (فاقد اشتراک)`,
        D_only: `بخش اختصاصی ${spec.label_D} (فاقد اشتراک)`,
        AB_only: `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_B} بدون C و D`,
        AC_only: `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_C} بدون B و D`,
        AD_only: `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_D} بدون B و C`,
        BC_only: `اشتراک دو مجموعه ${spec.label_B} و ${spec.label_C} بدون A و D`,
        BD_only: `اشتراک دو مجموعه ${spec.label_B} و ${spec.label_D} بدون A و C`,
        CD_only: `اشتراک دو مجموعه ${spec.label_C} و ${spec.label_D} بدون A و B`,
        ABC_only: `اشتراک سه مجموعه ${spec.label_A} و ${spec.label_B} و ${spec.label_C} بدون D`,
        ABD_only: `اشتراک سه مجموعه ${spec.label_A} و ${spec.label_B} و ${spec.label_D} بدون C`,
        ACD_only: `اشتراک سه مجموعه ${spec.label_A} و ${spec.label_C} و ${spec.label_D} بدون B`,
        BCD_only: `اشتراک سه مجموعه ${spec.label_B} و ${spec.label_C} و ${spec.label_D} بدون A`,
        ABCD: `اشتراک هر چهار مجموعه (${spec.label_A} ∩ ${spec.label_B} ∩ ${spec.label_C} ∩ ${spec.label_D})`,
        U_only: `خارج از مجموعه‌ها در مجموعه مرجع U`
      } : isThreeSets ? {
        A_only: `بخش اختصاصی ${spec.label_A} (فاقد اشتراک)`,
        B_only: `بخش اختصاصی ${spec.label_B} (فاقد اشتراک)`,
        C_only: `بخش اختصاصی ${spec.label_C} (فاقد اشتراک)`,
        AB_only: `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_B} بدون ${spec.label_C}`,
        AC_only: `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_C} بدون ${spec.label_B}`,
        BC_only: `اشتراک دو مجموعه ${spec.label_B} و ${spec.label_C} بدون ${spec.label_A}`,
        ABC: `اشتراک هر سه مجموعه (${spec.label_A} ∩ ${spec.label_B} ∩ ${spec.label_C})`,
        U_only: `خارج از مجموعه‌ها در مجموعه مرجع U`
      } : {
        A_only: `بخش اختصاصی ${spec.label_A} (A - B)`,
        B_only: `بخش اختصاصی ${spec.label_B} (B - A)`,
        intersection: `اشتراک دو مجموعه (${spec.label_A} ∩ ${spec.label_B})`,
        U_only: `مجموعه مرجع خارج از مجموعه‌ها (U - A - B)`
      };

      const regionElements = isFourSets ? {
        A_only: spec.elements_A,
        B_only: spec.elements_B,
        C_only: spec.elements_C,
        D_only: spec.elements_D,
        AB_only: spec.elements_AB,
        AC_only: spec.elements_AC,
        AD_only: spec.elements_AD,
        BC_only: spec.elements_BC,
        BD_only: spec.elements_BD,
        CD_only: spec.elements_CD,
        ABC_only: spec.elements_ABC,
        ABD_only: spec.elements_ABD,
        ACD_only: spec.elements_ACD,
        BCD_only: spec.elements_BCD,
        ABCD: spec.elements_ABCD,
        U_only: spec.elements_U
      } : isThreeSets ? {
        A_only: spec.elements_A,
        B_only: spec.elements_B,
        C_only: spec.elements_C,
        AB_only: spec.elements_AB,
        AC_only: spec.elements_AC,
        BC_only: spec.elements_BC,
        ABC: spec.elements_ABC,
        U_only: spec.elements_U
      } : {
        A_only: spec.elements_A,
        B_only: spec.elements_B,
        intersection: spec.elements_intersection,
        U_only: spec.elements_U
      };

      card.querySelectorAll('.venn-region').forEach((reg) => {
        const regId = reg.getAttribute('data-region');
        
        reg.addEventListener('mouseenter', () => {
          hoverInfo.style.opacity = '1';
          const els = regionElements[regId] || [];
          const elsStr = els.length > 0 ? `{${els.join(', ')}}` : 'تهی ∅';
          hoverInfo.innerHTML = `${regionNames[regId]} <span style="margin-right:8px; opacity:0.8; font-family:var(--font-mono);">${toPersianDigits(elsStr)}</span>`;
        });

        reg.addEventListener('mouseleave', () => {
          hoverInfo.style.opacity = '0';
        });

        reg.addEventListener('click', () => {
          shaded[regId] = !shaded[regId];
          updateShading();
          updateActiveButtonHighlight();
          showCustomSelectionResult();
        });
      });

      // Operation Buttons
      const opBtns = card.querySelectorAll('.venn-op-btn');
      
      const updateActiveButtonHighlight = (activeOp = null) => {
        opBtns.forEach((btn) => {
          const btnOp = btn.getAttribute('data-op');
          if (btnOp === activeOp) {
            btn.style.background = 'var(--color-primary)';
            btn.style.color = '#FFFFFF';
            btn.style.borderColor = 'var(--color-primary)';
          } else if (btnOp === 'clear') {
            btn.style.background = 'var(--color-danger-soft)';
            btn.style.color = 'var(--color-danger)';
            btn.style.borderColor = 'var(--color-danger)';
          } else {
            btn.style.background = 'var(--bg-card)';
            btn.style.color = 'var(--text-primary)';
            btn.style.borderColor = 'var(--border-soft)';
          }
        });
      };

      const showResultPanel = (title, desc, elementsList) => {
        resultDisplay.style.display = 'flex';
        resultTitle.textContent = title;
        resultDesc.textContent = desc;
        
        const setStr = elementsList.length > 0 ? `{ ${elementsList.join(', ')} }` : '∅ (مجموعه تهی)';
        resultSet.textContent = toPersianDigits(setStr);
      };

      const showCustomSelectionResult = () => {
        const activeRegions = [];
        Object.keys(shaded).forEach((k) => {
          if (shaded[k]) activeRegions.push(k);
        });

        if (activeRegions.length === 0) {
          resultDisplay.style.display = 'none';
          return;
        }

        let activeElements = [];
        activeRegions.forEach((reg) => {
          const els = regionElements[reg] || [];
          activeElements = activeElements.concat(els);
        });
        activeElements = [...new Set(activeElements)];

        let title = 'محدوده انتخاب شده:';
        let desc = 'رنگ‌آمیزی سفارشی کاربر.';

        if (isFourSets) {
          if (shaded.A_only && shaded.AB_only && shaded.AC_only && shaded.AD_only && shaded.ABC_only && shaded.ABD_only && shaded.ACD_only && shaded.ABCD && !shaded.B_only && !shaded.C_only && !shaded.D_only && !shaded.BC_only && !shaded.BD_only && !shaded.CD_only && !shaded.BCD_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_A}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_A} قرار دارند.`;
          } else if (shaded.B_only && shaded.AB_only && shaded.BC_only && shaded.BD_only && shaded.ABC_only && shaded.ABD_only && shaded.BCD_only && shaded.ABCD && !shaded.A_only && !shaded.C_only && !shaded.D_only && !shaded.AC_only && !shaded.AD_only && !shaded.CD_only && !shaded.ACD_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_B}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_B} قرار دارند.`;
          } else if (shaded.C_only && shaded.AC_only && shaded.BC_only && shaded.CD_only && shaded.ABC_only && shaded.ACD_only && shaded.BCD_only && shaded.ABCD && !shaded.A_only && !shaded.B_only && !shaded.D_only && !shaded.AB_only && !shaded.AD_only && !shaded.BD_only && !shaded.ABD_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_C}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_C} قرار دارند.`;
          } else if (shaded.D_only && shaded.AD_only && shaded.BD_only && shaded.CD_only && shaded.ABD_only && shaded.ACD_only && shaded.BCD_only && shaded.ABCD && !shaded.A_only && !shaded.B_only && !shaded.C_only && !shaded.AB_only && !shaded.AC_only && !shaded.BC_only && !shaded.ABC_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_D}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_D} قرار دارند.`;
          }
        } else if (isThreeSets) {
          // 3 sets simple subsets
          if (shaded.A_only && shaded.AB_only && shaded.AC_only && shaded.ABC && !shaded.B_only && !shaded.C_only && !shaded.BC_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_A}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_A} قرار دارند.`;
          } else if (shaded.B_only && shaded.AB_only && shaded.BC_only && shaded.ABC && !shaded.A_only && !shaded.C_only && !shaded.AC_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_B}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_B} قرار دارند.`;
          } else if (shaded.C_only && shaded.AC_only && shaded.BC_only && shaded.ABC && !shaded.A_only && !shaded.B_only && !shaded.AB_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_C}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_C} قرار دارند.`;
          }
        } else {
          if (shaded.A_only && shaded.intersection && !shaded.B_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_A}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_A} قرار دارند.`;
          } else if (shaded.B_only && shaded.intersection && !shaded.A_only && !shaded.U_only) {
            title = `مجموعه ${spec.label_B}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_B} قرار دارند.`;
          } else if (shaded.A_only && !shaded.intersection && !shaded.B_only && !shaded.U_only) {
            title = `${spec.label_A} - ${spec.label_B}`;
            desc = `اعضایی که فقط در مجموعه ${spec.label_A} هستند ولی در مجموعه ${spec.label_B} نیستند (تفاضل).`;
          } else if (shaded.B_only && !shaded.intersection && !shaded.A_only && !shaded.U_only) {
            title = `${spec.label_B} - ${spec.label_A}`;
            desc = `اعضایی که فقط در مجموعه ${spec.label_B} هستند ولی در مجموعه ${spec.label_A} نیستند (تفاضل).`;
          } else if (!shaded.A_only && shaded.intersection && !shaded.B_only && !shaded.U_only) {
            title = `${spec.label_A} ∩ ${spec.label_B}`;
            desc = `اعضای مشترک بین مجموعه ${spec.label_A} و مجموعه ${spec.label_B} (اشتراک).`;
          } else if (shaded.A_only && shaded.intersection && shaded.B_only && !shaded.U_only) {
            title = `${spec.label_A} ∪ ${spec.label_B}`;
            desc = `تمام اعضایی که در مجموعه ${spec.label_A} یا مجموعه ${spec.label_B} قرار دارند (اجتماع).`;
          } else if (!shaded.A_only && !shaded.intersection && !shaded.B_only && shaded.U_only) {
            title = `(${spec.label_A} ∪ ${spec.label_B})'`;
            desc = `متمم اجتماع دو مجموعه. اعضایی که نه در مجموعه ${spec.label_A} هستند و نه در مجموعه ${spec.label_B}.`;
          }
        }

        showResultPanel(title, desc, activeElements);
      };

      opBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const op = btn.getAttribute('data-op');
          
          // Clear all first
          Object.keys(shaded).forEach((k) => {
            shaded[k] = false;
          });

          if (op === 'clear') {
            updateShading();
            updateActiveButtonHighlight();
            resultDisplay.style.display = 'none';
            return;
          }

          updateActiveButtonHighlight(op);

          if (isFourSets) {
            if (op === 'A_only') {
              shaded.A_only = true;
              showResultPanel(`${spec.label_A} - (${spec.label_B} ∪ ${spec.label_C} ∪ ${spec.label_D})`, `اعضایی که فقط در مجموعه ${spec.label_A} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_A);
            } else if (op === 'B_only') {
              shaded.B_only = true;
              showResultPanel(`${spec.label_B} - (${spec.label_A} ∪ ${spec.label_C} ∪ ${spec.label_D})`, `اعضایی که فقط در مجموعه ${spec.label_B} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_B);
            } else if (op === 'C_only') {
              shaded.C_only = true;
              showResultPanel(`${spec.label_C} - (${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_D})`, `اعضایی که فقط در مجموعه ${spec.label_C} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_C);
            } else if (op === 'D_only') {
              shaded.D_only = true;
              showResultPanel(`${spec.label_D} - (${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_C})`, `اعضایی که فقط در مجموعه ${spec.label_D} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_D);
            } else if (op === 'intersection_abcd') {
              shaded.ABCD = true;
              showResultPanel(`${spec.label_A} ∩ ${spec.label_B} ∩ ${spec.label_C} ∩ ${spec.label_D}`, `اشتراک هر چهار مجموعه: اعضایی که همزمان در هر چهار مجموعه حضور دارند.`, spec.elements_ABCD);
            } else if (op === 'union_abcd') {
              Object.keys(shaded).forEach(k => { if (k !== 'U_only') shaded[k] = true; });
              const unionElements = [...new Set([
                ...spec.elements_A, ...spec.elements_B, ...spec.elements_C, ...spec.elements_D,
                ...spec.elements_AB, ...spec.elements_AC, ...spec.elements_AD,
                ...spec.elements_BC, ...spec.elements_BD, ...spec.elements_CD,
                ...spec.elements_ABC, ...spec.elements_ABD, ...spec.elements_ACD, ...spec.elements_BCD,
                ...spec.elements_ABCD
              ])];
              showResultPanel(`${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_C} ∪ ${spec.label_D}`, `اجتماع هر چهار مجموعه: تمام اعضایی که در حداقل یکی از این چهار مجموعه حضور دارند.`, unionElements);
            } else if (op === 'U_only') {
              shaded.U_only = true;
              showResultPanel(`(${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_C} ∪ ${spec.label_D})'`, `متمم اجتماع چهار مجموعه: اعضایی که در هیچ‌کدام از مجموعه‌ها نیستند.`, spec.elements_U);
            } else if (op === 'A_all') {
              shaded.A_only = shaded.AB_only = shaded.AC_only = shaded.AD_only = shaded.ABC_only = shaded.ABD_only = shaded.ACD_only = shaded.ABCD = true;
              const aElements = [...new Set([
                ...spec.elements_A, ...spec.elements_AB, ...spec.elements_AC, ...spec.elements_AD,
                ...spec.elements_ABC, ...spec.elements_ABD, ...spec.elements_ACD, ...spec.elements_ABCD
              ])];
              showResultPanel(`مجموعه ${spec.label_A}`, `تمام اعضایی که در مجموعه ${spec.label_A} قرار گرفته‌اند.`, aElements);
            } else if (op === 'B_all') {
              shaded.B_only = shaded.AB_only = shaded.BC_only = shaded.BD_only = shaded.ABC_only = shaded.ABD_only = shaded.BCD_only = shaded.ABCD = true;
              const bElements = [...new Set([
                ...spec.elements_B, ...spec.elements_AB, ...spec.elements_BC, ...spec.elements_BD,
                ...spec.elements_ABC, ...spec.elements_ABD, ...spec.elements_BCD, ...spec.elements_ABCD
              ])];
              showResultPanel(`مجموعه ${spec.label_B}`, `تمام اعضایی که در مجموعه ${spec.label_B} قرار گرفته‌اند.`, bElements);
            } else if (op === 'C_all') {
              shaded.C_only = shaded.AC_only = shaded.BC_only = shaded.CD_only = shaded.ABC_only = shaded.ACD_only = shaded.BCD_only = shaded.ABCD = true;
              const cElements = [...new Set([
                ...spec.elements_C, ...spec.elements_AC, ...spec.elements_BC, ...spec.elements_CD,
                ...spec.elements_ABC, ...spec.elements_ACD, ...spec.elements_BCD, ...spec.elements_ABCD
              ])];
              showResultPanel(`مجموعه ${spec.label_C}`, `تمام اعضایی که در مجموعه ${spec.label_C} قرار گرفته‌اند.`, cElements);
            } else if (op === 'D_all') {
              shaded.D_only = shaded.AD_only = shaded.BD_only = shaded.CD_only = shaded.ABD_only = shaded.ACD_only = shaded.BCD_only = shaded.ABCD = true;
              const dElements = [...new Set([
                ...spec.elements_D, ...spec.elements_AD, ...spec.elements_BD, ...spec.elements_CD,
                ...spec.elements_ABD, ...spec.elements_ACD, ...spec.elements_BCD, ...spec.elements_ABCD
              ])];
              showResultPanel(`مجموعه ${spec.label_D}`, `تمام اعضایی که در مجموعه ${spec.label_D} قرار گرفته‌اند.`, dElements);
            }
          } else if (isThreeSets) {
            if (op === 'A_only') {
              shaded.A_only = true;
              showResultPanel(`${spec.label_A} - (${spec.label_B} ∪ ${spec.label_C})`, `اعضایی که فقط در مجموعه ${spec.label_A} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_A);
            } else if (op === 'B_only') {
              shaded.B_only = true;
              showResultPanel(`${spec.label_B} - (${spec.label_A} ∪ ${spec.label_C})`, `اعضایی که فقط در مجموعه ${spec.label_B} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_B);
            } else if (op === 'C_only') {
              shaded.C_only = true;
              showResultPanel(`${spec.label_C} - (${spec.label_A} ∪ ${spec.label_B})`, `اعضایی که فقط در مجموعه ${spec.label_C} قرار دارند و با هیچ مجموعه دیگری مشترک نیستند.`, spec.elements_C);
            } else if (op === 'intersection_abc') {
              shaded.ABC = true;
              showResultPanel(`${spec.label_A} ∩ ${spec.label_B} ∩ ${spec.label_C}`, `اشتراک هر سه مجموعه: اعضایی که در همزمان در هر سه مجموعه حضور دارند.`, spec.elements_ABC);
            } else if (op === 'union_abc') {
              shaded.A_only = true;
              shaded.B_only = true;
              shaded.C_only = true;
              shaded.AB_only = true;
              shaded.AC_only = true;
              shaded.BC_only = true;
              shaded.ABC = true;
              const unionElements = [...new Set([
                ...spec.elements_A, ...spec.elements_B, ...spec.elements_C,
                ...spec.elements_AB, ...spec.elements_AC, ...spec.elements_BC,
                ...spec.elements_ABC
              ])];
              showResultPanel(`${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_C}`, `اجتماع هر سه مجموعه: تمام اعضایی که در حداقل یکی از این سه مجموعه حضور دارند.`, unionElements);
            } else if (op === 'U_only') {
              shaded.U_only = true;
              showResultPanel(`(${spec.label_A} ∪ ${spec.label_B} ∪ ${spec.label_C})'`, `متمم اجتماع سه مجموعه: اعضایی که در هیچ‌کدام از مجموعه‌ها نیستند و متعلق به مجموعه مرجع U هستند.`, spec.elements_U);
            } else if (op === 'A_all') {
              shaded.A_only = true;
              shaded.AB_only = true;
              shaded.AC_only = true;
              shaded.ABC = true;
              const aElements = [...new Set([...spec.elements_A, ...spec.elements_AB, ...spec.elements_AC, ...spec.elements_ABC])];
              showResultPanel(`مجموعه ${spec.label_A}`, `تمام اعضایی که در مجموعه ${spec.label_A} قرار گرفته‌اند (شامل تمام بخش‌های اشتراک آن).`, aElements);
            } else if (op === 'B_all') {
              shaded.B_only = true;
              shaded.AB_only = true;
              shaded.BC_only = true;
              shaded.ABC = true;
              const bElements = [...new Set([...spec.elements_B, ...spec.elements_AB, ...spec.elements_BC, ...spec.elements_ABC])];
              showResultPanel(`مجموعه ${spec.label_B}`, `تمام اعضایی که در مجموعه ${spec.label_B} قرار گرفته‌اند (شامل تمام بخش‌های اشتراک آن).`, bElements);
            } else if (op === 'C_all') {
              shaded.C_only = true;
              shaded.AC_only = true;
              shaded.BC_only = true;
              shaded.ABC = true;
              const cElements = [...new Set([...spec.elements_C, ...spec.elements_AC, ...spec.elements_BC, ...spec.elements_ABC])];
              showResultPanel(`مجموعه ${spec.label_C}`, `تمام اعضایی که در مجموعه ${spec.label_C} قرار گرفته‌اند (شامل تمام بخش‌های اشتراک آن).`, cElements);
            }
          } else {
            if (op === 'A_only') {
              shaded.A_only = true;
              showResultPanel(`${spec.label_A} - ${spec.label_B}`, `تفاضل مجموعه ${spec.label_A} از ${spec.label_B}: اعضایی که فقط در مجموعه ${spec.label_A} هستند.`, spec.elements_A);
            } else if (op === 'B_only') {
              shaded.B_only = true;
              showResultPanel(`${spec.label_B} - ${spec.label_A}`, `تفاضل مجموعه ${spec.label_B} از ${spec.label_A}: اعضایی که فقط در مجموعه ${spec.label_B} هستند.`, spec.elements_B);
            } else if (op === 'intersection') {
              shaded.intersection = true;
              showResultPanel(`${spec.label_A} ∩ ${spec.label_B}`, `اشتراک دو مجموعه ${spec.label_A} و ${spec.label_B}: اعضای مشترک بین هر دو مجموعه.`, spec.elements_intersection);
            } else if (op === 'union') {
              shaded.A_only = true;
              shaded.B_only = true;
              shaded.intersection = true;
              const unionElements = [...new Set([...spec.elements_A, ...spec.elements_intersection, ...spec.elements_B])];
              showResultPanel(`${spec.label_A} ∪ ${spec.label_B}`, `اجتماع دو مجموعه ${spec.label_A} و ${spec.label_B}: تمام اعضایی که در حداقل یکی از این دو مجموعه حضور دارند.`, unionElements);
            } else if (op === 'U_only') {
              shaded.U_only = true;
              showResultPanel(`(${spec.label_A} ∪ ${spec.label_B})'`, `متمم اجتماع دو مجموعه: اعضایی که خارج از دو مجموعه قرار گرفته‌اند و متعلق به مجموعه مرجع U هستند.`, spec.elements_U);
            } else if (op === 'A_all') {
              shaded.A_only = true;
              shaded.intersection = true;
              const aElements = [...new Set([...spec.elements_A, ...spec.elements_intersection])];
              showResultPanel(`مجموعه ${spec.label_A}`, `تمام اعضایی که در مجموعه ${spec.label_A} قرار گرفته‌اند (شامل اعضای مشترک).`, aElements);
            } else if (op === 'B_all') {
              shaded.B_only = true;
              shaded.intersection = true;
              const bElements = [...new Set([...spec.elements_B, ...spec.elements_intersection])];
              showResultPanel(`مجموعه ${spec.label_B}`, `تمام اعضایی که در مجموعه ${spec.label_B} قرار گرفته‌اند (شامل اعضای مشترک).`, bElements);
            }
          }

          updateShading();
        });
      });

      if (initialShade !== 'none') {
        updateActiveButtonHighlight(initialShade);
        showCustomSelectionResult();
      }
    });
  }

  function initIntervalPlots(parent) {
    const cards = parent.querySelectorAll('.interactive-interval-card');
    cards.forEach((card) => {
      const specStr = card.getAttribute('data-spec');
      const spec = parseIntervalSpec(specStr);
      
      const svg = card.querySelector('.interval-svg');
      const hoverInfo = card.querySelector('.interval-hover-info');
      const btnContainer = card.querySelector('.interval-buttons');
      const resultDisplay = card.querySelector('.interval-result-display');
      const resultTitle = card.querySelector('.result-title');
      const resultDesc = card.querySelector('.result-desc');
      const resultSet = card.querySelector('.result-set');

      const endpoints = [];
      spec.intervals.forEach((inv) => {
        const range = parseRange(inv.rangeStr);
        if (range) {
          endpoints.push({ val: range.startVal, label: range.startLabel });
          endpoints.push({ val: range.endVal, label: range.endLabel });
        }
      });

      if (endpoints.length === 0) return;

      const uniqueEndpoints = [];
      const seen = new Set();
      endpoints.forEach(ep => {
        if (!seen.has(ep.val)) {
          seen.add(ep.val);
          uniqueEndpoints.push(ep);
        }
      });
      uniqueEndpoints.sort((a, b) => a.val - b.val);

      const minVal = uniqueEndpoints[0].val;
      const maxVal = uniqueEndpoints[uniqueEndpoints.length - 1].val;
      const valRange = maxVal - minVal;
      const padding = valRange > 0 ? valRange * 0.15 : 2;
      const axisMin = minVal - padding;
      const axisMax = maxVal + padding;

      const getX = (val) => {
        const margin = 40;
        return margin + ((val - axisMin) / (axisMax - axisMin)) * (350 - 2 * margin);
      };

      let svgHtml = '';
      svgHtml += `<line x1="10" y1="110" x2="340" y2="110" stroke="var(--text-primary)" stroke-width="1.5" />`;
      svgHtml += `<polygon points="336,106 342,110 336,114" fill="var(--text-primary)" />`;

      uniqueEndpoints.forEach((ep) => {
        const x = getX(ep.val);
        svgHtml += `<line x1="${x}" y1="106" x2="${x}" y2="114" stroke="var(--text-primary)" stroke-width="1.5" />`;
        svgHtml += renderSvgTickLabel(x, 114, ep.label);
      });

      spec.intervals.forEach((inv, idx) => {
        const range = parseRange(inv.rangeStr);
        if (!range) return;
        
        const y = 110 - 25 - idx * 22;
        const x1 = getX(range.startVal);
        const x2 = getX(range.endVal);
        const color = inv.color;
        
        svgHtml += `<line class="dash-line-${idx}" x1="${x1}" y1="${y + 4}" x2="${x1}" y2="106" stroke="var(--border-subtle)" stroke-width="1" stroke-dasharray="2,2" style="opacity: 0.6;" />`;
        svgHtml += `<line class="dash-line-${idx}" x1="${x2}" y1="${y + 4}" x2="${x2}" y2="106" stroke="var(--border-subtle)" stroke-width="1" stroke-dasharray="2,2" style="opacity: 0.6;" />`;
        
        svgHtml += `<line class="interval-line" data-idx="${idx}" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="3.5" stroke-linecap="round" style="cursor: pointer; transition: stroke-width 0.15s;" />`;
        
        if (range.startOpen) {
          svgHtml += `<circle class="interval-endpoint start-pt-${idx}" data-idx="${idx}" cx="${x1}" cy="${y}" r="4" fill="var(--bg-sunken)" stroke="${color}" stroke-width="2.5" style="cursor: pointer;" />`;
        } else {
          svgHtml += `<circle class="interval-endpoint start-pt-${idx}" data-idx="${idx}" cx="${x1}" cy="${y}" r="5.5" fill="${color}" style="cursor: pointer;" />`;
        }
        
        if (range.endOpen) {
          svgHtml += `<circle class="interval-endpoint end-pt-${idx}" data-idx="${idx}" cx="${x2}" cy="${y}" r="4" fill="var(--bg-sunken)" stroke="${color}" stroke-width="2.5" style="cursor: pointer;" />`;
        } else {
          svgHtml += `<circle class="interval-endpoint end-pt-${idx}" data-idx="${idx}" cx="${x2}" cy="${y}" r="5.5" fill="${color}" style="cursor: pointer;" />`;
        }
        
        svgHtml += `<text x="${x1 - 10}" y="${y}" font-size="10" fill="${color}" text-anchor="end" dominant-baseline="middle" font-weight="800">${escapeHtml(inv.label)}</text>`;
      });

      svgHtml += `<line class="interval-overlay" x1="0" y1="110" x2="0" y2="110" stroke="#F59E0B" stroke-width="5.5" stroke-linecap="round" style="display: none; pointer-events: none;" />`;
      svgHtml += `<circle class="interval-overlay-start" cx="0" cy="110" r="5" fill="#F59E0B" style="display: none; stroke: #FFFFFF; stroke-width: 1.5; pointer-events: none;" />`;
      svgHtml += `<circle class="interval-overlay-end" cx="0" cy="110" r="5" fill="#F59E0B" style="display: none; stroke: #FFFFFF; stroke-width: 1.5; pointer-events: none;" />`;

      svg.innerHTML = svgHtml;

      spec.intervals.forEach((inv, idx) => {
        const line = svg.querySelector(`line.interval-line[data-idx="${idx}"]`);
        const circles = svg.querySelectorAll(`.interval-endpoint[data-idx="${idx}"]`);
        
        const showHover = () => {
          line.setAttribute('stroke-width', '5.5');
          hoverInfo.style.opacity = '1';
          hoverInfo.innerHTML = `بازه <span style="color:${inv.color}; font-weight:800;">${escapeHtml(inv.label)}</span>: <span style="direction:ltr; display:inline-block; font-family:var(--font-mono); font-weight:800;">${inv.rangeStr}</span> ${inv.desc ? ` - ${escapeHtml(inv.desc)}` : ''}`;
        };

        const hideHover = () => {
          line.setAttribute('stroke-width', '3.5');
          hoverInfo.style.opacity = '0';
        };

        line.addEventListener('mouseenter', showHover);
        line.addEventListener('mouseleave', hideHover);
        circles.forEach((c) => {
          c.addEventListener('mouseenter', showHover);
          c.addEventListener('mouseleave', hideHover);
        });
      });

      btnContainer.innerHTML = '';
      const intervals = spec.intervals;
      const ops = [];

      if (intervals.length >= 2) {
        ops.push({
          label: `${intervals[0].label} ∩ ${intervals[1].label}`,
          op: 'intersect_0_1',
          desc: `اشتراک بازه ${intervals[0].label} و ${intervals[1].label}: محدوده‌ای که عضو هر دو بازه باشد.`,
          calc: () => intersectIntervals(intervals[0], intervals[1])
        });
        ops.push({
          label: `${intervals[0].label} ∪ ${intervals[1].label}`,
          op: 'union_0_1',
          desc: `اجتماع بازه ${intervals[0].label} و ${intervals[1].label}: تمام محدوده تحت پوشش هر دو بازه.`,
          calc: () => unionIntervals(intervals[0], intervals[1])
        });
      }

      if (intervals.length >= 3) {
        ops.push({
          label: `${intervals[1].label} ∩ ${intervals[2].label}`,
          op: 'intersect_1_2',
          desc: `اشتراک بازه ${intervals[1].label} و ${intervals[2].label}: محدوده‌ای که عضو هر دو بازه باشد.`,
          calc: () => intersectIntervals(intervals[1], intervals[2])
        });
        ops.push({
          label: `${intervals[0].label} ∩ ${intervals[1].label} ∩ ${intervals[2].label}`,
          op: 'intersect_all',
          desc: `اشتراک همزمان هر سه بازه: محدوده‌ای از اعداد که در تمام بازه‌های A و B و C حضور دارد.`,
          calc: () => {
            const temp = intersectIntervals(intervals[0], intervals[1]);
            if (!temp) return null;
            return intersectIntervals(temp, intervals[2]);
          }
        });
      }

      ops.push({
        label: 'پاک کردن',
        op: 'clear',
        isClear: true
      });

      const renderedBtns = [];
      ops.forEach((op) => {
        const btn = document.createElement('button');
        btn.textContent = op.label;
        btn.style.cssText = 'padding: 4px 8px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;';
        
        if (op.isClear) {
          btn.style.borderColor = 'var(--color-danger)';
          btn.style.background = 'var(--color-danger-soft)';
          btn.style.color = 'var(--color-danger)';
        }

        btn.addEventListener('click', () => {
          renderedBtns.forEach((b) => {
            if (b === btn && !op.isClear) {
              b.style.background = 'var(--color-primary)';
              b.style.color = '#FFFFFF';
              b.style.borderColor = 'var(--color-primary)';
            } else {
              const opData = ops.find(o => o.label === b.textContent);
              if (opData && opData.isClear) {
                b.style.borderColor = 'var(--color-danger)';
                b.style.background = 'var(--color-danger-soft)';
                b.style.color = 'var(--color-danger)';
              } else {
                b.style.background = 'var(--bg-card)';
                b.style.color = 'var(--text-primary)';
                b.style.borderColor = 'var(--border-soft)';
              }
            }
          });

          const overlayLine = svg.querySelector('.interval-overlay');
          const overlayStart = svg.querySelector('.interval-overlay-start');
          const overlayEnd = svg.querySelector('.interval-overlay-end');

          if (op.isClear) {
            overlayLine.style.display = 'none';
            overlayStart.style.display = 'none';
            overlayEnd.style.display = 'none';
            resultDisplay.style.display = 'none';
            return;
          }

          const result = op.calc();
          if (!result) {
            overlayLine.style.display = 'none';
            overlayStart.style.display = 'none';
            overlayEnd.style.display = 'none';
            
            resultDisplay.style.display = 'flex';
            resultTitle.textContent = op.label;
            resultSet.textContent = '∅ (تهی)';
            resultDesc.textContent = 'این عملیات هیچ عضو مشترکی ندارد و پاسخ مجموعه تهی است.';
            return;
          }

          resultDisplay.style.display = 'flex';
          resultTitle.textContent = `عملیات ${op.label}`;
          resultDesc.textContent = op.desc;

          if (result.isSplit) {
            resultSet.innerHTML = `x ∈ <span style="direction:ltr; display:inline-block; font-family:var(--font-mono);">${result.rangeStr}</span>`;
            overlayLine.style.display = 'none';
            overlayStart.style.display = 'none';
            overlayEnd.style.display = 'none';
          } else {
            resultSet.innerHTML = `x ∈ <span style="direction:ltr; display:inline-block; font-family:var(--font-mono);">${result.rangeStr}</span>`;
            
            const ox1 = getX(result.startVal);
            const ox2 = getX(result.endVal);
            overlayLine.setAttribute('x1', ox1.toString());
            overlayLine.setAttribute('x2', ox2.toString());
            overlayLine.style.display = 'block';

            overlayStart.setAttribute('cx', ox1.toString());
            if (result.startOpen) {
              overlayStart.setAttribute('fill', 'var(--bg-sunken)');
              overlayStart.setAttribute('stroke', '#F59E0B');
              overlayStart.setAttribute('stroke-width', '2');
            } else {
              overlayStart.setAttribute('fill', '#F59E0B');
              overlayStart.setAttribute('stroke', '#FFFFFF');
              overlayStart.setAttribute('stroke-width', '1.5');
            }
            overlayStart.style.display = 'block';

            overlayEnd.setAttribute('cx', ox2.toString());
            if (result.endOpen) {
              overlayEnd.setAttribute('fill', 'var(--bg-sunken)');
              overlayEnd.setAttribute('stroke', '#F59E0B');
              overlayEnd.setAttribute('stroke-width', '2');
            } else {
              overlayEnd.setAttribute('fill', '#F59E0B');
              overlayEnd.setAttribute('stroke', '#FFFFFF');
              overlayEnd.setAttribute('stroke-width', '1.5');
            }
            overlayEnd.style.display = 'block';
          }
        });

        btnContainer.appendChild(btn);
        renderedBtns.push(btn);
      });
    });
  }

  // parseFractionTree / getFractionHeight / renderFractionTree /
  // replaceLatexSymbols used to be duplicated here with their own
  // (older, fraction-only) implementation. They now delegate to the
  // single shared renderMathSegment() in js/core/ui.js, so the AI chat
  // view and the flashcard viewer always render LaTeX identically and
  // stay in sync automatically.
  function replaceLatexSymbols(mathText) {
    return renderMathSegment(mathText);
  }


  function renderTableHTML(lines) {
    if (lines.length === 0) return '';
    
    const parseRow = (rowLine) => {
      const parts = rowLine.split('|');
      if (parts[0] === '') parts.shift();
      if (parts[parts.length - 1] === '') parts.pop();
      return parts.map(cell => cell.trim());
    };

    let headerRow = parseRow(lines[0]);
    let alignments = [];
    let startIndex = 1;
    
    if (lines.length > 1) {
      const secondRow = parseRow(lines[1]);
      const isSeparator = secondRow.every(cell => /^[-\s:]+$/.test(cell));
      if (isSeparator) {
        alignments = secondRow.map(cell => {
          const left = cell.startsWith(':');
          const right = cell.endsWith(':');
          if (left && right) return 'center';
          if (right) return 'left';
          if (left) return 'right';
          return '';
        });
        startIndex = 2;
      }
    }
    
    let html = `
      <div style="overflow-x: auto; margin: var(--space-3) 0; border-radius: 12px; border: 1.5px solid var(--border-soft); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); background: var(--bg-card);">
        <table style="width: 100%; border-collapse: collapse; min-width: 400px; text-align: right; font-size: 13px; font-family: inherit;">
          <thead>
            <tr style="background: var(--bg-sunken); border-bottom: 2px solid var(--border-soft);">
    `;
    
    headerRow.forEach((cell, idx) => {
      const align = alignments[idx] || '';
      const alignStyle = align ? `text-align: ${align};` : '';
      html += `<th style="padding: 12px 16px; font-weight: 800; color: var(--text-primary); ${alignStyle}">${cell}</th>`;
    });
    
    html += `
            </tr>
          </thead>
          <tbody>
    `;
    
    for (let i = startIndex; i < lines.length; i++) {
      const row = parseRow(lines[i]);
      const bg = i % 2 === 0 ? 'var(--bg-sunken)' : 'var(--bg-card)';
      const borderBottom = i === lines.length - 1 ? '' : 'border-bottom: 1px solid var(--border-subtle);';
      html += `<tr style="background: ${bg}; ${borderBottom} transition: background 0.2s;">`;
      
      row.forEach((cell, idx) => {
        const align = alignments[idx] || '';
        const alignStyle = align ? `text-align: ${align};` : '';
        html += `<td style="padding: 10px 16px; color: var(--text-secondary); line-height: 1.6; ${alignStyle}">${cell}</td>`;
      });
      
      html += `</tr>`;
    }
    
    html += `
          </tbody>
        </table>
      </div>
    `;
    
    return html;
  }

  function renderMarkdownAndMath(text) {
    if (!text) return '';

    const mathBlocks = [];
    const mathInlines = [];
    const codeBlocks = [];
    const mathPlots = [];
    const vennDiagrams = [];
    const intervalPlots = [];

    let html = text;

    // Protect code blocks first
    html = html.replace(/```([\w-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
      if (lang === 'plot' || lang === 'chart') {
        const placeholder = `MATHPLOTPLACEHOLDER${mathPlots.length}`;
        mathPlots.push(code.trim());
        return placeholder;
      }
      if (lang === 'venn') {
        const placeholder = `VENNDIAGRAMPLACEHOLDER${vennDiagrams.length}`;
        vennDiagrams.push(code.trim());
        return placeholder;
      }
      if (lang === 'interval' || lang === 'intervals') {
        const placeholder = `INTERVALPLOTPLACEHOLDER${intervalPlots.length}`;
        intervalPlots.push(code.trim());
        return placeholder;
      }
      const placeholder = `CODEBLOCKPLACEHOLDER${codeBlocks.length}`;
      codeBlocks.push(`<pre class="code-block" style="background:var(--bg-sunken); border:1px solid var(--border-soft); border-radius:12px; padding:var(--space-3); font-family:var(--font-mono); font-size:var(--text-caption); direction:ltr; text-align:left; overflow-x:auto; margin:var(--space-2) 0; box-shadow:inset 0 1px 3px rgba(0,0,0,0.05);"><code class="language-${lang}">${escapeHtml(code.trim())}</code></pre>`);
      return placeholder;
    });

    // Protect block math: $$ math $$
    html = html.replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (match, math) => {
      const cleanMath = replaceLatexSymbols(math.trim());
      const placeholder = `MATHBLOCKPLACEHOLDER${mathBlocks.length}`;
      mathBlocks.push(`<div class="math-block" style="text-align:center; padding:var(--space-2) var(--space-3); margin:var(--space-2) 0; background:var(--bg-sunken); border:1px solid var(--border-subtle); border-radius:10px; font-style:italic; font-family:var(--font-mono); font-size:15px; direction:ltr; display:block; overflow-x:auto; box-shadow:inset 0 1px 2px rgba(0,0,0,0.02);">${cleanMath}</div>`);
      return placeholder;
    });

    // Protect inline math: $ math $
    html = html.replace(/\$\s*([^$]+?)\s*\$/g, (match, math) => {
      const cleanMath = replaceLatexSymbols(math.trim());
      const placeholder = `MATHINLINEPLACEHOLDER${mathInlines.length}`;
      mathInlines.push(`<span class="math-inline" style="font-family:var(--font-mono); font-style:italic; background:var(--bg-sunken); padding:2px 6px; border-radius:6px; font-weight:700; color:var(--color-primary); font-size:0.95em; direction:ltr; display:inline-block; border:1px solid var(--border-subtle);">${cleanMath}</span>`);
      return placeholder;
    });

    // Escape remaining HTML
    html = escapeHtml(html);

    // Process line-by-line
    const lines = html.split('\n');
    let resultLines = [];
    let inUnorderedList = false;
    let inOrderedList = false;
    let inTable = false;
    let tableLines = [];

    for (let line of lines) {
      const trimmed = line.trim();
      const isTableLine = trimmed.startsWith('|') && trimmed.endsWith('|');

      if (isTableLine) {
        closeLists(resultLines);
        if (!inTable) {
          inTable = true;
          tableLines = [];
        }
        tableLines.push(trimmed);
        continue;
      } else {
        if (inTable) {
          resultLines.push(renderTableHTML(tableLines));
          inTable = false;
          tableLines = [];
        }
      }

      // Check for Horizontal Rule
      if (trimmed === '---') {
        closeLists(resultLines);
        resultLines.push('<hr style="border:0; border-top:1.5px dashed var(--border-subtle); margin:var(--space-3) 0; width:100%;">');
        continue;
      }

      // Check for headings
      const heading3Match = line.match(/^(###|###\s)\s*(.*)$/);
      if (heading3Match) {
        closeLists(resultLines);
        resultLines.push(`<h3 style="font-size:1.1em; font-weight:800; color:var(--text-primary); margin-top:var(--space-3); margin-bottom:var(--space-2); display:block; border-right:3px solid var(--color-primary); padding-right:8px; line-height:1.5;">${heading3Match[2].trim()}</h3>`);
        continue;
      }

      const heading2Match = line.match(/^(##|##\s)\s*(.*)$/);
      if (heading2Match) {
        closeLists(resultLines);
        resultLines.push(`<h2 style="font-size:1.2em; font-weight:800; color:var(--text-primary); margin-top:var(--space-4); margin-bottom:var(--space-2); display:block; border-right:4px solid var(--color-primary); padding-right:10px; line-height:1.5;">${heading2Match[2].trim()}</h2>`);
        continue;
      }

      const heading1Match = line.match(/^(#|#\s)\s*(.*)$/);
      if (heading1Match) {
        closeLists(resultLines);
        resultLines.push(`<h1 style="font-size:1.3em; font-weight:800; color:var(--text-primary); margin-top:var(--space-4); margin-bottom:var(--space-2); display:block; border-right:5px solid var(--color-primary); padding-right:12px; line-height:1.5;">${heading1Match[2].trim()}</h1>`);
        continue;
      }

      // Check for blockquote
      const quoteMatch = line.match(/^>\s*(.*)$/);
      if (quoteMatch) {
        closeLists(resultLines);
        resultLines.push(`<blockquote style="border-right:3px solid var(--color-primary); background:var(--bg-sunken); padding:var(--space-2) var(--space-3); margin:var(--space-2) 0; border-radius:0 8px 8px 0; color:var(--text-secondary); font-style:italic; line-height:1.6;">${quoteMatch[1].trim()}</blockquote>`);
        continue;
      }

      // Check for Unordered List Item
      const ulMatch = line.match(/^[\*\-]\s+(.*)$/);
      if (ulMatch) {
        if (inOrderedList) {
          resultLines.push('</ol>');
          inOrderedList = false;
        }
        if (!inUnorderedList) {
          resultLines.push('<ul style="margin:var(--space-2) 0; padding-right:var(--space-4); list-style-type:disc; display:flex; flex-direction:column; gap:6px;">');
          inUnorderedList = true;
        }
        resultLines.push(`<li style="line-height:1.6; color:var(--text-primary);">${ulMatch[1].trim()}</li>`);
        continue;
      }

      // Check for Ordered List Item
      const olMatch = line.match(/^(\d+)\.\s+(.*)$/);
      if (olMatch) {
        if (inUnorderedList) {
          resultLines.push('</ul>');
          inUnorderedList = false;
        }
        if (!inOrderedList) {
          resultLines.push('<ol style="margin:var(--space-2) 0; padding-right:var(--space-4); list-style-type:decimal; display:flex; flex-direction:column; gap:6px;">');
          inOrderedList = true;
        }
        resultLines.push(`<li style="line-height:1.6; color:var(--text-primary);">${olMatch[2].trim()}</li>`);
        continue;
      }

      // Regular line
      if (trimmed === '') {
        closeLists(resultLines);
        resultLines.push('<div style="height:var(--space-2);"></div>');
      } else {
        closeLists(resultLines);
        resultLines.push(`<p style="line-height:1.7; margin-bottom:var(--space-2); color:var(--text-primary);">${line}</p>`);
      }
    }

    if (inTable) {
      resultLines.push(renderTableHTML(tableLines));
      inTable = false;
      tableLines = [];
    }

    closeLists(resultLines);

    function closeLists(arr) {
      if (inUnorderedList) {
        arr.push('</ul>');
        inUnorderedList = false;
      }
      if (inOrderedList) {
        arr.push('</ol>');
        inOrderedList = false;
      }
    }

    let finalHtml = resultLines.join('\n');

    // Bold formatting
    finalHtml = finalHtml.replace(/\*\*([\s\S]*?)\*\*/g, '<strong style="font-weight:800; color:var(--text-primary);">$1</strong>');
    // Italic formatting
    finalHtml = finalHtml.replace(/\*([\s\S]*?)\*/g, '<em style="font-style:italic;">$1</em>');
    finalHtml = finalHtml.replace(/_([\s\S]*?)_/g, '<em style="font-style:italic;">$1</em>');
    // Inline code formatting
    finalHtml = finalHtml.replace(/`([^`]+)`/g, '<code style="background:var(--bg-sunken); border:1.5px solid var(--border-soft); padding:2px 6px; border-radius:6px; font-family:var(--font-mono); font-size:0.9em; color:var(--color-primary); font-weight:600; direction:ltr; display:inline-block;">$1</code>');

    // Restore protected code blocks, block math, and inline math
    for (let i = 0; i < codeBlocks.length; i++) {
      finalHtml = finalHtml.replace(`CODEBLOCKPLACEHOLDER${i}`, codeBlocks[i]);
    }
    for (let i = 0; i < mathBlocks.length; i++) {
      finalHtml = finalHtml.replace(`MATHBLOCKPLACEHOLDER${i}`, mathBlocks[i]);
    }
    for (let i = 0; i < mathInlines.length; i++) {
      finalHtml = finalHtml.replace(`MATHINLINEPLACEHOLDER${i}`, mathInlines[i]);
    }
    for (let i = 0; i < mathPlots.length; i++) {
      const eqStr = mathPlots[i];
      const plotCardHtml = `
        <div class="interactive-plot-card" data-equation="${escapeHtml(eqStr)}" style="
          background: var(--bg-card);
          border: 1.5px solid var(--border-soft);
          border-radius: var(--radius-card);
          padding: var(--space-3);
          margin: var(--space-3) 0;
          box-shadow: var(--shadow-card);
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          width: 100%;
          box-sizing: border-box;
          direction: rtl;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
            <div style="font-weight: 800; color: var(--color-primary); font-size: var(--text-body); display: flex; align-items: center; gap: 6px;">
              <span class="material-symbols-rounded" style="color: var(--color-primary);">show_chart</span>
              <span>نمودار تعاملی ریاضی</span>
            </div>
            <div class="eq-display" style="font-family: var(--font-mono); direction: ltr; font-weight: 700; color: var(--text-primary); font-size: 14px; background: var(--bg-sunken); padding: 4px 10px; border-radius: 8px; border: 1px solid var(--border-subtle);">
              y = ${escapeHtml(eqStr)}
            </div>
          </div>
          
          <div class="svg-container" style="position: relative; width: 100%; aspect-ratio: 1; max-width: 280px; margin: var(--space-2) auto; background: var(--bg-sunken); border-radius: 12px; border: 1px solid var(--border-subtle); overflow: hidden; touch-action: none;">
            <svg viewBox="-150 -150 300 300" style="width: 100%; height: 100%; display: block;" class="plot-svg">
              <g class="grid-lines" stroke="var(--border-subtle)" stroke-width="0.5" stroke-dasharray="2,3"></g>
              <g class="major-grid-lines" stroke="var(--border-subtle)" stroke-width="1"></g>
              <line x1="-150" y1="0" x2="150" y2="0" stroke="var(--text-secondary)" stroke-width="1.5" />
              <line x1="0" y1="-150" x2="0" y2="150" stroke="var(--text-secondary)" stroke-width="1.5" />
              <polygon points="146,-4 150,0 146,4" fill="var(--text-secondary)" />
              <polygon points="-4,-146 0,-150 4,-146" fill="var(--text-secondary)" />
              <g class="axis-ticks" fill="var(--text-secondary)" font-size="10" font-family="var(--font-mono)" text-anchor="middle" dominant-baseline="middle"></g>
              <g class="plots-paths"></g>
              <g class="plots-points"></g>
              <line class="hover-tracker-x" x1="0" y1="-150" x2="0" y2="150" stroke="var(--color-primary)" stroke-width="1" stroke-dasharray="4,4" style="display: none;" />
              <line class="hover-tracker-y" x1="-150" y1="0" x2="150" y2="0" stroke="var(--color-primary)" stroke-width="1" stroke-dasharray="4,4" style="display: none;" />
              <circle class="hover-dot" r="6" fill="var(--color-primary)" stroke="#FFFFFF" stroke-width="2" style="display: none; filter: drop-shadow(0 0 4px var(--color-primary));" />
            </svg>
            <div class="hover-coords" style="position: absolute; bottom: 8px; right: 8px; background: rgba(0, 0, 0, 0.75); color: #FFFFFF; font-family: var(--font-mono); font-size: 11px; padding: 4px 8px; border-radius: 6px; direction: ltr; pointer-events: none; opacity: 0; transition: opacity 0.15s;">
              (x: 0, y: 0)
            </div>
            <div style="position: absolute; top: 8px; left: 8px; display: flex; flex-direction: column; gap: 4px;">
              <button class="zoom-in-btn" style="width: 28px; height: 28px; border-radius: 6px; border: 1px solid var(--border-subtle); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px;">+</button>
              <button class="zoom-out-btn" style="width: 28px; height: 28px; border-radius: 6px; border: 1px solid var(--border-subtle); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px;">-</button>
            </div>
          </div>
          
          <div class="plot-adjuster-panel" style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px; padding: 0 4px;">
            <div style="display: flex; align-items: center; justify-content: space-between; font-size: var(--text-caption);">
              <span style="color: var(--text-secondary); font-weight: 700;">ضریب درجه دوم (a):</span>
              <div style="display: flex; align-items: center; gap: 8px;">
                <button class="adjust-btn coeff-a-dn-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">-</button>
                <span class="coeff-a-value" style="font-family: var(--font-mono); font-weight: 800; color: var(--color-primary); min-width: 32px; text-align: center;">0</span>
                <button class="adjust-btn coeff-a-up-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">+</button>
              </div>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; font-size: var(--text-caption);">
              <span style="color: var(--text-secondary); font-weight: 700;">ضریب درجه اول (b):</span>
              <div style="display: flex; align-items: center; gap: 8px;">
                <button class="adjust-btn slope-dn-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">-</button>
                <span class="slope-value" style="font-family: var(--font-mono); font-weight: 800; color: var(--color-primary); min-width: 32px; text-align: center;">1</span>
                <button class="adjust-btn slope-up-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">+</button>
              </div>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; font-size: var(--text-caption);">
              <span style="color: var(--text-secondary); font-weight: 700;">عدد ثابت (c):</span>
              <div style="display: flex; align-items: center; gap: 8px;">
                <button class="adjust-btn intercept-dn-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">-</button>
                <span class="intercept-value" style="font-family: var(--font-mono); font-weight: 800; color: var(--color-primary); min-width: 32px; text-align: center;">1</span>
                <button class="adjust-btn intercept-up-btn" style="width: 28px; height: 28px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 14px; transition: background 0.2s;">+</button>
              </div>
            </div>
          </div>
        </div>
      `;
      finalHtml = finalHtml.replace(`MATHPLOTPLACEHOLDER${i}`, plotCardHtml);
    }

    for (let i = 0; i < vennDiagrams.length; i++) {
      const specStr = vennDiagrams[i];
      const spec = parseVennSpec(specStr);
      const isFourSets = (spec.label_D && spec.label_D.trim() !== '') || spec.elements_D.length > 0;
      const isThreeSets = !isFourSets && ((spec.label_C && spec.label_C.trim() !== '') || spec.elements_C.length > 0);
      
      let svgHtml = '';
      let buttonsHtml = '';

      let cxA, cyA, rA, cxB, cyB, rB, cxC, cyC, rC, cxD, cyD, rD;

      if (isFourSets) {
        if (spec.layout === 'disjoint') {
          cxA = 70; cyA = 75; rA = 32;
          cxB = 150; cyB = 75; rB = 32;
          cxC = 230; cyC = 75; rC = 32;
          cxD = 150; cyD = 145; rD = 32;
        } else if (spec.layout === 'subset') {
          cxA = 150; cyA = 110; rA = 90;
          cxB = 150; cyB = 110; rB = 65;
          cxC = 150; cyC = 110; rC = 42;
          cxD = 150; cyD = 110; rD = 20;
        } else { // overlapping
          cxA = 115; cyA = 85; rA = 48;
          cxB = 185; cyB = 85; rB = 48;
          cxC = 115; cyC = 145; rC = 48;
          cxD = 185; cyD = 145; rD = 48;
        }
      } else if (isThreeSets) {
        if (spec.layout === 'disjoint') {
          cxA = 65; cyA = 110; rA = 35;
          cxB = 150; cyB = 110; rB = 35;
          cxC = 235; cyC = 110; rC = 35;
        } else if (spec.layout === 'subset') {
          cxA = 150; cyA = 110; rA = 80;
          cxB = 150; cyB = 110; rB = 52;
          cxC = 150; cyC = 110; rC = 25;
        } else { // overlapping
          cxA = 115; cyA = 85; rA = 50;
          cxB = 185; cyB = 85; rB = 50;
          cxC = 150; cyC = 145; rC = 50;
        }
      } else { // Two sets
        if (spec.layout === 'disjoint') {
          cxA = 85; cyA = 100; rA = 40;
          cxB = 215; cyB = 100; rB = 40;
        } else if (spec.layout === 'subset') {
          cxA = 150; cyA = 100; rA = 65;
          cxB = 150; cyB = 100; rB = 32;
        } else { // overlapping
          cxA = 115; cyA = 100; rA = 55;
          cxB = 185; cyB = 100; rB = 55;
        }
      }

      if (isFourSets) {
        svgHtml = `
          <svg viewBox="0 0 300 220" style="width: 100%; height: 100%; display: block;" class="venn-svg">
            <defs>
              <clipPath id="clip-4-A-${i}"><circle cx="${cxA}" cy="${cyA}" r="${rA}" /></clipPath>
              <clipPath id="clip-4-B-${i}"><circle cx="${cxB}" cy="${cyB}" r="${rB}" /></clipPath>
              <clipPath id="clip-4-C-${i}"><circle cx="${cxC}" cy="${cyC}" r="${rC}" /></clipPath>
              <clipPath id="clip-4-D-${i}"><circle cx="${cxD}" cy="${cyD}" r="${rD}" /></clipPath>
              <clipPath id="clip-4-not-A-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxA},${cyA} m -${rA},0 a ${rA},${rA} 0 1,0 ${2*rA},0 a ${rA},${rA} 0 1,0 -${2*rA},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-4-not-B-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxB},${cyB} m -${rB},0 a ${rB},${rB} 0 1,0 ${2*rB},0 a ${rB},${rB} 0 1,0 -${2*rB},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-4-not-C-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxC},${cyC} m -${rC},0 a ${rC},${rC} 0 1,0 ${2*rC},0 a ${rC},${rC} 0 1,0 -${2*rC},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-4-not-D-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxD},${cyD} m -${rD},0 a ${rD},${rD} 0 1,0 ${2*rD},0 a ${rD},${rD} 0 1,0 -${2*rD},0" fill-rule="evenodd" /></clipPath>
            </defs>

            <!-- Region backgrounds -->
            <g clip-path="url(#clip-4-not-A-${i})">
              <g clip-path="url(#clip-4-not-B-${i})">
                <g clip-path="url(#clip-4-not-C-${i})">
                  <g clip-path="url(#clip-4-not-D-${i})">
                    <rect class="venn-region U-rect" data-region="U_only" x="15" y="15" width="270" height="190" fill="transparent" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                  </g>
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-not-B-${i})"><g clip-path="url(#clip-4-not-C-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region A-path" data-region="A_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-C-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region B-path" data-region="B_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-B-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region C-path" data-region="C_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-B-${i})"><g clip-path="url(#clip-4-not-C-${i})">
              <rect class="venn-region D-path" data-region="D_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-not-C-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region AB-path" data-region="AB_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-not-B-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region AC-path" data-region="AC_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-B-${i})"><g clip-path="url(#clip-4-not-C-${i})">
              <rect class="venn-region AD-path" data-region="AD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region BC-path" data-region="BC_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-C-${i})">
              <rect class="venn-region BD-path" data-region="BD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-A-${i})"><g clip-path="url(#clip-4-not-B-${i})">
              <rect class="venn-region CD-path" data-region="CD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-not-D-${i})">
              <rect class="venn-region ABC_only-path" data-region="ABC_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-C-${i})">
              <rect class="venn-region ABD_only-path" data-region="ABD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-B-${i})">
              <rect class="venn-region ACD_only-path" data-region="ACD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-D-${i})"><g clip-path="url(#clip-4-not-A-${i})">
              <rect class="venn-region BCD_only-path" data-region="BCD_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <g clip-path="url(#clip-4-A-${i})"><g clip-path="url(#clip-4-B-${i})"><g clip-path="url(#clip-4-C-${i})"><g clip-path="url(#clip-4-D-${i})">
              <rect class="venn-region ABCD-path" data-region="ABCD" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
            </g></g></g></g>

            <!-- Outlines -->
            <circle cx="${cxA}" cy="${cyA}" r="${rA}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxB}" cy="${cyB}" r="${rB}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxC}" cy="${cyC}" r="${rC}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxD}" cy="${cyD}" r="${rD}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <rect x="15" y="15" width="270" height="190" stroke="var(--color-danger)" stroke-width="1.5" fill="none" style="pointer-events: none;" />

            <!-- Labels -->
            <text x="25" y="33" font-size="12" fill="var(--color-danger)" font-weight="800" text-anchor="start">U</text>
            <text x="${cxA - 15}" y="${cyA - rA - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-A-text">${escapeHtml(spec.label_A)}</text>
            <text x="${cxB + 15}" y="${cyB - rB - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-B-text">${escapeHtml(spec.label_B)}</text>
            <text x="${cxC - 15}" y="${cyC + rC + 14}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-C-text">${escapeHtml(spec.label_C || 'C')}</text>
            <text x="${cxD + 15}" y="${cyD + rD + 14}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-D-text">${escapeHtml(spec.label_D || 'D')}</text>

            <g class="elements-A-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-B-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-C-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-D-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-AB-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-AC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-AD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-BC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-BD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-CD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-ABC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-ABD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-ACD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-BCD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-ABCD-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-U-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
          </svg>
        `;

        buttonsHtml = `
          <button class="venn-op-btn" data-op="A_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A - (B ∪ C ∪ D)</button>
          <button class="venn-op-btn" data-op="B_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">B - (A ∪ C ∪ D)</button>
          <button class="venn-op-btn" data-op="C_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">C - (A ∪ B ∪ D)</button>
          <button class="venn-op-btn" data-op="D_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">D - (A ∪ B ∪ C)</button>
          <button class="venn-op-btn" data-op="intersection_abcd" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∩ B ∩ C ∩ D</button>
          <button class="venn-op-btn" data-op="union_abcd" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∪ B ∪ C ∪ D</button>
          <button class="venn-op-btn" data-op="A_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه A</button>
          <button class="venn-op-btn" data-op="B_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه B</button>
          <button class="venn-op-btn" data-op="C_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه C</button>
          <button class="venn-op-btn" data-op="D_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه D</button>
          <button class="venn-op-btn" data-op="U_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">(A ∪ B ∪ C ∪ D)'</button>
          <button class="venn-op-btn" data-op="clear" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--color-danger); background: var(--color-danger-soft); color: var(--color-danger); cursor: pointer; font-weight: 700; transition: all 0.2s;">پاک کردن</button>
        `;
      } else if (isThreeSets) {
        svgHtml = `
          <svg viewBox="0 0 300 220" style="width: 100%; height: 100%; display: block;" class="venn-svg">
            <defs>
              <clipPath id="clip-3-A-${i}"><circle cx="${cxA}" cy="${cyA}" r="${rA}" /></clipPath>
              <clipPath id="clip-3-B-${i}"><circle cx="${cxB}" cy="${cyB}" r="${rB}" /></clipPath>
              <clipPath id="clip-3-C-${i}"><circle cx="${cxC}" cy="${cyC}" r="${rC}" /></clipPath>
              <clipPath id="clip-3-not-A-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxA},${cyA} m -${rA},0 a ${rA},${rA} 0 1,0 ${2*rA},0 a ${rA},${rA} 0 1,0 -${2*rA},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-3-not-B-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxB},${cyB} m -${rB},0 a ${rB},${rB} 0 1,0 ${2*rB},0 a ${rB},${rB} 0 1,0 -${2*rB},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-3-not-C-${i}"><path d="M 0,0 H 300 V 220 H 0 Z M ${cxC},${cyC} m -${rC},0 a ${rC},${rC} 0 1,0 ${2*rC},0 a ${rC},${rC} 0 1,0 -${2*rC},0" fill-rule="evenodd" /></clipPath>
            </defs>

            <!-- Region backgrounds -->
            <g clip-path="url(#clip-3-not-A-${i})">
              <g clip-path="url(#clip-3-not-B-${i})">
                <g clip-path="url(#clip-3-not-C-${i})">
                  <rect class="venn-region U-rect" data-region="U_only" x="15" y="15" width="270" height="190" fill="transparent" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-A-${i})">
              <g clip-path="url(#clip-3-not-B-${i})">
                <g clip-path="url(#clip-3-not-C-${i})">
                  <rect class="venn-region A-path" data-region="A_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-B-${i})">
              <g clip-path="url(#clip-3-not-A-${i})">
                <g clip-path="url(#clip-3-not-C-${i})">
                  <rect class="venn-region B-path" data-region="B_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-C-${i})">
              <g clip-path="url(#clip-3-not-A-${i})">
                <g clip-path="url(#clip-3-not-B-${i})">
                  <rect class="venn-region C-path" data-region="C_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-A-${i})">
              <g clip-path="url(#clip-3-B-${i})">
                <g clip-path="url(#clip-3-not-C-${i})">
                  <rect class="venn-region AB-path" data-region="AB_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-A-${i})">
              <g clip-path="url(#clip-3-C-${i})">
                <g clip-path="url(#clip-3-not-B-${i})">
                  <rect class="venn-region AC-path" data-region="AC_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-B-${i})">
              <g clip-path="url(#clip-3-C-${i})">
                <g clip-path="url(#clip-3-not-A-${i})">
                  <rect class="venn-region BC-path" data-region="BC_only" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <g clip-path="url(#clip-3-A-${i})">
              <g clip-path="url(#clip-3-B-${i})">
                <g clip-path="url(#clip-3-C-${i})">
                  <rect class="venn-region ABC-path" data-region="ABC" x="0" y="0" width="300" height="220" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
                </g>
              </g>
            </g>

            <!-- Outlines -->
            <circle cx="${cxA}" cy="${cyA}" r="${rA}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxB}" cy="${cyB}" r="${rB}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxC}" cy="${cyC}" r="${rC}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <rect x="15" y="15" width="270" height="190" stroke="var(--color-danger)" stroke-width="1.5" fill="none" style="pointer-events: none;" />

            <!-- Labels -->
            <text x="25" y="33" font-size="12" fill="var(--color-danger)" font-weight="800" text-anchor="start">U</text>
            <text x="${cxA - 15}" y="${cyA - rA - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-A-text">${escapeHtml(spec.label_A)}</text>
            <text x="${cxB + 15}" y="${cyB - rB - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-B-text">${escapeHtml(spec.label_B)}</text>
            <text x="${cxC}" y="${cyC + rC + 14}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-C-text">${escapeHtml(spec.label_C || 'C')}</text>

            <!-- Elements groups -->
            <g class="elements-A-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-B-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-C-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-AB-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-AC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-BC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-ABC-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-U-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
          </svg>
        `;

        buttonsHtml = `
          <button class="venn-op-btn" data-op="A_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A - (B ∪ C)</button>
          <button class="venn-op-btn" data-op="B_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">B - (A ∪ C)</button>
          <button class="venn-op-btn" data-op="C_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">C - (A ∪ B)</button>
          <button class="venn-op-btn" data-op="intersection_abc" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∩ B ∩ C</button>
          <button class="venn-op-btn" data-op="union_abc" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∪ B ∪ C</button>
          <button class="venn-op-btn" data-op="A_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه A</button>
          <button class="venn-op-btn" data-op="B_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه B</button>
          <button class="venn-op-btn" data-op="C_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه C</button>
          <button class="venn-op-btn" data-op="U_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">(A ∪ B ∪ C)'</button>
          <button class="venn-op-btn" data-op="clear" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--color-danger); background: var(--color-danger-soft); color: var(--color-danger); cursor: pointer; font-weight: 700; transition: all 0.2s;">پاک کردن</button>
        `;
      } else {
        svgHtml = `
          <svg viewBox="0 0 300 200" style="width: 100%; height: 100%; display: block;" class="venn-svg">
            <defs>
              <clipPath id="clip-2-A-${i}"><circle cx="${cxA}" cy="${cyA}" r="${rA}" /></clipPath>
              <clipPath id="clip-2-B-${i}"><circle cx="${cxB}" cy="${cyB}" r="${rB}" /></clipPath>
              <clipPath id="clip-2-not-A-${i}"><path d="M 0,0 H 300 V 200 H 0 Z M ${cxA},${cyA} m -${rA},0 a ${rA},${rA} 0 1,0 ${2*rA},0 a ${rA},${rA} 0 1,0 -${2*rA},0" fill-rule="evenodd" /></clipPath>
              <clipPath id="clip-2-not-B-${i}"><path d="M 0,0 H 300 V 200 H 0 Z M ${cxB},${cyB} m -${rB},0 a ${rB},${rB} 0 1,0 ${2*rB},0 a ${rB},${rB} 0 1,0 -${2*rB},0" fill-rule="evenodd" /></clipPath>
            </defs>

            <!-- Region backgrounds -->
            <g clip-path="url(#clip-2-not-A-${i})">
              <g clip-path="url(#clip-2-not-B-${i})">
                <rect class="venn-region U-rect" data-region="U_only" x="15" y="15" width="270" height="170" fill="transparent" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
              </g>
            </g>

            <g clip-path="url(#clip-2-A-${i})">
              <g clip-path="url(#clip-2-not-B-${i})">
                <rect class="venn-region A-path" data-region="A_only" x="0" y="0" width="300" height="200" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
              </g>
            </g>

            <g clip-path="url(#clip-2-B-${i})">
              <g clip-path="url(#clip-2-not-A-${i})">
                <rect class="venn-region B-path" data-region="B_only" x="0" y="0" width="300" height="200" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
              </g>
            </g>

            <g clip-path="url(#clip-2-A-${i})">
              <g clip-path="url(#clip-2-B-${i})">
                <rect class="venn-region intersection-path" data-region="intersection" x="0" y="0" width="300" height="200" fill="var(--bg-sunken)" style="cursor: pointer; transition: fill 0.2s; pointer-events: all;" />
              </g>
            </g>

            <!-- Outlines -->
            <circle cx="${cxA}" cy="${cyA}" r="${rA}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <circle cx="${cxB}" cy="${cyB}" r="${rB}" stroke="var(--color-primary)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            <rect x="15" y="15" width="270" height="170" stroke="var(--color-danger)" stroke-width="1.5" fill="none" style="pointer-events: none;" />
            
            <!-- Labels -->
            <text x="25" y="33" font-size="12" fill="var(--color-danger)" font-weight="800" text-anchor="start">U</text>
            <text x="${cxA - 15}" y="${cyA - rA - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-A-text">${escapeHtml(spec.label_A)}</text>
            <text x="${cxB + 15}" y="${cyB - rB - 4}" font-size="11" fill="var(--text-primary)" font-weight="700" text-anchor="middle" class="label-B-text">${escapeHtml(spec.label_B)}</text>
            
            <g class="elements-A-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-B-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-intersection-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
            <g class="elements-U-group" fill="var(--text-secondary)" font-size="10" font-weight="700" text-anchor="middle" style="pointer-events: none;"></g>
          </svg>
        `;

        buttonsHtml = `
          <button class="venn-op-btn" data-op="A_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A - B</button>
          <button class="venn-op-btn" data-op="B_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">B - A</button>
          <button class="venn-op-btn" data-op="intersection" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∩ B</button>
          <button class="venn-op-btn" data-op="union" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">A ∪ B</button>
          <button class="venn-op-btn" data-op="U_only" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">(A ∪ B)'</button>
          <button class="venn-op-btn" data-op="A_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه A</button>
          <button class="venn-op-btn" data-op="B_all" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--border-soft); background: var(--bg-card); color: var(--text-primary); cursor: pointer; font-weight: 700; transition: all 0.2s;">مجموعه B</button>
          <button class="venn-op-btn" data-op="clear" style="padding: 4px; font-size: 10px; border-radius: 8px; border: 1.5px solid var(--color-danger); background: var(--color-danger-soft); color: var(--color-danger); cursor: pointer; font-weight: 700; transition: all 0.2s;">پاک کردن</button>
        `;
      }

      const vennCardHtml = `
        <div class="interactive-venn-card" data-spec="${escapeHtml(specStr)}" style="
          background: var(--bg-card);
          border: 1.5px solid var(--border-soft);
          border-radius: var(--radius-card);
          padding: var(--space-3);
          margin: var(--space-3) 0;
          box-shadow: var(--shadow-card);
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          width: 100%;
          box-sizing: border-box;
          direction: rtl;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
            <div style="font-weight: 800; color: var(--color-primary); font-size: var(--text-body); display: flex; align-items: center; gap: 6px;">
              <span class="material-symbols-rounded" style="color: var(--color-primary);">groups</span>
              <span>${escapeHtml(spec.title)}</span>
            </div>
          </div>
          
          <div class="svg-container" style="position: relative; width: 100%; aspect-ratio: 3/2; max-width: 320px; margin: var(--space-2) auto; background: var(--bg-sunken); border-radius: 12px; border: 1px solid var(--border-subtle); overflow: hidden; touch-action: none;">
            ${svgHtml}
            <div class="hover-info" style="position: absolute; bottom: 8px; right: 8px; left: 8px; background: rgba(0, 0, 0, 0.75); color: #FFFFFF; font-size: 11px; padding: 4px 8px; border-radius: 6px; text-align: center; pointer-events: none; opacity: 0; transition: opacity 0.15s; font-weight: 700;">
              -
            </div>
          </div>
          
          <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px; border-top: 1px dashed var(--border-soft); padding-top: 8px;">
            <div style="font-size: 11px; color: var(--text-secondary); font-weight: 700; display: flex; align-items: center; justify-content: space-between;">
              <span>عملیات روی مجموعه‌ها (لمس کنید):</span>
            </div>
            <div class="buttons-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;">
              ${buttonsHtml}
            </div>
            <div class="result-display" style="background: var(--bg-sunken); padding: 8px; border-radius: 8px; border: 1px solid var(--border-subtle); display: none; flex-direction: column; gap: 4px;">
              <div style="font-weight: 800; font-size: 11px; color: var(--color-primary);" class="result-title">-</div>
              <div style="font-size: 10px; color: var(--text-secondary); line-height: 1.5;" class="result-desc">-</div>
              <div style="font-family: var(--font-mono); font-size: 11px; color: var(--text-primary); font-weight: 700; margin-top: 2px;" class="result-set">-</div>
            </div>
          </div>
        </div>
      `;
      finalHtml = finalHtml.replace(`VENNDIAGRAMPLACEHOLDER${i}`, vennCardHtml);
    }

    for (let i = 0; i < intervalPlots.length; i++) {
      const specStr = intervalPlots[i];
      const spec = parseIntervalSpec(specStr);
      const intervalCardHtml = `
        <div class="interactive-interval-card" data-spec="${escapeHtml(specStr)}" style="
          background: var(--bg-card);
          border: 1.5px solid var(--border-soft);
          border-radius: var(--radius-card);
          padding: var(--space-3);
          margin: var(--space-3) 0;
          box-shadow: var(--shadow-card);
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          width: 100%;
          box-sizing: border-box;
          direction: rtl;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
            <div style="font-weight: 800; color: var(--color-primary); font-size: var(--text-body); display: flex; align-items: center; gap: 6px;">
              <span class="material-symbols-rounded" style="color: var(--color-primary);">timeline</span>
              <span>${escapeHtml(spec.title)}</span>
            </div>
          </div>
          
          <div class="svg-container" style="position: relative; width: 100%; height: 160px; margin: var(--space-2) auto; background: var(--bg-sunken); border-radius: 12px; border: 1px solid var(--border-subtle); overflow: hidden; touch-action: none;">
            <svg viewBox="0 0 350 160" style="width: 100%; height: 100%; display: block;" class="interval-svg">
              <!-- SVG elements drawn dynamically in initIntervalPlots -->
            </svg>
            <div class="interval-hover-info" style="position: absolute; bottom: 8px; right: 8px; left: 8px; background: rgba(0, 0, 0, 0.75); color: #FFFFFF; font-size: 11px; padding: 4px 8px; border-radius: 6px; text-align: center; pointer-events: none; opacity: 0; transition: opacity 0.15s; font-weight: 700;">
              -
            </div>
          </div>
          
          <!-- Action panel -->
          <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px; border-top: 1px dashed var(--border-soft); padding-top: 8px;">
            <div style="font-size: 11px; color: var(--text-secondary); font-weight: 700;">عملیات روی بازه‌ها (لمس کنید):</div>
            <div class="interval-buttons" style="display: flex; flex-wrap: wrap; gap: 6px;">
              <!-- Dynamic buttons -->
            </div>
            <div class="interval-result-display" style="background: var(--bg-sunken); padding: 8px; border-radius: 8px; border: 1px solid var(--border-subtle); display: none; flex-direction: column; gap: 4px;">
              <div style="font-weight: 800; font-size: 11px; color: var(--color-primary);" class="result-title">-</div>
              <div style="font-family: var(--font-mono); font-size: 11px; color: var(--text-primary); font-weight: 700;" class="result-set">-</div>
              <div style="font-size: 10px; color: var(--text-secondary); line-height: 1.5;" class="result-desc">-</div>
            </div>
          </div>
        </div>
      `;
      finalHtml = finalHtml.replace(`INTERVALPLOTPLACEHOLDER${i}`, intervalCardHtml);
    }

    finalHtml = renderFractionsInText(finalHtml);

    return finalHtml;
  }

  function renderMessage(sender, text, attachments = null) {
    let suggestedCards = null;

    const regex = /\[FLASHCARDS_JSON\]([\s\S]*?)\[\/FLASHCARDS_JSON\]/;
    const match = text.match(regex);
    let cleanText = text;

    if (match) {
      cleanText = text.replace(regex, '').trim();
      try {
        suggestedCards = JSON.parse(match[1].trim());
      } catch (e) {
        console.error('Failed to parse suggested flashcards JSON:', e);
      }
    }

    const bubble = document.createElement('div');
    
    if (sender === 'user') {
      bubble.style.cssText = 'align-self:flex-end; background:var(--color-primary); color:#FFFFFF; padding:var(--space-3) var(--space-4); border-radius:16px 16px 4px 16px; max-width:80%; line-height:1.6; font-size:var(--text-body); font-weight:600; box-shadow:0 2px 4px rgba(61, 107, 255, 0.15); word-break: break-word; display:flex; flex-direction:column; gap:var(--space-2);';
      
      if (attachments && Array.isArray(attachments) && attachments.length > 0) {
        const attContainer = document.createElement('div');
        attContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2); margin-bottom:var(--space-2);';
        
        attachments.forEach((att) => {
          const attRow = document.createElement('div');
          attRow.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); background:rgba(255, 255, 255, 0.15); padding:var(--space-2); border-radius:12px; font-size:11px; max-width:100%; box-sizing:border-box; overflow:hidden;';
          
          if (att.mimeType.startsWith('image/')) {
            const previewImg = document.createElement('img');
            previewImg.src = att.dataUrl || `data:${att.mimeType};base64,${att.data}`;
            previewImg.style.cssText = 'width:44px; height:44px; border-radius:8px; object-fit:cover; border:1px solid rgba(255,255,255,0.3); flex-shrink:0; cursor:pointer; transition: transform 0.2s;';
            previewImg.addEventListener('mouseenter', () => {
              previewImg.style.transform = 'scale(1.05)';
            });
            previewImg.addEventListener('mouseleave', () => {
              previewImg.style.transform = 'scale(1)';
            });
            
            previewImg.addEventListener('click', (e) => {
              e.stopPropagation();
              const fullOverlay = document.createElement('div');
              fullOverlay.className = 'overlay';
              fullOverlay.style.zIndex = '3000';
              fullOverlay.style.background = 'rgba(0,0,0,0.85)';
              fullOverlay.innerHTML = `
                <div style="position:relative; max-width:90%; max-height:90%; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                  <img src="${previewImg.src}" style="max-width:100%; max-height:100%; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.5);">
                  <button class="material-symbols-rounded" style="position:absolute; top:-40px; right:0; background:transparent; border:none; color:white; font-size:32px; cursor:pointer;">close</button>
                </div>
              `;
              fullOverlay.querySelector('button').addEventListener('click', () => fullOverlay.remove());
              fullOverlay.addEventListener('click', () => fullOverlay.remove());
              document.body.appendChild(fullOverlay);
            });

            const fileMeta = document.createElement('div');
            fileMeta.style.cssText = 'display:flex; flex-direction:column; text-align:right; flex-grow:1; min-width:0;';
            const nameSpan = document.createElement('span');
            nameSpan.style.cssText = 'font-weight:700; color:#ffffff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; direction:ltr; text-align:right;';
            nameSpan.textContent = att.name;
            const sizeSpan = document.createElement('span');
            sizeSpan.style.cssText = 'color:rgba(255,255,255,0.7); font-size:10px;';
            sizeSpan.textContent = formatBytes(att.size);
            fileMeta.append(nameSpan, sizeSpan);

            attRow.append(previewImg, fileMeta);
          } else {
            const icon = document.createElement('span');
            icon.className = 'material-symbols-rounded';
            icon.style.cssText = 'font-size:28px; color:#ffffff; flex-shrink:0;';
            if (att.mimeType === 'application/pdf') {
              icon.textContent = 'picture_as_pdf';
            } else if (att.mimeType.startsWith('audio/')) {
              icon.textContent = 'audio_file';
            } else {
              icon.textContent = 'description';
            }

            const fileMeta = document.createElement('div');
            fileMeta.style.cssText = 'display:flex; flex-direction:column; text-align:right; flex-grow:1; min-width:0;';
            const nameSpan = document.createElement('span');
            nameSpan.style.cssText = 'font-weight:700; color:#ffffff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; direction:ltr; text-align:right;';
            nameSpan.textContent = att.name;
            const sizeSpan = document.createElement('span');
            sizeSpan.style.cssText = 'color:rgba(255,255,255,0.7); font-size:10px;';
            sizeSpan.textContent = formatBytes(att.size);
            fileMeta.append(nameSpan, sizeSpan);

            attRow.append(icon, fileMeta);
          }
          attContainer.appendChild(attRow);
        });
        bubble.appendChild(attContainer);
      }

      if (cleanText) {
        const textSpan = document.createElement('span');
        textSpan.textContent = cleanText;
        bubble.appendChild(textSpan);
      }
    } else if (sender === 'system_error') {
      bubble.style.cssText = 'align-self:center; background:var(--color-danger-soft); border:1px solid var(--color-danger); color:var(--color-danger); padding:var(--space-3) var(--space-4); border-radius:12px; max-width:90%; font-size:var(--text-caption); text-align:center; font-weight:700;';
      bubble.textContent = cleanText;
    } else {
      bubble.style.cssText = 'align-self:flex-start; background:var(--bg-card); border:1px solid var(--border-subtle); padding:var(--space-3) var(--space-4); border-radius:16px 16px 16px 4px; max-width:80%; line-height:1.7; font-size:var(--text-body); color:var(--text-primary); box-shadow:var(--shadow-card); word-break: break-word; min-width:0;';
      
      const textNode = document.createElement('div');
      textNode.style.cssText = 'word-break:break-word; overflow-wrap:break-word; width:100%;';
      textNode.innerHTML = renderMarkdownAndMath(cleanText);
      bubble.appendChild(textNode);

      if (suggestedCards && Array.isArray(suggestedCards) && suggestedCards.length > 0) {
        const cardsWrap = document.createElement('div');
        cardsWrap.style.cssText = 'margin-top:var(--space-3); border-top:1.5px dashed var(--border-subtle); padding-top:var(--space-3); display:flex; flex-direction:column; gap:var(--space-2); width:100%; box-sizing:border-box; min-width:0;';
        
        const title = document.createElement('div');
        title.style.cssText = 'font-size:11px; font-weight:800; color:var(--color-primary); display:flex; align-items:center; gap:4px;';
        title.innerHTML = '<span class="material-symbols-rounded" style="font-size:16px;">style</span> فلش‌کارت‌های پیشنهادی هوش مصنوعی:';
        cardsWrap.appendChild(title);

        suggestedCards.forEach((c) => {
          if (!c.front || !c.back) return;
          const cardBox = document.createElement('div');
          cardBox.style.cssText = 'background:rgba(61, 107, 255, 0.04); border:1px solid var(--color-primary-soft); border-radius:var(--radius-input); padding:var(--space-2); display:flex; justify-content:space-between; align-items:center; gap:var(--space-2); min-width:0;';
          
          const cardContent = document.createElement('div');
          cardContent.style.cssText = 'display:flex; flex-direction:column; gap:2px; text-align:right; flex-grow:1; font-size:11px; min-width:0; word-break:break-word; overflow-wrap:break-word;';
          
          const qText = document.createElement('div');
          qText.style.cssText = 'font-weight:700; color:var(--text-primary); word-break:break-word; overflow-wrap:break-word;';
          qText.innerHTML = `روی کارت: ${renderFractionsInText(escapeHtml(c.front))}`;
          
          const aText = document.createElement('div');
          aText.style.cssText = 'color:var(--text-secondary); word-break:break-word; overflow-wrap:break-word;';
          aText.innerHTML = `پشت کارت: ${renderFractionsInText(escapeHtml(c.back))}`;
          
          cardContent.append(qText, aText);

          const addBtn = createButton({
            label: 'افزودن',
            icon: 'add_circle',
            variant: 'secondary',
            onClick: async () => {
              if (currentCategoryId === 'general') {
                openDialog({
                  title: 'موضوع مشخص نیست!',
                  body: 'برای افزودن فلش‌کارت به کتابخانه، ابتدا باید از نوار بالای صفحه یک موضوع مطالعه (دسته) انتخاب کنید.',
                  actions: [{ label: 'تایید', variant: 'primary' }]
                });
                return;
              }
              
              const flashcard = createFlashcardModel({
                categoryId: currentCategoryId,
                frontContent: [{ type: 'text', value: c.front }],
                backContent: [{ type: 'text', value: c.back }],
                source: 'ai',
                aiGenerated: true
              });
              await flashcardRepository.create(flashcard);

              const categoryCards = await flashcardRepository.getByIndex('categoryId', currentCategoryId);
              const activeCount = categoryCards.filter((card) => !card.deleted).length;
              await categoryRepository.update(currentCategoryId, { totalCards: activeCount });

              // addBtn's children are [icon span, label span] — only the
              // label should change; overwriting the icon span's textContent
              // replaced the "add_circle" ligature with raw Persian text,
              // which the icon font rendered as broken, oversized glyphs.
              addBtn.disabled = true;
              addBtn.firstChild.textContent = 'check_circle';
              addBtn.lastChild.textContent = 'افزوده شد';
              addBtn.style.cssText += '; background:var(--color-success-soft); border-color:var(--color-success); color:var(--color-success); cursor:default; opacity:1;';
            }
          });
          addBtn.style.cssText += '; border-radius: 12px; font-size: 10px; height: 26px; padding: 2px 8px; flex-shrink: 0;';
          
          cardBox.append(cardContent, addBtn);
          cardsWrap.appendChild(cardBox);
        });

        bubble.appendChild(cardsWrap);
      }
    }

    chatList.appendChild(bubble);
    initInteractivePlots(bubble);
    initVennDiagrams(bubble);
    initIntervalPlots(bubble);
  }
}

export async function renderStats(container) {
  // Show standard skeleton while fetching stats data
  container.innerHTML = '';
  const skeleton = createSkeletonList(3);
  container.appendChild(skeleton);

  const sessions = await studySessionRepository.getAll();
  const logs = await reviewHistoryRepository.getAll();
  const streak = await calculateStreak();

  container.innerHTML = '';

  if (sessions.length === 0) {
    container.appendChild(
      createEmptyState({
        icon: 'insights',
        title: 'هنوز آماری ثبت نشده',
        desc: 'زمان مطالعه، تعداد مرور، دقت پاسخ‌ها و روند پیشرفت شما بعد از اولین جلسه مرور در این بخش نمایش داده می‌شود.',
        action: createButton({
          label: 'شروع اولین مرور',
          icon: 'play_arrow',
          onClick: () => router.navigate('home'),
        })
      })
    );
    return;
  }

  // Calculate stats values
  const totalSessions = sessions.length;
  const totalReviews = sessions.reduce((acc, s) => acc + (s.cardsReviewed || 0), 0);

  // "دقت پاسخ‌دهی" (answer accuracy) only makes sense for sessions where the
  // user actually answered right/wrong questions — practice ("تمرین") and
  // exam ("آزمون") sessions. Plain FSRS review sessions (study tab) count a
  // card as "correct" whenever the user didn't tap "دوباره", which isn't a
  // real right/wrong answer, so they're excluded from this percentage.
  const scoredSessions = sessions.filter((s) => s.isPracticeSession || s.isExamSession);
  const totalScoredQuestions = scoredSessions.reduce((acc, s) => acc + (s.cardsReviewed || 0), 0);
  const totalCorrect = scoredSessions.reduce((acc, s) => acc + (s.correctAnswers || 0), 0);
  const globalAccuracy = totalScoredQuestions > 0 ? Math.round((totalCorrect / totalScoredQuestions) * 100) : null;
  
  const totalTimeSec = sessions.reduce((acc, s) => acc + (s.duration || 0), 0);
  const totalTimeMin = Math.round(totalTimeSec / 60);

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%; max-width:var(--max-content-w); margin:0 auto;';
  container.appendChild(wrap);

  // Stats Grid Panel
  const statsGrid = document.createElement('div');
  statsGrid.style.cssText = 'display:grid; grid-template-columns:repeat(2, 1fr); gap:var(--space-2);';
  wrap.appendChild(statsGrid);

  const statCards = [
    { label: 'کل دفعات مرور', val: totalReviews.toLocaleString('fa-IR'), icon: 'style', color: 'var(--color-primary)' },
    { label: 'دقت پاسخ‌دهی (تمرین و آزمون)', val: globalAccuracy === null ? '—' : `${globalAccuracy.toLocaleString('fa-IR')}%`, icon: 'verified', color: 'var(--color-success)' },
    { label: 'زمان کل مطالعه', val: `${totalTimeMin.toLocaleString('fa-IR')} دقیقه`, icon: 'schedule', color: 'var(--color-accent)' },
    { label: 'جلسات مطالعه', val: totalSessions.toLocaleString('fa-IR'), icon: 'menu_book', color: 'var(--text-secondary)' },
  ];

  statCards.forEach(sc => {
    const card = document.createElement('div');
    card.className = 'ds-card';
    card.style.cssText = 'padding:var(--space-3); display:flex; align-items:center; gap:var(--space-3); text-align:right;';
    
    const iconBox = document.createElement('div');
    iconBox.style.cssText = `width:40px; height:40px; border-radius:50%; background:${sc.color}12; color:${sc.color}; display:flex; align-items:center; justify-content:center;`;
    iconBox.innerHTML = `<span class="material-symbols-rounded">${sc.icon}</span>`;

    const info = document.createElement('div');
    info.style.cssText = 'display:flex; flex-direction:column; gap:2px;';
    
    const label = document.createElement('span');
    label.style.cssText = 'font-size:11px; color:var(--text-tertiary); font-weight:600;';
    label.textContent = sc.label;

    const value = document.createElement('span');
    value.style.cssText = 'font-size:var(--text-section); font-weight:800; color:var(--text-primary);';
    value.textContent = sc.val;

    info.append(label, value);
    card.append(iconBox, info);
    statsGrid.appendChild(card);
  });

  // Streak Details card
  const streakCard = document.createElement('div');
  streakCard.className = 'ds-card';
  streakCard.style.cssText = 'padding:var(--space-3); display:flex; flex-direction:column; gap:var(--space-2); text-align:right;';
  
  const streakHeader = document.createElement('div');
  streakHeader.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); font-weight:800; font-size:var(--text-body); color:var(--color-accent);';
  streakHeader.innerHTML = '<span class="material-symbols-rounded">local_fire_department</span><span>آمار روندهای مطالعه روزانه</span>';
  
  const streakGrid = document.createElement('div');
  streakGrid.style.cssText = 'display:grid; grid-template-columns:1fr 1fr; gap:var(--space-3); margin-top:4px;';
  
  const currentStreakCol = document.createElement('div');
  currentStreakCol.style.cssText = 'background:var(--color-accent-soft); padding:var(--space-2); border-radius:8px; display:flex; flex-direction:column; align-items:center;';
  currentStreakCol.innerHTML = `<span style="font-size:var(--text-title); font-weight:800; color:var(--color-accent);">${streak.currentStreak.toLocaleString('fa-IR')}</span>
    <span style="font-size:10px; color:var(--color-accent); margin-top:2px;">روند متوالی فعلی</span>`;

  const longestStreakCol = document.createElement('div');
  longestStreakCol.style.cssText = 'background:var(--color-accent-soft); padding:var(--space-2); border-radius:8px; display:flex; flex-direction:column; align-items:center;';
  longestStreakCol.innerHTML = `<span style="font-size:var(--text-title); font-weight:800; color:var(--color-accent);">${streak.longestStreak.toLocaleString('fa-IR')}</span>
    <span style="font-size:10px; color:var(--color-accent); margin-top:2px;">بهترین روند تاریخی</span>`;

  streakGrid.append(currentStreakCol, longestStreakCol);
  streakCard.append(streakHeader, streakGrid);
  wrap.appendChild(streakCard);

  // ── Study Calendar Heatmap ──────────────────────────────────────────
  // Aggregate cards-reviewed-per-day from the sessions already fetched
  // above, then render a GitHub-style contribution grid (RTL: today sits
  // on the right and is visible without scrolling; older weeks are
  // revealed by scrolling left, matching natural Persian reading order).
  {
    const dailyGoalStr = await db.getSetting('daily_study_goal', '20');
    const dailyGoal = parseInt(dailyGoalStr, 10) || 20;

    const dailyCounts = new Map();
    sessions.forEach((s) => {
      if (!s.date) return;
      dailyCounts.set(s.date, (dailyCounts.get(s.date) || 0) + (s.cardsReviewed || 0));
    });

    const NUM_WEEKS = 18;
    const toDateStr = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    const dayLabels = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']; // شنبه..جمعه, row 0..6
    const rowIndexOf = (date) => (date.getDay() + 1) % 7;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Align the grid's start to the Saturday on/before (today - (NUM_WEEKS*7 - 1) days),
    // then extend by however many days that shift added so "today" is always
    // guaranteed to fall inside the last generated week (rather than being
    // cut off by up to 6 days once the start gets rounded back to a Saturday).
    const rangeStart = new Date(today);
    rangeStart.setDate(rangeStart.getDate() - (NUM_WEEKS * 7 - 1));
    rangeStart.setDate(rangeStart.getDate() - rowIndexOf(rangeStart));
    const totalDaysSpan = Math.round((today - rangeStart) / 86400000) + 1;
    const weeksToRender = Math.ceil(totalDaysSpan / 7);

    // Build weeks oldest→newest, each an array of 7 {date, count} cells.
    const weeks = [];
    let cursor = new Date(rangeStart);
    for (let w = 0; w < weeksToRender; w++) {
      const week = [];
      for (let d = 0; d < 7; d++) {
        const inRange = cursor >= rangeStart && cursor <= today;
        week.push({
          date: new Date(cursor),
          count: inRange ? (dailyCounts.get(toDateStr(cursor)) || 0) : null, // null = outside range, render blank
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
    }

    const activeDaysInRange = weeks.flat().filter((c) => c.count !== null && c.count > 0).length;
    const totalDaysInRange = weeks.flat().filter((c) => c.count !== null).length;

    const levelOf = (count) => {
      if (!count) return 0;
      const ratio = count / dailyGoal;
      if (ratio >= 1) return 4;
      if (ratio >= 0.6) return 3;
      if (ratio >= 0.3) return 2;
      return 1;
    };
    const levelStyle = (level) => {
      if (level === 0) return 'background:var(--bg-sunken);';
      const opacity = [0, 0.35, 0.6, 0.8, 1][level];
      return `background:var(--color-accent); opacity:${opacity};`;
    };

    const heatmapCard = document.createElement('div');
    heatmapCard.className = 'ds-card';
    heatmapCard.style.cssText = 'padding:var(--space-3); display:flex; flex-direction:column; gap:var(--space-2); text-align:right;';

    const heatmapHeader = document.createElement('div');
    heatmapHeader.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); font-weight:800; font-size:var(--text-body); color:var(--color-accent);';
    heatmapHeader.innerHTML = '<span class="material-symbols-rounded">history</span><span>تقویم مطالعه</span>';

    const heatmapSubtitle = document.createElement('span');
    heatmapSubtitle.style.cssText = 'font-size:11px; color:var(--text-tertiary); font-weight:600;';
    heatmapSubtitle.textContent = `${activeDaysInRange.toLocaleString('fa-IR')} روز از ${totalDaysInRange.toLocaleString('fa-IR')} روز اخیر مطالعه کرده‌اید`;

    // Row of [day labels][scrollable weeks grid]
    const heatmapRow = document.createElement('div');
    heatmapRow.style.cssText = 'display:flex; gap:6px; align-items:flex-start;';

    const CELL = 13; // px
    const GAP = 3; // px

    const labelsCol = document.createElement('div');
    labelsCol.style.cssText = `display:grid; grid-template-rows:repeat(7, ${CELL}px); gap:${GAP}px; flex-shrink:0;`;
    dayLabels.forEach((lbl, i) => {
      const l = document.createElement('span');
      l.style.cssText = `font-size:9px; line-height:${CELL}px; color:var(--text-tertiary); text-align:center; visibility:${i % 2 === 0 ? 'visible' : 'hidden'};`;
      l.textContent = lbl;
      labelsCol.appendChild(l);
    });

    const scrollArea = document.createElement('div');
    scrollArea.style.cssText = 'overflow-x:auto; overflow-y:hidden; flex:1; min-width:0;';
    scrollArea.setAttribute('dir', 'rtl');

    const grid = document.createElement('div');
    grid.style.cssText = `display:grid; grid-auto-flow:column; grid-template-rows:repeat(7, ${CELL}px); gap:${GAP}px; width:max-content;`;

    // Newest week first in DOM so it lands in the first (rightmost, in
    // RTL) auto-placed column and is visible without scrolling.
    for (let w = weeks.length - 1; w >= 0; w--) {
      weeks[w].forEach((cell) => {
        const box = document.createElement('div');
        if (cell.count === null) {
          box.style.cssText = `width:${CELL}px; height:${CELL}px; border-radius:3px; visibility:hidden;`;
        } else {
          const level = levelOf(cell.count);
          const dateLabel = cell.date.toLocaleDateString('fa-IR', { day: 'numeric', month: 'long' });
          box.title = cell.count > 0 ? `${dateLabel} — ${cell.count.toLocaleString('fa-IR')} مرور` : dateLabel;
          box.style.cssText = `width:${CELL}px; height:${CELL}px; border-radius:3px; ${levelStyle(level)}`;
        }
        grid.appendChild(box);
      });
    }

    scrollArea.appendChild(grid);
    heatmapRow.append(labelsCol, scrollArea);

    // Legend
    const legend = document.createElement('div');
    legend.style.cssText = 'display:flex; align-items:center; justify-content:flex-end; gap:4px; margin-top:2px;';
    const legendLess = document.createElement('span');
    legendLess.style.cssText = 'font-size:10px; color:var(--text-tertiary);';
    legendLess.textContent = 'کمتر';
    const legendMore = document.createElement('span');
    legendMore.style.cssText = 'font-size:10px; color:var(--text-tertiary);';
    legendMore.textContent = 'بیشتر';
    legend.appendChild(legendMore);
    for (let lvl = 4; lvl >= 0; lvl--) {
      const sq = document.createElement('span');
      sq.style.cssText = `display:inline-block; width:10px; height:10px; border-radius:2px; ${levelStyle(lvl)}`;
      legend.appendChild(sq);
    }
    legend.appendChild(legendLess);

    heatmapCard.append(heatmapHeader, heatmapSubtitle, heatmapRow, legend);
    wrap.appendChild(heatmapCard);
  }

  // Recent Sessions Logs List
  const listHeader = document.createElement('h3');
  listHeader.style.cssText = 'font-size:var(--text-section); font-weight:800; color:var(--text-primary); margin-top:var(--space-2); margin-bottom:var(--space-2); text-align:right;';
  listHeader.textContent = 'تاریخچه جلسات اخیر';
  wrap.appendChild(listHeader);

  const sessionsContainer = document.createElement('div');
  sessionsContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  wrap.appendChild(sessionsContainer);

  // Sort sessions: newest first, display up to 10
  const sortedSessions = [...sessions].sort((a, b) => new Date(b.startTime) - new Date(a.startTime)).slice(0, 10);

  sortedSessions.forEach(s => {
    const sessCard = document.createElement('div');
    sessCard.className = 'ds-card';
    sessCard.style.cssText = 'padding:var(--space-3); display:flex; justify-content:space-between; align-items:center; gap:var(--space-2);';

    const textCol = document.createElement('div');
    textCol.style.cssText = 'display:flex; flex-direction:column; gap:2px; text-align:right;';

    const date = new Date(s.startTime);
    const dateStr = date.toLocaleDateString('fa-IR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = date.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

    const title = document.createElement('span');
    title.style.cssText = 'font-weight:700; color:var(--text-primary); font-size:var(--text-body);';
    title.textContent = `${dateStr} ساعت ${timeStr}`;

    const durationMin = Math.ceil(s.duration / 60);
    const isScored = s.isPracticeSession || s.isExamSession;
    const kindLabel = s.isExamSession ? 'آزمون' : (s.isPracticeSession ? 'تمرین' : 'مرور کارت');
    const accuracyPart = isScored
      ? ` · دقت: <span style="color:var(--color-success); font-weight:600;">${Math.round((s.correctAnswers / (s.cardsReviewed || 1)) * 100).toLocaleString('fa-IR')}%</span>`
      : '';
    const detail = document.createElement('span');
    detail.style.cssText = 'font-size:var(--text-caption); color:var(--text-tertiary);';
    detail.innerHTML = `${kindLabel} · مدت زمان: ${durationMin.toLocaleString('fa-IR')} دقیقه · <span style="color:var(--color-primary); font-weight:600;">${(s.cardsReviewed || 0).toLocaleString('fa-IR')} کارت</span>${accuracyPart}`;

    textCol.append(title, detail);

    const icon = document.createElement('span');
    icon.className = 'material-symbols-rounded';
    icon.style.cssText = 'color:var(--color-success); font-size:24px;';
    icon.textContent = 'check_circle';

    sessCard.append(textCol, icon);
    sessionsContainer.appendChild(sessCard);
  });
}

export async function renderSettings(container) {
  // Clear first and show a quick inline loading
  container.innerHTML = '';
  const loading = createLoadingInline ? createLoadingInline('در حال بارگذاری تنظیمات...') : document.createElement('div');
  loading.style.padding = 'var(--space-4) 0';
  loading.style.textAlign = 'center';
  container.appendChild(loading);

  // Load DB settings
  const { db } = await import('../core/db.js');
  const apiKey = await db.getSetting('gemini_api_key', '');
  const preferredModel = await db.getSetting('gemini_model', 'gemini-3.5-flash');
  const dictationMethod = await db.getSetting('dictation_method', 'auto');
  const customInstruction = await db.getSetting('gemini_system_instruction', '');
  const ttsSpeed = await db.getSetting('tts_speed', '0.95');
  const ttsLang = await db.getSetting('tts_lang', 'fa-IR');
  const dailyGoal = await db.getSetting('daily_study_goal', '20');

  // Load customizable learning intervals from localStorage
  const intervalAgain = localStorage.getItem('interval_again') || '1';
  const intervalHard = localStorage.getItem('interval_hard') || '2';
  const intervalGood = localStorage.getItem('interval_good') || '4';
  const intervalEasy = localStorage.getItem('interval_easy') || '8';

  // Count db records
  const cats = await categoryRepository.getAll();
  const cards = await flashcardRepository.getAll();
  const sessions = await studySessionRepository.getAll();

  // Clear loading
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-3)';
  wrap.style.width = '100%';
  wrap.style.maxWidth = 'var(--max-content-w)';
  wrap.style.margin = '0 auto';
  wrap.style.paddingBottom = 'var(--space-4)';
  container.appendChild(wrap);

  // Helper to show modern status toast message inside containers
  function showStatusMessage(msgContainer, text, type = 'success') {
    const existing = msgContainer.querySelector('.settings-status-msg');
    if (existing) existing.remove();
    
    const msg = document.createElement('div');
    msg.className = 'settings-status-msg';
    msg.style.cssText = `
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-input);
      font-size: var(--text-caption);
      font-weight: 700;
      margin-top: var(--space-2);
      display: flex;
      align-items: center;
      gap: 8px;
      animation: fadeIn 0.2s ease-out;
    `;
    if (type === 'success') {
      msg.style.background = 'rgba(16, 185, 129, 0.1)';
      msg.style.color = '#10B981';
      msg.style.border = '1px solid rgba(16, 185, 129, 0.2)';
      msg.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px;">check_circle</span>' + text;
    } else {
      msg.style.background = 'rgba(239, 68, 68, 0.1)';
      msg.style.color = '#EF4444';
      msg.style.border = '1px solid rgba(239, 68, 68, 0.2)';
      msg.innerHTML = '<span class="material-symbols-rounded" style="font-size:18px;">error</span>' + text;
    }
    msgContainer.appendChild(msg);
    setTimeout(() => { if (msg.parentNode) msg.remove(); }, 5000);
  }

  // Define tab headers and click handling
  const tabContainer = document.createElement('div');
  tabContainer.style.cssText = `
    display: flex;
    gap: var(--space-2);
    overflow-x: auto;
    padding: var(--space-1);
    background: var(--bg-card);
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-card);
    margin-bottom: var(--space-2);
    direction: rtl;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  `;
  tabContainer.style.setProperty('::-webkit-scrollbar', 'display: none');

  const aiSvgHtml = `
<svg class="ai-custom-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width: 18px; height: 18px; display: inline-block; vertical-align: middle;">
  <path d="M12 5a3.5 3.5 0 0 0-3.5-3.5 4.5 4.5 0 0 0-4.5 4.5 3.5 3.5 0 0 0 1 5.5 3.5 3.5 0 0 0-1 4.5 4.5 4.5 0 0 0 4.5 4.5A3.5 3.5 0 0 0 12 17" />
  <path d="M12 5a3.5 3.5 0 0 1 3.5-3.5 4.5 4.5 0 0 1 4.5 4.5 3.5 3.5 0 0 1-1 5.5 3.5 3.5 0 0 1 1 4.5 4.5 4.5 0 0 1-4.5 4.5A3.5 3.5 0 0 1 12 17" stroke-dasharray="2 2" />
  <line x1="12" y1="5" x2="15.5" y2="5" stroke-width="1.2" />
  <circle cx="15.5" cy="5" r="1.5" fill="currentColor" stroke="none" />
  <line x1="12" y1="11" x2="18" y2="11" stroke-width="1.2" />
  <circle cx="18" cy="11" r="1.5" fill="currentColor" stroke="none" />
  <line x1="12" y1="17" x2="15.5" y2="17" stroke-width="1.2" />
  <circle cx="15.5" cy="17" r="1.5" fill="currentColor" stroke="none" />
  <line x1="12" y1="1.5" x2="12" y2="22.5" stroke-width="1" stroke-dasharray="1 3" />
</svg>
  `;

  const tabs = [
    { id: 'study', label: 'مطالعه و فواصل', icon: 'school' },
    { id: 'ai', label: 'هوش مصنوعی و صدا', icon: aiSvgHtml.trim() },
    { id: 'appearance', label: 'ظاهر و پوسته', icon: 'palette' },
    { id: 'system', label: 'سیستم و پشتیبان', icon: 'settings_suggest' },
  ];

  const contentWrap = document.createElement('div');
  contentWrap.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%;';

  // --- TAB 1: STUDY & INTERVALS ---
  const studyTabContent = document.createElement('div');
  studyTabContent.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%;';

  // Goals Settings Card
  const goalContainer = document.createElement('div');
  goalContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const goalField = createTextField({
    label: 'هدف روزانه مرور (تعداد کارت)',
    placeholder: 'مثلاً ۲۰',
    value: dailyGoal,
    type: 'number'
  });
  const saveGoalBtn = createButton({
    label: 'ذخیره هدف مطالعه',
    icon: 'done',
    variant: 'primary',
    onClick: async () => {
      const val = parseInt(goalField.input.value.trim());
      if (isNaN(val) || val <= 0) {
        showStatusMessage(goalContainer, 'لطفاً یک عدد بزرگتر از صفر وارد کنید.', 'error');
        return;
      }
      await db.setSetting('daily_study_goal', val.toString());
      showStatusMessage(goalContainer, 'هدف مطالعه روزانه با موفقیت ذخیره شد.', 'success');
    }
  });
  saveGoalBtn.style.alignSelf = 'flex-end';
  goalContainer.append(goalField, saveGoalBtn);
  const goalCard = createCard({ title: 'برنامه‌ریزی و اهداف روزانه', content: goalContainer });

  // Custom FSRS Intervals Card
  const intervalsContainer = document.createElement('div');
  intervalsContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';
  const intervalsDesc = document.createElement('div');
  intervalsDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); line-height:1.6; text-align:right;';
  intervalsDesc.textContent = 'تنظیم فواصل زمانی پیش‌فرض (برحسب دقیقه) برای کارت‌هایی که در وضعیت یادگیری یا یادگیری مجدد هستند. این مقادیر زمان تکرار کارت‌ها در زمان مرور فعال را تعیین می‌کنند. توجه: این تنظیم مخصوص همین دستگاه است و در فایل پشتیبان (Backup) گنجانده نمی‌شود.';
  
  const intervalsGrid = document.createElement('div');
  intervalsGrid.style.cssText = 'display:grid; grid-template-columns: repeat(2, 1fr); gap:var(--space-3); text-align:right;';
  
  const againField = createTextField({
    label: 'فاصله گزینه دوباره (دقیقه)',
    placeholder: 'پیش‌فرض: ۱',
    value: intervalAgain,
    type: 'number'
  });
  const hardField = createTextField({
    label: 'فاصله گزینه سخت (دقیقه)',
    placeholder: 'پیش‌فرض: ۲',
    value: intervalHard,
    type: 'number'
  });
  const goodField = createTextField({
    label: 'فاصله گزینه خوب (دقیقه)',
    placeholder: 'پیش‌فرض: ۴',
    value: intervalGood,
    type: 'number'
  });
  const easyField = createTextField({
    label: 'فاصله گزینه آسان (دقیقه)',
    placeholder: 'پیش‌فرض: ۸',
    value: intervalEasy,
    type: 'number'
  });
  intervalsGrid.append(againField, hardField, goodField, easyField);
  
  const saveIntervalsBtn = createButton({
    label: 'ذخیره فواصل زمانی جدید',
    icon: 'done_all',
    variant: 'primary',
    onClick: async () => {
      const againVal = parseInt(againField.input.value.trim());
      const hardVal = parseInt(hardField.input.value.trim());
      const goodVal = parseInt(goodField.input.value.trim());
      const easyVal = parseInt(easyField.input.value.trim());

      if (isNaN(againVal) || againVal <= 0 ||
          isNaN(hardVal) || hardVal <= 0 ||
          isNaN(goodVal) || goodVal <= 0 ||
          isNaN(easyVal) || easyVal <= 0) {
        showStatusMessage(intervalsContainer, 'لطفاً مقادیر معتبر و بزرگتر از صفر برای تمام فواصل وارد کنید.', 'error');
        return;
      }

      localStorage.setItem('interval_again', againVal.toString());
      localStorage.setItem('interval_hard', hardVal.toString());
      localStorage.setItem('interval_good', goodVal.toString());
      localStorage.setItem('interval_easy', easyVal.toString());
      showStatusMessage(intervalsContainer, 'فواصل زمانی مرور هوشمند با موفقیت در تنظیمات این دستگاه ذخیره شدند.', 'success');
    }
  });
  saveIntervalsBtn.style.alignSelf = 'flex-end';
  intervalsContainer.append(intervalsDesc, intervalsGrid, saveIntervalsBtn);
  const intervalsCard = createCard({ title: 'تنظیم فواصل زمانی مرور ابتدایی فلش‌کارت‌ها', content: intervalsContainer });

  studyTabContent.append(goalCard, intervalsCard);


  // --- TAB 2: AI & VOICE ---
  const aiTabContent = document.createElement('div');
  aiTabContent.style.cssText = 'display:none; flex-direction:column; gap:var(--space-3); width:100%;';

  // AI Card
  const aiContainer = document.createElement('div');
  aiContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const connDesc = document.createElement('div');
  connDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); line-height:1.6; text-align:right;';
  connDesc.textContent = 'این اپلیکیشن کاملاً محلی است و بدون هیچ سروری کار می‌کند؛ درخواست‌های هوش مصنوعی مستقیماً از دستگاه شما به Google Gemini ارسال می‌شوند. برای استفاده، یک کلید API رایگان از Google AI Studio دریافت کرده و در زیر وارد کنید.';
  const keyField = createTextField({
    label: 'کلید API اختصاصی Gemini (از Google AI Studio)',
    placeholder: 'AIzaSy...',
    value: apiKey,
    type: 'password'
  });
  const modelField = createSelectField({
    label: 'مدل پیش‌فرض هوش مصنوعی',
    value: preferredModel,
    options: [
      { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (هوشمند و بسیار سریع - پیش‌فرض)' },
      { value: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (بسیار سریع و سبک)' },
      { value: 'gemini-flash-latest', label: 'Gemini Flash Latest (جدیدترین نسخه Flash)' },
    ],
  });
  const modelSelect = modelField;

  // Voice dictation method: the mic button on Practice/Exam short-answer
  // questions can use the browser's own (free, offline-capable) speech
  // recognition, AI transcription via Gemini, or automatically try native
  // first and fall back to AI if it's unavailable/fails - important once
  // the app is packaged into an APK, where native speech recognition may
  // not work inside the WebView. See js/core/dictation.js.
  const dictationField = createSelectField({
    label: 'روش دیکته صوتی (تبدیل گفتار به متن)',
    value: dictationMethod,
    hint: 'در صورت تبدیل برنامه به APK، اگر گزینه «مرورگر» کار نکرد، حالت «خودکار» را انتخاب کنید تا هوش مصنوعی جایگزین آن شود.',
    options: [
      { value: 'auto', label: 'خودکار — ابتدا مرورگر، در صورت خطا هوش مصنوعی (پیشنهادی)' },
      { value: 'native', label: 'فقط تشخیص گفتار مرورگر (بدون نیاز به کلید API)' },
      { value: 'ai', label: 'فقط هوش مصنوعی Gemini (نیاز به کلید API)' },
    ],
  });
  const dictationSelect = dictationField;

  const instructionField = createTextArea({
    label: 'دستورالعمل کلی هوش مصنوعی (System Instruction)',
    placeholder: 'مثلاً: همیشه پاسخ‌ها را به زبان فارسی صمیمانه و ساده بیان کن.',
    value: customInstruction,
    rows: 3
  });
  const buttonsRow = document.createElement('div');
  buttonsRow.style.cssText = 'display:flex; gap:var(--space-2); justify-content:flex-end; margin-top:var(--space-2);';
  const saveAiBtn = createButton({
    label: 'ذخیره تنظیمات هوش مصنوعی',
    icon: 'save',
    variant: 'primary',
    onClick: async () => {
      const keyVal = keyField.input.value.trim();
      const modelVal = modelSelect.value;
      const instructionVal = instructionField.input.value.trim();

      await db.setSetting('gemini_api_key', keyVal);
      await db.setSetting('gemini_model', modelVal);
      await db.setSetting('dictation_method', dictationSelect.value);
      await db.setSetting('gemini_system_instruction', instructionVal);
      
      if (!keyVal) {
        showStatusMessage(aiContainer, 'تنظیمات ذخیره شد. از کلید سیستم/سرور استفاده خواهد شد.', 'success');
      } else {
        showStatusMessage(aiContainer, 'تنظیمات هوش مصنوعی با موفقیت ذخیره شد.', 'success');
      }
    }
  });
  const testBtn = createButton({
    label: 'تست اتصال',
    icon: 'bolt',
    variant: 'secondary',
    onClick: async () => {
      testBtn.disabled = true;
      const prevLabel = testBtn.lastChild.textContent;
      testBtn.lastChild.textContent = 'در حال بررسی اتصال...';
      try {
        const keyVal = keyField.input.value.trim();
        const modelVal = modelSelect.value;
        const { chatWithGemini } = await import('../core/gemini-client.js');
        const resData = await chatWithGemini({
          apiKey: keyVal || undefined,
          model: modelVal,
          message: 'پاسخ بده: سلام'
        });
        showStatusMessage(aiContainer, `اتصال موفق! هوش مصنوعی پاسخ داد: ${resData.text}`, 'success');
      } catch (err) {
        showStatusMessage(aiContainer, `خطا در تست اتصال: ${err.message}`, 'error');
      } finally {
        testBtn.disabled = false;
        testBtn.lastChild.textContent = prevLabel;
      }
    }
  });
  buttonsRow.append(testBtn, saveAiBtn);
  aiContainer.append(connDesc, keyField, modelField, dictationField, instructionField, buttonsRow);
  const aiCard = createCard({ title: 'تنظیمات هوش مصنوعی (Gemini)', content: aiContainer });

  // TTS Card
  const ttsContainer = document.createElement('div');
  ttsContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const speedField = document.createElement('div');
  speedField.className = 'ds-field';
  speedField.innerHTML = `
    <label class="ds-field-label">سرعت تلفظ صوتی: <span id="speed-val" style="color:var(--color-primary); font-weight:800;">${parseFloat(ttsSpeed).toLocaleString('fa-IR')}x</span></label>
    <input type="range" class="ds-field-input" min="0.5" max="2.0" step="0.05" value="${ttsSpeed}" style="direction: ltr; cursor: pointer; height: 8px;">
  `;
  const speedInput = speedField.querySelector('input');
  const speedValText = speedField.querySelector('#speed-val');
  speedInput.addEventListener('input', (e) => {
    speedValText.textContent = `${parseFloat(e.target.value).toLocaleString('fa-IR')}x`;
  });
  const langField = createSelectField({
    label: 'زبان تلفظ صوتی',
    value: ttsLang,
    options: [
      { value: 'fa-IR', label: 'فارسی (fa-IR)' },
      { value: 'en-US', label: 'انگلیسی (en-US - لهجه آمریکایی)' },
      { value: 'en-GB', label: 'انگلیسی (en-GB - لهجه بریتانیایی)' },
    ],
  });
  const langSelect = langField;
  const saveTtsBtn = createButton({
    label: 'ذخیره تنظیمات صدا',
    icon: 'volume_up',
    variant: 'primary',
    onClick: async () => {
      await db.setSetting('tts_speed', speedInput.value);
      await db.setSetting('tts_lang', langSelect.value);
      showStatusMessage(ttsContainer, 'تنظیمات صوتی با موفقیت ذخیره شد.', 'success');
      const { speak } = await import('../core/tts.js');
      const ok = await speak(langSelect.value === 'fa-IR' ? 'تنظیمات صوتی با موفقیت ذخیره شد.' : 'Voice settings saved.', langSelect.value);
      if (!ok) {
        showStatusMessage(ttsContainer, 'تنظیمات ذخیره شد اما پخش صدای آزمایشی ناموفق بود. اتصال اینترنت را بررسی کنید یا کلید Gemini را در بخش «هوش مصنوعی و صدا» وارد نمایید.', 'error');
      }
    }
  });
  saveTtsBtn.style.alignSelf = 'flex-end';
  ttsContainer.append(speedField, langField, saveTtsBtn);
  const ttsCard = createCard({ title: 'تلفظ صوتی فلش‌کارت‌ها (TTS)', content: ttsContainer });

  aiTabContent.append(aiCard, ttsCard);


  // --- TAB 3: APPEARANCE ---
  const appearanceTabContent = document.createElement('div');
  appearanceTabContent.style.cssText = 'display:none; flex-direction:column; gap:var(--space-3); width:100%;';

  const { theme: themeApi } = await import('../core/theme.js');
  const currentThemeMode = await themeApi.getThemeMode();
  const currentAccent = await themeApi.getAccent();
  const currentFontScale = await themeApi.getFontScale();
  const currentReducedMotion = await themeApi.getReducedMotion();

  // Small reusable segmented control (used by all 3 pref rows below)
  function buildSegmented(options, currentValue, onChange) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; gap:6px; background:var(--bg-sunken); border-radius:var(--radius-input); padding:4px; width:100%;';
    const buttons = [];
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = 'flex:1; display:flex; align-items:center; justify-content:center; gap:4px; padding:var(--space-2) 4px; border-radius:8px; font-size:12px; font-weight:700; transition:all var(--duration-fast);';
      btn.innerHTML = opt.icon
        ? `<span class="material-symbols-rounded" style="font-size:16px;">${opt.icon}</span><span>${opt.label}</span>`
        : `<span>${opt.label}</span>`;
      const paint = (active) => {
        btn.style.background = active ? 'var(--bg-card)' : 'transparent';
        btn.style.color = active ? 'var(--color-primary)' : 'var(--text-secondary)';
        btn.style.boxShadow = active ? 'var(--shadow-sm)' : 'none';
      };
      paint(opt.value === currentValue);
      btn.addEventListener('click', async () => {
        buttons.forEach((b) => b.paint(false));
        paint(true);
        await onChange(opt.value);
      });
      btn.paint = paint;
      btn.optValue = opt.value;
      buttons.push(btn);
      row.appendChild(btn);
    });

    row.updateValue = (newValue) => {
      buttons.forEach((btn) => {
        btn.paint(btn.optValue === newValue);
      });
    };

    return row;
  }

  // 1. Theme mode: light / dark / follows system
  const themeModeContainer = document.createElement('div');
  themeModeContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const themeModeDesc = document.createElement('div');
  themeModeDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary);';
  themeModeDesc.textContent = 'می‌توانید همیشه روشن، همیشه تاریک، یا هماهنگ با تنظیمات سیستم دستگاه خود را انتخاب کنید.';
  const themeModeControl = buildSegmented(
    [
      { value: 'light', label: 'روشن', icon: 'light_mode' },
      { value: 'dark', label: 'تاریک', icon: 'dark_mode' },
      { value: 'auto', label: 'خودکار', icon: 'brightness_auto' },
    ],
    currentThemeMode,
    async (mode) => {
      await themeApi.setThemeMode(mode);
      showStatusMessage(themeModeContainer, 'حالت نمایش به‌روزرسانی شد.', 'success');
    }
  );

  // Sync state between the top-bar toggle and this tab
  const onThemeChanged = (e) => {
    if (!document.contains(themeModeControl)) {
      window.removeEventListener('theme-changed', onThemeChanged);
      return;
    }
    themeModeControl.updateValue(e.detail.mode);
  };
  window.addEventListener('theme-changed', onThemeChanged);

  themeModeContainer.append(themeModeDesc, themeModeControl);
  const themeModeCard = createCard({ title: 'حالت نمایش (روشن / تاریک)', content: themeModeContainer });

  // 2. Accent color picker
  const accentContainer = document.createElement('div');
  accentContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const accentDesc = document.createElement('div');
  accentDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary);';
  accentDesc.textContent = 'رنگ اصلی دکمه‌ها و لینک‌های برنامه را برای هر دو حالت روشن و تاریک انتخاب کنید.';
  const accentGrid = document.createElement('div');
  accentGrid.style.cssText = 'display:grid; grid-template-columns:repeat(6, 1fr); gap:var(--space-2);';
  const accentOptions = [
    { id: 'blue', label: 'آبی', hex: '#2F5FA8' },
    { id: 'violet', label: 'بنفش', hex: '#6E4FCC' },
    { id: 'teal', label: 'فیروزه‌ای', hex: '#1E7F72' },
    { id: 'amber', label: 'کهربایی', hex: '#B4711F' },
    { id: 'rose', label: 'گلبهی', hex: '#B23B5E' },
    { id: 'slate', label: 'دودی', hex: '#3E4A61' },
  ];
  const accentDots = [];
  accentOptions.forEach((opt) => {
    const dotWrap = document.createElement('button');
    dotWrap.type = 'button';
    dotWrap.setAttribute('aria-label', opt.label);
    dotWrap.title = opt.label;
    dotWrap.style.cssText = `aspect-ratio:1; border-radius:50%; background:${opt.hex}; display:flex; align-items:center; justify-content:center; transition:all var(--duration-fast);`;
    const paintDot = (active) => {
      dotWrap.style.border = active ? '3px solid var(--text-primary)' : '3px solid transparent';
      dotWrap.style.outline = active ? `2px solid ${opt.hex}` : 'none';
      dotWrap.style.outlineOffset = '2px';
      dotWrap.innerHTML = active ? '<span class="material-symbols-rounded" style="color:#fff; font-size:16px;">check</span>' : '';
    };
    paintDot(opt.id === currentAccent);
    dotWrap.addEventListener('click', async () => {
      accentDots.forEach((d) => d.paint(false));
      paintDot(true);
      await themeApi.setAccent(opt.id);
      showStatusMessage(accentContainer, `رنگ تاکیدی «${opt.label}» اعمال شد.`, 'success');
    });
    dotWrap.paint = paintDot;
    accentDots.push(dotWrap);
    accentGrid.appendChild(dotWrap);
  });
  accentContainer.append(accentDesc, accentGrid);
  const accentCard = createCard({ title: 'رنگ تاکیدی برنامه', content: accentContainer });

  // 3. Font size scale
  const fontSizeContainer = document.createElement('div');
  fontSizeContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const fontSizeDesc = document.createElement('div');
  fontSizeDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary);';
  fontSizeDesc.textContent = 'اندازه متن در سراسر برنامه (فلش‌کارت‌ها، منوها و دکمه‌ها) را متناسب با راحتی چشم خود تنظیم کنید.';
  const fontSizeControl = buildSegmented(
    [
      { value: 'sm', label: 'کوچک' },
      { value: 'md', label: 'متوسط' },
      { value: 'lg', label: 'بزرگ' },
    ],
    currentFontScale,
    async (scale) => {
      await themeApi.setFontScale(scale);
      showStatusMessage(fontSizeContainer, 'اندازه قلم به‌روزرسانی شد.', 'success');
    }
  );
  fontSizeContainer.append(fontSizeDesc, fontSizeControl);
  const fontSizeCard = createCard({ title: 'اندازه قلم', content: fontSizeContainer });

  // 4. Motion / animation preference
  const motionContainer = document.createElement('div');
  motionContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';
  const motionDesc = document.createElement('div');
  motionDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary);';
  motionDesc.textContent = 'انیمیشن‌های ورق‌زدن کارت، جلوه‌های صفحه و افکت‌های حرکتی برنامه را کنترل کنید.';
  const motionControl = buildSegmented(
    [
      { value: 'system', label: 'پیش‌فرض سیستم' },
      { value: 'on', label: 'کاهش انیمیشن' },
      { value: 'off', label: 'همیشه فعال' },
    ],
    currentReducedMotion,
    async (pref) => {
      await themeApi.setReducedMotion(pref);
      showStatusMessage(motionContainer, 'تنظیمات جلوه‌های حرکتی ذخیره شد.', 'success');
    }
  );
  motionContainer.append(motionDesc, motionControl);
  const motionCard = createCard({ title: 'جلوه‌های حرکتی و انیمیشن', content: motionContainer });

  appearanceTabContent.append(themeModeCard, accentCard, fontSizeCard, motionCard);


  // --- TAB 4: SYSTEM & BACKUP ---
  const systemTabContent = document.createElement('div');
  systemTabContent.style.cssText = 'display:none; flex-direction:column; gap:var(--space-3); width:100%;';

  // Backup Card
  const backupContainer = document.createElement('div');
  backupContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3);';
  const backupDesc = document.createElement('div');
  backupDesc.style.cssText = 'font-size:var(--text-caption); color:var(--text-secondary); line-height:1.6; text-align:right;';
  backupDesc.textContent = 'برای ایمن‌سازی اطلاعات خود، یک نسخه پشتیبان صادر و دانلود کنید. همچنین می‌توانید فایل‌های کپی ذخیره‌شده را در دیتابیس بارگذاری کنید. اگر دکمه‌ی «دانلود فایل» در نسخه‌ی نصب‌شده (APK) پاسخ نداد — که در برخی مبدل‌های HTML به APK پیش می‌آید، چون آن‌ها مدیریت دانلود فایل را پیاده‌سازی نکرده‌اند — از گزینه‌ی «نمایش/کپی متن پشتیبان» استفاده کنید؛ این روش به هیچ قابلیت خاصی از دستگاه نیاز ندارد و همیشه کار می‌کند.';
  const backupButtonsRow = document.createElement('div');
  backupButtonsRow.style.cssText = 'display:flex; gap:var(--space-2); flex-wrap:wrap;';
  const exportBtn = createButton({
    label: 'صادرات فایل پشتیبان',
    icon: 'download',
    variant: 'primary',
    onClick: async () => {
      exportBtn.disabled = true;
      try {
        const { exportBackup } = await import('../core/backup.js');
        const backupData = await exportBackup();
        const jsonStr = JSON.stringify(backupData, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `learning_os_backup_${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showStatusMessage(backupContainer, 'دانلود فایل آغاز شد. اگر روی این دستگاه (بخصوص در نسخه‌ی نصب‌شده APK) هیچ فایلی دانلود نشد، از دکمه‌ی «نمایش/کپی متن پشتیبان» به‌جای این گزینه استفاده کنید.', 'success');
      } catch (err) {
        showStatusMessage(backupContainer, `خطا در تهیه پشتیبان: ${err.message}`, 'error');
      } finally {
        exportBtn.disabled = false;
      }
    }
  });

  // Guaranteed-to-work fallback for APK builds whose WebView wrapper
  // doesn't implement a download handler for <a download> / blob: URLs
  // (a very common gap in generic "HTML to APK" tools). Copies the
  // backup as plain text via the Clipboard API instead of a file
  // download, so the user can paste it anywhere (Notes app, Telegram
  // "Saved Messages", email to self, etc.) as their backup.
  const copyTextBtn = createButton({
    label: 'نمایش/کپی متن پشتیبان',
    icon: 'content_copy',
    variant: 'secondary',
    onClick: async () => {
      try {
        const { exportBackup } = await import('../core/backup.js');
        const backupData = await exportBackup();
        const jsonStr = JSON.stringify(backupData);

        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2); text-align:right;';
        const hint = document.createElement('div');
        hint.style.cssText = 'font-size:12px; color:var(--text-secondary); line-height:1.6;';
        hint.textContent = 'این متن کامل نسخه پشتیبان شماست. آن را کپی کرده و در جایی امن (مثلاً «پیام‌های ذخیره‌شده» تلگرام یا یک یادداشت) نگه دارید تا در صورت نیاز، همین متن را در بخش «چسباندن متن پشتیبان» وارد کنید.';
        const textarea = document.createElement('textarea');
        textarea.readOnly = true;
        textarea.value = jsonStr;
        textarea.style.cssText = 'width:100%; min-height:160px; direction:ltr; font-family:monospace; font-size:11px; padding:var(--space-2); border-radius:var(--radius-input); border:1.5px solid var(--border-soft); background:var(--bg-card); color:var(--text-primary);';
        wrap.append(hint, textarea);

        openDialog({
          title: 'متن پشتیبان',
          content: wrap,
          actions: [
            { label: 'بستن', variant: 'text' },
            {
              label: 'کپی به کلیپ‌بورد',
              variant: 'primary',
              onClick: async () => {
                try {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(jsonStr);
                  } else {
                    textarea.removeAttribute('readonly');
                    textarea.focus();
                    textarea.select();
                    document.execCommand('copy');
                    textarea.setAttribute('readonly', 'true');
                  }
                  showStatusMessage(backupContainer, 'متن پشتیبان در کلیپ‌بورد کپی شد.', 'success');
                } catch (copyErr) {
                  showStatusMessage(backupContainer, 'کپی خودکار ممکن نشد؛ لطفاً متن بالا را با انگشت انتخاب و کپی کنید.', 'error');
                }
              }
            }
          ]
        });
      } catch (err) {
        showStatusMessage(backupContainer, `خطا در تهیه پشتیبان: ${err.message}`, 'error');
      }
    }
  });
  const importBackupFlow = async (backup) => {
    const { validateBackup, importBackup } = await import('../core/backup.js');
    const validationError = validateBackup(backup);
    if (validationError) {
      openDialog({
        title: 'خطا در بازیابی اطلاعات',
        content: `فایل/متن انتخابی نامعتبر است: ${validationError}`,
        actions: [{ label: 'متوجه شدم', variant: 'primary' }]
      });
      return;
    }
    openDialog({
      title: 'تایید بارگذاری پشتیبان',
      content: 'آیا مطمئن هستید؟ این عملیات تمام داده‌های فعلی شما را پاک کرده و با اطلاعات این نسخه پشتیبان جایگزین خواهد کرد.',
      actions: [
        { label: 'انصراف', variant: 'text' },
        {
          label: 'بارگذاری و جایگزینی',
          variant: 'primary',
          onClick: async () => {
            try {
              await importBackup(backup);
              openDialog({
                title: 'بازیابی موفقیت‌آمیز',
                content: 'داده‌ها با موفقیت بازنشانی شدند. برای اعمال نهایی تغییرات، برنامه مجدداً بارگذاری می‌شود.',
                actions: [{ label: 'بارگذاری مجدد', variant: 'primary', onClick: () => window.location.reload() }]
              });
            } catch (ex) {
              openDialog({
                title: 'خطا در بازیابی',
                content: `در حین بازیابی اطلاعات خطایی رخ داد: ${ex.message}`,
                actions: [{ label: 'بستن', variant: 'primary' }]
              });
            }
          }
        }
      ]
    });
  };

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const backup = JSON.parse(evt.target.result);
        await importBackupFlow(backup);
      } catch (err) {
        openDialog({
          title: 'خطای خواندن فایل',
          content: 'فرمت فایل انتخابی یک JSON معتبر نمی‌باشد.',
          actions: [{ label: 'متوجه شدم', variant: 'primary' }]
        });
      }
    };
    reader.readAsText(file);
  });
  const importBtn = createButton({
    label: 'وارد کردن فایل پشتیبان',
    icon: 'upload',
    variant: 'secondary',
    onClick: () => fileInput.click()
  });

  // Text-based counterpart to importBtn, for the same reason as
  // copyTextBtn above: some APK WebView wrappers never open the native
  // file picker for <input type="file"> because the host app doesn't
  // implement onShowFileChooser. Pasting text needs no native picker
  // at all, so it always works.
  const pasteBackupFlow = (rawText) => {
    let backup;
    try {
      backup = JSON.parse(rawText);
    } catch (err) {
      openDialog({
        title: 'خطای خواندن متن',
        content: 'متنی که وارد کردید یک JSON معتبر نیست. لطفاً مطمئن شوید کل متن پشتیبان را بدون کم‌وکاست چسبانده‌اید.',
        actions: [{ label: 'متوجه شدم', variant: 'primary' }]
      });
      return;
    }
    importBackupFlow(backup);
  };
  const pasteTextBtn = createButton({
    label: 'چسباندن متن پشتیبان',
    icon: 'content_paste',
    variant: 'secondary',
    onClick: () => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2); text-align:right;';
      const hint = document.createElement('div');
      hint.style.cssText = 'font-size:12px; color:var(--text-secondary); line-height:1.6;';
      hint.textContent = 'متن کامل نسخه پشتیبان (که قبلاً از «نمایش/کپی متن پشتیبان» گرفته‌اید) را در کادر زیر بچسبانید.';
      const textarea = document.createElement('textarea');
      textarea.placeholder = '{"categories": [...], "flashcards": [...], ...}';
      textarea.style.cssText = 'width:100%; min-height:160px; direction:ltr; font-family:monospace; font-size:11px; padding:var(--space-2); border-radius:var(--radius-input); border:1.5px solid var(--border-soft); background:var(--bg-card); color:var(--text-primary);';
      wrap.append(hint, textarea);

      openDialog({
        title: 'چسباندن متن پشتیبان',
        content: wrap,
        actions: [
          { label: 'انصراف', variant: 'text' },
          {
            label: 'بررسی و بازیابی',
            variant: 'primary',
            onClick: () => pasteBackupFlow(textarea.value.trim())
          }
        ]
      });
    }
  });
  backupButtonsRow.append(exportBtn, importBtn, copyTextBtn, pasteTextBtn, fileInput);
  backupContainer.append(backupDesc, backupButtonsRow);
  const backupCard = createCard({ title: 'پشتیبان‌گیری و بازگردانی اطلاعات', content: backupContainer });

  // Diagnostics & Developer Card
  const devContainer = document.createElement('div');
  devContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2); text-align:right;';
  const statusList = document.createElement('div');
  statusList.style.cssText = 'display:grid; grid-template-columns: repeat(2, 1fr); gap:var(--space-2); margin-bottom:var(--space-2);';
  const createBadge = (lbl, val) => {
    const item = document.createElement('div');
    item.style.cssText = 'background:var(--bg-card); border:1.5px solid var(--border-subtle); padding:var(--space-2); border-radius:var(--radius-input); display:flex; justify-content:space-between; align-items:center; font-size:var(--text-caption);';
    item.innerHTML = `<span style="color:var(--text-secondary);">${lbl}</span><span style="font-weight:700; color:var(--text-primary);">${val.toLocaleString('fa-IR')}</span>`;
    return item;
  };
  statusList.append(
    createBadge('تعداد دسته‌ها', cats.length),
    createBadge('تعداد کل فلش‌کارت‌ها', cards.length),
    createBadge('مرورهای ثبت شده', sessions.length),
    createBadge('نسخه نرم‌افزار', '1.0.0-phase12')
  );
  const devRow = document.createElement('div');
  devRow.style.cssText = 'display:flex; gap:var(--space-2); flex-wrap:wrap; margin-top:var(--space-2); justify-content:flex-end;';
  const resetBtn = createButton({
    label: 'حذف کامل تمام داده‌ها',
    icon: 'delete_forever',
    variant: 'secondary',
    onClick: () => {
      openDialog({
        title: 'هشدار امنیتی بسیار مهم <span class="material-symbols-rounded" style="color:var(--color-danger); font-size:20px; vertical-align:middle;">warning</span>',
        content: 'آیا واقعاً می‌خواهید تمام دسته‌ها، فلش‌کارت‌ها، یادداشت‌ها و تاریخچه‌ی مرورهای خود را برای همیشه پاک کنید؟ این عمل غیرقابل بازگشت است.',
        actions: [
          { label: 'انصراف', variant: 'text' },
          { 
            label: 'پاک‌سازی کل اطلاعات', 
            variant: 'primary', 
            onClick: () => {
              openDialog({
                title: 'تایید نهایی حذف داده‌ها',
                content: 'برای اطمینان کامل و نهایی: آیا کاملاً مطمئنید؟ برنامه ریست خواهد شد.',
                actions: [
                  { label: 'لغو عملیات', variant: 'text' },
                  {
                    label: 'بله، همه چیز پاک شود',
                    variant: 'primary',
                    onClick: async () => {
                      const { wipeAllData } = await import('../core/backup.js');
                      await wipeAllData();
                      await db.setSetting('gemini_api_key', '');
                      await db.setSetting('gemini_model', 'gemini-3.5-flash');
                      await db.setSetting('dictation_method', 'auto');
                      await db.setSetting('gemini_system_instruction', '');
                      await db.setSetting('tts_speed', '0.95');
                      await db.setSetting('tts_lang', 'fa-IR');
                      await db.setSetting('daily_study_goal', '20');
                      // BUGFIX: the custom FSRS learning-interval prefs
                      // (interval_again/hard/good/easy) live in
                      // localStorage, not IndexedDB, so a "wipe everything"
                      // used to silently leave them behind after this
                      // reset - the user would see empty data but their
                      // old intervals still applied.
                      localStorage.removeItem('interval_again');
                      localStorage.removeItem('interval_hard');
                      localStorage.removeItem('interval_good');
                      localStorage.removeItem('interval_easy');
                      window.location.reload();
                    }
                  }
                ]
              });
            } 
          }
        ]
      });
    }
  });
  resetBtn.style.cssText += '; color: var(--color-danger); border-color: var(--color-danger);';
  devRow.append(resetBtn);
  devContainer.append(statusList, devRow);
  const devCard = createCard({ title: 'ابزارهای توسعه و عیب‌یابی دیتابیس', content: devContainer });

  systemTabContent.append(backupCard, devCard);


  // Render the Tab Header items
  const tabButtons = [];
  tabs.forEach((tab, index) => {
    const btn = document.createElement('button');
    btn.style.cssText = `
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: var(--space-2) var(--space-3);
      font-size: var(--text-caption);
      font-weight: 700;
      border-radius: var(--radius-card);
      border: none;
      cursor: pointer;
      white-space: nowrap;
      transition: all var(--duration-fast) var(--ease-standard);
    `;
    
    // Icon Setup
    const iconSpan = document.createElement('span');
    if (tab.icon && tab.icon.trim().startsWith('<svg')) {
      iconSpan.className = 'custom-svg-icon';
      iconSpan.style.display = 'inline-flex';
      iconSpan.style.alignItems = 'center';
      iconSpan.style.justifyContent = 'center';
      iconSpan.style.width = '18px';
      iconSpan.style.height = '18px';
      iconSpan.style.verticalAlign = 'middle';
      iconSpan.innerHTML = tab.icon;
    } else {
      iconSpan.className = 'material-symbols-rounded';
      iconSpan.style.fontSize = '18px';
      iconSpan.textContent = tab.icon || '';
    }
    
    const labelSpan = document.createElement('span');
    labelSpan.textContent = tab.label;
    
    btn.append(iconSpan, labelSpan);

    const activateTab = () => {
      // Reset all buttons
      tabButtons.forEach(b => {
        b.style.background = 'transparent';
        b.style.color = 'var(--text-secondary)';
      });
      // Set active style
      btn.style.background = 'var(--color-primary)';
      btn.style.color = 'var(--text-on-primary)';

      // Show / hide content with animations
      studyTabContent.style.display = tab.id === 'study' ? 'flex' : 'none';
      aiTabContent.style.display = tab.id === 'ai' ? 'flex' : 'none';
      appearanceTabContent.style.display = tab.id === 'appearance' ? 'flex' : 'none';
      systemTabContent.style.display = tab.id === 'system' ? 'flex' : 'none';

      // Animation effect
      const currentActiveContent = tab.id === 'study' ? studyTabContent :
                                   tab.id === 'ai' ? aiTabContent :
                                   tab.id === 'appearance' ? appearanceTabContent : systemTabContent;
      currentActiveContent.style.opacity = '0';
      currentActiveContent.style.transform = 'translateY(10px)';
      currentActiveContent.style.transition = 'opacity 0.25s ease-out, transform 0.25s ease-out';
      
      requestAnimationFrame(() => {
        currentActiveContent.style.opacity = '1';
        currentActiveContent.style.transform = 'translateY(0)';
      });
    };

    btn.addEventListener('click', activateTab);
    tabContainer.appendChild(btn);
    tabButtons.push(btn);

    // Default activate first tab
    if (index === 0) {
      btn.style.background = 'var(--color-primary)';
      btn.style.color = 'var(--text-on-primary)';
    } else {
      btn.style.background = 'transparent';
      btn.style.color = 'var(--text-secondary)';
    }
  });

  contentWrap.append(studyTabContent, aiTabContent, appearanceTabContent, systemTabContent);
  wrap.append(tabContainer, contentWrap);
}



/**
 * Global Search page render function — Phase 12.
 */
export async function renderSearch(container) {
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%; max-width:var(--max-content-w); margin:0 auto; padding-bottom:var(--space-4); text-align:right;';
  container.appendChild(wrap);

  // 1. Header with title and descriptive icon
  const header = document.createElement('div');
  header.style.cssText = 'display:flex; align-items:center; gap:var(--space-2); margin-bottom:var(--space-2);';
  
  const headerIcon = document.createElement('span');
  headerIcon.className = 'material-symbols-rounded';
  headerIcon.style.cssText = 'font-size:32px; color:var(--color-primary);';
  headerIcon.textContent = 'manage_search';

  const title = document.createElement('h2');
  title.style.cssText = 'font-size:var(--text-title); font-weight:800; color:var(--text-primary); margin:0;';
  title.textContent = 'جستجوی سراسری سیستم';

  header.append(headerIcon, title);
  wrap.appendChild(header);

  // 2. Search container & results container
  const resultsContainer = document.createElement('div');
  resultsContainer.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-3); width:100%; min-height: 200px;';

  const searchBar = createSearchBar({
    placeholder: 'عنوان دسته، متن فلش‌کارت یا برچسب را جستجو کنید...',
    onSearch: async (val) => {
      await performSearch(val);
    }
  });
  wrap.appendChild(searchBar);
  wrap.appendChild(resultsContainer);

  // Focus input automatically
  const inputEl = searchBar.querySelector('input');
  if (inputEl) {
    setTimeout(() => inputEl.focus(), 100);
  }

  // Initial state rendering
  renderInitialState();

  function renderInitialState() {
    resultsContainer.innerHTML = '';
    const stateBox = createEmptyState({
      icon: 'search',
      title: 'آماده جستجو...',
      desc: 'عبارت مورد نظر خود را در فیلد بالا بنویسید تا دسته‌ها و فلش‌کارت‌های منطبق با آن بلافاصله نمایش داده شوند.',
    });
    // Add quick tag suggestions or popular search keywords
    const suggs = document.createElement('div');
    suggs.style.cssText = 'display:flex; gap:var(--space-2); flex-wrap:wrap; justify-content:center; margin-top:var(--space-2);';
    
    const keywords = ['کنکور', 'انگلیسی', 'زیست', 'فرمول', 'عمومی', 'آزمون'];
    keywords.forEach(kw => {
      const btn = createButton({
        label: kw,
        variant: 'secondary',
        onClick: async () => {
          if (inputEl) {
            inputEl.value = kw;
            await performSearch(kw);
          }
        }
      });
      btn.style.cssText += '; border-radius: 20px; font-size:11px; padding: 2px 10px; height: 28px;';
      suggs.appendChild(btn);
    });
    
    stateBox.appendChild(suggs);
    resultsContainer.appendChild(stateBox);
  }

  async function performSearch(val) {
    if (!val || !val.trim()) {
      renderInitialState();
      return;
    }

    resultsContainer.innerHTML = '';
    const spinner = createLoadingInline ? createLoadingInline('در حال جستجو و مطابقت‌دهی...') : document.createElement('div');
    spinner.style.padding = 'var(--space-4) 0';
    spinner.style.textAlign = 'center';
    resultsContainer.appendChild(spinner);

    try {
      const { globalSearch } = await import('../core/search.js');
      const { categories, flashcards } = await globalSearch(val);

      resultsContainer.innerHTML = '';

      if (categories.length === 0 && flashcards.length === 0) {
        resultsContainer.appendChild(
          createEmptyState({
            icon: 'search_off',
            title: 'نتیجه‌ای یافت نشد',
            desc: `هیچ دسته یا فلش‌کارتی متناسب با عبارت «${val}» در دیتابیس یافت نشد.`,
          })
        );
        return;
      }

      // 1. Render Categories matching
      if (categories.length > 0) {
        const catSection = document.createElement('div');
        catSection.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';

        const catTitle = document.createElement('h3');
        catTitle.style.cssText = 'font-size:14px; font-weight:800; color:var(--text-secondary); border-bottom:1.5px solid var(--border-soft); padding-bottom:6px; margin-top:var(--space-2); display:flex; align-items:center;';
        catTitle.innerHTML = `<span class="material-symbols-rounded" style="font-size:18px; color:var(--text-secondary); margin-left:6px;">folder</span> دسته‌های مطالعاتی منطبق <span style="font-size:11px; font-weight:600; color:var(--color-primary); padding:2px 8px; border-radius:10px; background:var(--color-primary-soft); margin-right:6px;">${categories.length.toLocaleString('fa-IR')} دسته</span>`;
        catSection.appendChild(catTitle);

        const catList = document.createElement('div');
        catList.style.cssText = 'display:grid; grid-template-columns:1fr; gap:var(--space-2);';

        for (const cat of categories) {
          const cardsCount = (await flashcardRepository.getByIndex('categoryId', cat.id)).filter(c => !c.deleted).length;
          
          const catCard = createCard({
            title: cat.title,
            desc: cat.description || 'بدون توضیحات',
            onClick: () => router.navigate('category', cat.id)
          });
          catCard.style.borderLeft = `4px solid ${cat.themeColor || '#3D6BFF'}`;
          
          const badge = document.createElement('span');
          badge.style.cssText = 'font-size:10px; font-weight:700; color:var(--text-secondary); background:var(--bg-card); border:1px solid var(--border-soft); padding:2px 8px; border-radius:12px; margin-right:auto;';
          badge.textContent = `${cardsCount.toLocaleString('fa-IR')} کارت`;
          catCard.appendChild(badge);

          catList.appendChild(catCard);
        }

        catSection.appendChild(catList);
        resultsContainer.appendChild(catSection);
      }

      // 2. Render Flashcards matching
      if (flashcards.length > 0) {
        const cardSection = document.createElement('div');
        cardSection.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2); margin-top:var(--space-2);';

        const cardTitle = document.createElement('h3');
        cardTitle.style.cssText = 'font-size:14px; font-weight:800; color:var(--text-secondary); border-bottom:1.5px solid var(--border-soft); padding-bottom:6px; display:flex; align-items:center;';
        cardTitle.innerHTML = `<span class="material-symbols-rounded" style="font-size:18px; color:var(--text-secondary); margin-left:6px;">style</span> فلش‌کارت‌های منطبق <span style="font-size:11px; font-weight:600; color:var(--color-primary); padding:2px 8px; border-radius:10px; background:var(--color-primary-soft); margin-right:6px;">${flashcards.length.toLocaleString('fa-IR')} کارت</span>`;
        cardSection.appendChild(cardTitle);

        const cardList = document.createElement('div');
        cardList.style.cssText = 'display:flex; flex-direction:column; gap:var(--space-2);';

        const cats = await categoryRepository.getAll();
        const categoriesMap = new Map(cats.map(c => [c.id, c]));

        for (const f of flashcards) {
          const frontText = f.frontContent.map(b => b.value).join(' ');
          const backText = f.backContent.map(b => b.value).join(' ');
          
          const cat = categoriesMap.get(f.categoryId);
          const catTitleText = cat ? cat.title : 'بدون دسته';
          const catColor = cat ? cat.themeColor : 'var(--color-primary)';

          const item = document.createElement('div');
          item.className = 'ds-card';
          item.style.cssText = `
            padding: var(--space-3);
            display: flex;
            flex-direction: column;
            gap: var(--space-2);
            border-right: 4px solid ${catColor};
            background: var(--bg-card);
            border-radius: var(--radius-card);
            box-shadow: var(--shadow-sm);
            cursor: pointer;
            transition: transform 0.15s ease, box-shadow 0.15s ease;
          `;
          item.addEventListener('mouseenter', () => {
            item.style.transform = 'translateY(-2px)';
            item.style.boxShadow = 'var(--shadow-md)';
          });
          item.addEventListener('mouseleave', () => {
            item.style.transform = 'translateY(0)';
            item.style.boxShadow = 'var(--shadow-sm)';
          });
          item.addEventListener('click', () => {
            router.navigate('category', f.categoryId);
          });

          const itemHeader = document.createElement('div');
          itemHeader.style.cssText = 'display:flex; justify-content:space-between; align-items:center;';

          const catBadge = document.createElement('span');
          catBadge.style.cssText = `font-size:10px; font-weight:800; color:white; background:${catColor}; padding:2px 8px; border-radius:8px;`;
          catBadge.textContent = catTitleText;

          const tagsRow = document.createElement('div');
          tagsRow.style.cssText = 'display:flex; gap:4px;';
          (f.tags || []).forEach(tag => {
            const tagBadge = document.createElement('span');
            tagBadge.style.cssText = 'font-size:9px; font-weight:700; color:var(--text-secondary); background:var(--bg-card); border:1px solid var(--border-soft); padding:1px 6px; border-radius:6px;';
            tagBadge.textContent = `#${tag}`;
            tagsRow.appendChild(tagBadge);
          });

          itemHeader.append(catBadge, tagsRow);

          const frontVal = document.createElement('div');
          frontVal.style.cssText = 'font-size:13px; font-weight:700; color:var(--text-primary); margin-top:4px;';
          frontVal.textContent = `سوال: ${frontText}`;

          const backVal = document.createElement('div');
          backVal.style.cssText = 'font-size:12px; color:var(--text-secondary);';
          backVal.textContent = `پاسخ: ${backText}`;

          item.append(itemHeader, frontVal, backVal);
          cardList.appendChild(item);
        }

        cardSection.appendChild(cardList);
        resultsContainer.appendChild(cardSection);
      }

    } catch (e) {
      console.error(e);
      resultsContainer.innerHTML = '';
      resultsContainer.appendChild(
        createErrorState({
          message: `مشکلی در پردازش جستجو پیش آمد: ${e.message}`,
          onRetry: () => performSearch(val),
        })
      );
    }
  }
}
