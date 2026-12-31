(function () {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const slotTemplate = $('#grade-slot');
  const saveButton = $('#save');
  const saveNote = $('#save-note');
  const sheetBody = $('#sheet-body');
  const sheetEmpty = $('#sheet-empty');
  const fields = ['name', 'birth', 'grade', 'class', 'number'];
  let saving = false;

  function el(tag, text = '', className = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    return node;
  }

  const readySlots = () => slots.filter(({ state }) => state.status === 'ready');
  const compareNumbers = (a, b) => (a ?? Infinity) - (b ?? Infinity) || 0;

  /** 저장될 순서(학년, 반, 번호)대로 정렬한 전체 학생 */
  function sortedStudents(ready) {
    return ready.flatMap(({ state }) =>
      [...state.students].sort(
        (a, b) => compareNumbers(a.class, b.class) || compareNumbers(a.number, b.number)
      )
    );
  }

  function renderSlot({ root, state, pick, clear }) {
    const { status, fileName = '', students = [], issues = [], message } = state;
    root.dataset.status = status;
    $('.slot-file', root).textContent = fileName;
    $('.slot-message', root).textContent = {
      empty: 'PDF를 끌어다 놓거나 선택하세요.',
      reading: '읽는 중입니다.',
      error: message,
      ready: `${students.length}명을 읽었습니다.`,
    }[status];
    pick.textContent = status === 'empty' ? 'PDF 선택' : '다른 PDF 선택';
    clear.hidden = status === 'empty';

    const box = $('.slot-issues', root);
    box.hidden = !issues.length;
    $('summary', box).textContent = `확인할 내용 ${issues.length}건`;
    $('ul', box).replaceChildren(...issues.map((text) => el('li', text)));
  }

  function renderSheet(students) {
    sheetEmpty.hidden = students.length > 0;
    const fragment = document.createDocumentFragment();
    students.forEach((student, index) => {
      const row = el('tr');
      row.dataset.grade = student.grade ?? '';
      const head = el('th', index + 2);
      head.scope = 'row';
      row.append(head);
      for (const field of fields) {
        const value = student[field];
        const missing = value === null || value === '';
        row.append(el('td', missing ? '읽지 못함' : value, missing ? 'missing' : ''));
      }
      fragment.append(row);
    });
    sheetBody.replaceChildren(fragment);
  }

  function renderSave(ready = readySlots()) {
    const count = ready.reduce((sum, { state }) => sum + state.students.length, 0);
    const reading = slots.some(({ state }) => state.status === 'reading');
    const canBuildWorkbook = Workbook.isAvailable();
    saveButton.disabled = !count || reading || saving || !canBuildWorkbook;

    if (!canBuildWorkbook) {
      saveNote.textContent = '엑셀 저장에 필요한 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로 고침하세요.';
      return;
    }
    if (!count) {
      saveNote.textContent = '한 학년만 넣어도 저장할 수 있습니다.';
      return;
    }
    const grades = ready.map(({ grade }) => grade).join(', ');
    const issueCount = ready.reduce((sum, { state }) => sum + state.issues.length, 0);
    const summary = `${grades}학년 ${count}명을 한 파일로 저장합니다.`;
    saveNote.textContent = issueCount ? `${summary} 확인할 내용이 ${issueCount}건 있습니다.` : summary;
  }

  function update(slot, state) {
    slot.state = state;
    renderSlot(slot);
    const ready = readySlots();
    renderSheet(sortedStudents(ready));
    renderSave(ready);
  }

  async function loadFile(slot, file) {
    const { grade } = slot;
    const fileName = file.name;
    const state = { status: 'reading', fileName };
    update(slot, state);
    try {
      const { students, issues } = await Roster.readPdf(await file.arrayBuffer());
      if (slot.state !== state) return;
      const found = [...new Set(students.map((s) => s.grade).filter((g) => g !== null))].sort();
      if (found.length !== 1 || found[0] !== grade) {
        throw new Error(
          found.length
            ? `입력하신 PDF는 ${found.join(', ')}학년 명단입니다. ${grade}학년 PDF를 넣어 주세요.`
            : '학년을 읽지 못했습니다. 반편성내역 PDF인지 확인하세요.'
        );
      }
      update(slot, { status: 'ready', fileName, students, issues });
    } catch (error) {
      console.error(error);
      if (slot.state === state) {
        const message = error?.message || 'PDF를 읽지 못했습니다.';
        update(slot, { status: 'error', fileName, message });
      }
    }
  }

  async function save() {
    const ready = readySlots();
    const grades = ready.map(({ grade }) => grade).join('-');
    saving = true;
    renderSave(ready);
    let message;
    try {
      const blob = await Workbook.build(sortedStudents(ready));
      const url = URL.createObjectURL(blob);
      const link = el('a');
      link.href = url;
      link.download = `반배정_${grades}학년.xlsx`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      console.error(error);
      message = '엑셀 파일을 만들지 못했습니다. 페이지를 새로 고친 뒤 다시 시도하세요.';
    } finally {
      saving = false;
      renderSave();
      if (message) saveNote.textContent = message;
    }
  }

  function createSlot(grade) {
    const root = slotTemplate.content.firstElementChild.cloneNode(true);
    const title = $('h2', root);
    const input = $('input', root);
    const pick = $('.slot-pick', root);
    const clear = $('.slot-clear', root);
    const slot = { grade, root, pick, clear, state: { status: 'empty' } };
    title.id = `slot-${grade}`;
    title.textContent = `${grade}학년`;
    root.dataset.grade = grade;
    root.setAttribute('aria-labelledby', title.id);
    input.setAttribute('aria-label', `${title.textContent} PDF`);
    pick.setAttribute('aria-describedby', title.id);
    clear.setAttribute('aria-describedby', title.id);

    pick.addEventListener('click', () => input.click());
    clear.addEventListener('click', () => {
      update(slot, { status: 'empty' });
      pick.focus();
    });
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (file) loadFile(slot, file);
      input.value = '';
    });
    root.addEventListener('dragover', () => root.classList.add('is-over'));
    root.addEventListener('dragleave', (event) => {
      if (!root.contains(event.relatedTarget)) root.classList.remove('is-over');
    });
    root.addEventListener('drop', (event) => {
      root.classList.remove('is-over');
      const file = event.dataTransfer.files[0];
      if (file) loadFile(slot, file);
    });
    renderSlot(slot);
    slotTemplate.before(root);
    return slot;
  }

  const slots = [1, 2, 3].map(createSlot);

  // 칸 밖에 놓아도 브라우저가 PDF를 열며 페이지를 떠나지 않게 한다.
  for (const type of ['dragover', 'drop']) window.addEventListener(type, (event) => event.preventDefault());

  saveButton.addEventListener('click', save);
  renderSave();
})();
