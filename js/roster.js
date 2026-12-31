/**
 * 나이스 '반편성내역' PDF에서 학년, 반, 번호, 성명, 생년월일만 읽는다.
 * 성별, 기준성적, 이전학적, 특이사항 열의 글자는 결과에 담지 않는다.
 */
(function () {
  'use strict';

  const LINE_TOLERANCE = 2.5;
  const FIELDS = ['grade', 'class', 'number', 'name', 'birth'];
  const FIELD_LABELS = { grade: '학년', class: '반', number: '번호', name: '성명', birth: '생년월일' };

  const center = (item) => item.x + item.width / 2;

  /** 머리글 글자의 위치로 다섯 열의 가운데 x좌표를 찾는다. */
  function findColumns(items) {
    for (const name of items.filter((it) => it.str === '성명')) {
      const header = items.filter((it) => Math.abs(it.y - name.y) < 20);
      // '이전학적' 아래에도 학년, 반, 번호가 있으므로 성명 왼쪽의 것만 쓴다.
      const leftOfName = (label) => header.find((it) => it.str === label && center(it) < center(name));
      const found = {
        grade: leftOfName('학년'),
        class: leftOfName('반'),
        number: leftOfName('번호'),
        name,
        birth: header.find((it) => it.str === '생년월일' && center(it) > center(name)),
      };
      if (FIELDS.some((f) => !found[f])) continue;

      const centers = Object.fromEntries(FIELDS.map((f) => [f, center(found[f])]));
      const next = header.map(center).filter((x) => x > centers.birth + 1);
      // 생년월일 바로 다음 열(성별)과의 중간부터는 읽지 않는다.
      const limit = next.length ? (centers.birth + Math.min(...next)) / 2 : centers.birth + 40;
      return { centers, limit, headerY: name.y };
    }
    return null;
  }

  function columnOf(item, { centers, limit }) {
    const x = center(item);
    if (x >= limit) return null;
    return FIELDS.reduce((a, b) => (Math.abs(x - centers[b]) < Math.abs(x - centers[a]) ? b : a));
  }

  /** 조각을 이어 이름을 만든다. 한글끼리는 붙이고, 로마자 이름은 한 칸 띄운다. */
  function joinName(parts) {
    let out = '';
    for (const part of parts.flatMap((p) => p.split(/\s+/)).filter(Boolean)) {
      if (out && !(/[가-힣]$/.test(out) && /^[가-힣]/.test(part))) out += ' ';
      out += part;
    }
    return out;
  }

  function groupLines(items) {
    const lines = [];
    for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - it.y) <= LINE_TOLERANCE) last.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    }
    for (const line of lines) line.items.sort((a, b) => a.x - b.x);
    return lines;
  }

  /**
   * 칸 안에서 줄바꿈된 이름은 행 가운데 기준으로 위아래에 배치된다.
   * 각 행의 높이와 비슷한 높이에 있는 줄들을 묶어 한 학생의 이름으로 처리한다.
   */
  function assignNames(nameItems, rowYs) {
    const lines = groupLines(nameItems);
    let start = 0;
    return rowYs.map((rowY) => {
      let best = null;
      for (let from = start; from < lines.length && lines[from].y >= rowY - LINE_TOLERANCE; from++) {
        let sum = 0;
        for (let to = from; to < lines.length; to++) {
          sum += lines[to].y;
          const gap = Math.abs(sum / (to - from + 1) - rowY);
          if (gap <= LINE_TOLERANCE && (!best || to - from > best.to - best.from)) best = { from, to };
          if (sum / (to - from + 1) < rowY - LINE_TOLERANCE) break;
        }
        if (best) break;
      }
      if (!best) return '';
      start = best.to + 1;
      return joinName(lines.slice(best.from, best.to + 1).flatMap((l) => l.items.map((it) => it.str)));
    });
  }

  /** '2012.01.31.'을 '20120131'로 바꾼다. 달력에 없는 날짜면 null. */
  function toBirthDigits(text) {
    const m = text.replace(/\s+/g, '').match(/^(\d{4})[.\-/]?(\d{1,2})[.\-/]?(\d{1,2})\.?$/);
    if (!m) return null;
    const [y, mo, d] = m.slice(1).map(Number);
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
    return `${y}${String(mo).padStart(2, '0')}${String(d).padStart(2, '0')}`;
  }

  const toNumber = (text, pattern) => {
    const m = text.replace(/\s+/g, '').match(pattern);
    return m ? Number(m[1]) : null;
  };

  /** 한 쪽의 글자 조각({str, x, y, width})에서 학생 목록을 만든다. 표가 없으면 null. */
  function parsePage(rawItems, page) {
    const items = rawItems.map((it) => ({ ...it, str: it.str.trim() })).filter((it) => it.str);
    const columns = findColumns(items);
    if (!columns) return null;

    const cells = Object.fromEntries(FIELDS.map((f) => [f, []]));
    for (const it of items) {
      if (it.y >= columns.headerY - 12) continue;
      const field = columnOf(it, columns);
      if (field) cells[field].push(it);
    }

    // 학년 또는 생년월일이 있는 줄을 학생 한 명의 행으로 본다.
    const anchors = [
      ...cells.grade.filter((it) => /^\d+\s*학년$/.test(it.str)),
      ...cells.birth.filter((it) => /^\d{4}\s*[.\-/]\s*\d/.test(it.str)),
    ];
    const rowYs = groupLines(anchors).map((line) => line.y);
    const names = assignNames(cells.name, rowYs);

    return rowYs.map((y, i) => {
      const text = (field) =>
        cells[field]
          .filter((it) => Math.abs(it.y - y) <= LINE_TOLERANCE)
          .sort((a, b) => a.x - b.x)
          .map((it) => it.str)
          .join('');
      return {
        page,
        grade: toNumber(text('grade'), /^(\d+)학년$/),
        class: toNumber(text('class'), /^(\d+)반?$/),
        number: toNumber(text('number'), /^(\d+)번?$/),
        name: names[i],
        birth: toBirthDigits(text('birth')),
      };
    });
  }

  const missingFields = (s) => FIELDS.filter((f) => s[f] === null || s[f] === '');

  function describe(s) {
    if (s.class !== null && s.number !== null) return `${s.class}반 ${s.number}번 ${s.name}`.trim();
    return `${s.page}쪽 ${s.name || '이름 없는 행'}`;
  }

  /** 사용자가 원본과 대조해야 할 내용을 문장으로 돌려준다. */
  function findIssues(students, pagesWithoutTable) {
    const issues = pagesWithoutTable.map((p) => `${p}쪽에서 학생 표를 찾지 못했습니다.`);
    const classes = new Map();
    for (const s of students) {
      const missing = missingFields(s);
      if (missing.length) {
        issues.push(`${describe(s)}: ${missing.map((f) => FIELD_LABELS[f]).join(', ')} 칸을 읽지 못해 비워 둡니다.`);
      }
      if (s.class === null || s.number === null) continue;
      if (!classes.has(s.class)) classes.set(s.class, new Set());
      const numbers = classes.get(s.class);
      if (numbers.has(s.number)) issues.push(`${s.class}반 ${s.number}번이 두 번 이상 나옵니다.`);
      numbers.add(s.number);
    }
    for (const [cls, numbers] of [...classes].sort((a, b) => a[0] - b[0])) {
      const max = Math.max(...numbers);
      if (max > 200) continue;
      const gaps = [];
      for (let n = 1; n < max; n++) if (!numbers.has(n)) gaps.push(n);
      if (gaps.length) issues.push(`${cls}반에 ${gaps.join(', ')}번이 없습니다. 원본에도 없는지 확인하세요.`);
    }
    return issues;
  }

  function summarize(pages) {
    const students = [];
    const pagesWithoutTable = [];
    pages.forEach((items, i) => {
      const rows = parsePage(items, i + 1);
      if (rows) students.push(...rows);
      else pagesWithoutTable.push(i + 1);
    });
    if (!students.length) {
      const hasText = pages.some((items) => items.some((it) => it.str.trim()));
      throw new Error(
        hasText
          ? '학년, 반, 번호, 성명, 생년월일이 있는 표를 찾지 못했습니다. 반편성내역 PDF인지 확인하세요.'
          : '글자가 없는 PDF입니다. 스캔본 대신 나이스에서 저장한 PDF를 넣으세요.'
      );
    }
    return { students, issues: findIssues(students, pagesWithoutTable) };
  }

  /** PDF 파일 내용(ArrayBuffer)을 읽어 { students, issues } 를 돌려준다. */
  async function readPdf(buffer) {
    const task = PdfReader.openPdf(new Uint8Array(buffer));
    try {
      const doc = await task.promise;
      const pages = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const content = await (await doc.getPage(n)).getTextContent();
        pages.push(
          content.items
            .filter((it) => typeof it.str === 'string')
            .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], width: it.width }))
        );
      }
      return summarize(pages);
    } catch (error) {
      if (error?.name === 'PasswordException') {
        throw new Error('암호가 걸린 PDF입니다. 암호를 해제한 파일을 넣으세요.');
      }
      if (error?.name === 'InvalidPDFException') {
        throw new Error('PDF로 열 수 없는 파일입니다. 파일이 손상되지 않았는지 확인하세요.');
      }
      throw error;
    } finally {
      await task.destroy();
    }
  }

  globalThis.Roster = { readPdf, summarize, missingFields };
})();
