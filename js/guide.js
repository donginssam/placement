/** 처음 접속하면 사용법을 단계별로 보여준다. 한 번 닫으면 버튼을 눌러야 다시 열린다. */
(function () {
  'use strict';

  const SEEN_KEY = 'placement-guide-seen';
  const dialog = document.querySelector('#guide');
  const steps = [...dialog.querySelectorAll('.guide-step')];
  const prev = document.querySelector('#guide-prev');
  const next = document.querySelector('#guide-next');
  let current = 0;

  function show(index) {
    current = index;
    steps.forEach((step, i) => (step.hidden = i !== index));
    document.querySelector('#guide-progress').textContent = `${steps.length}단계 중 ${index + 1}단계`;
    prev.hidden = index === 0;
    next.textContent = index === steps.length - 1 ? '시작하기' : '다음';
  }

  function open() {
    show(0);
    dialog.showModal();
    next.focus();
  }

  // 저장소를 막아 둔 브라우저에서도 페이지는 그대로 동작해야 한다.
  function wasSeen() {
    try {
      return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  }

  dialog.addEventListener('close', () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // 기억하지 못하면 다음 접속 때 다시 보여준다.
    }
  });
  prev.addEventListener('click', () => {
    show(current - 1);
    next.focus();
  });
  next.addEventListener('click', () => (current === steps.length - 1 ? dialog.close() : show(current + 1)));
  document.querySelector('#guide-close').addEventListener('click', () => dialog.close());
  document.querySelector('#guide-open').addEventListener('click', open);

  if (!wasSeen()) open();
})();
