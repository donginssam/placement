/** 반배정 서식의 2행부터 이름, 생년월일, 학년, 반, 번호를 채운 xlsx를 만든다. */
(function () {
  'use strict';

  const SHEET = 'xl/worksheets/sheet1.xml';
  const STRINGS = 'xl/sharedStrings.xml';
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const NUMERIC_COLUMNS = { B: 'birth', C: 'grade', D: 'class', E: 'number' };
  const isAvailable = () => typeof globalThis.JSZip?.loadAsync === 'function';

  const escapeXml = (text) =>
    text
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  function numericCell(ref, value) {
    // s="1"은 서식에서 잠금이 풀린 입력 칸 모양이다.
    return value === null
      ? `<c r="${ref}" s="1"/>`
      : `<c r="${ref}" s="1"><v>${Number(value)}</v></c>`;
  }

  async function build(students, type = 'blob') {
    const zip = await JSZip.loadAsync(XLSX_TEMPLATE_BASE64, { base64: true });
    const [sheetXml, stringsXml] = await Promise.all([
      zip.file(SHEET).async('string'),
      zip.file(STRINGS).async('string'),
    ]);

    const headerCount = (stringsXml.match(/<si>/g) || []).length;
    const names = [];
    const rows = students.map((student, index) => {
      const row = index + 2;
      let nameCell = `<c r="A${row}" s="1"/>`;
      if (student.name) {
        nameCell = `<c r="A${row}" s="1" t="s"><v>${headerCount + names.length}</v></c>`;
        names.push(`<si><t>${escapeXml(student.name)}</t></si>`);
      }
      const numberCells = Object.entries(NUMERIC_COLUMNS)
        .map(([column, field]) => numericCell(`${column}${row}`, student[field]))
        .join('');
      return `<row r="${row}" spans="1:5">${nameCell}${numberCells}</row>`;
    });

    const total = headerCount + names.length;
    // 바꿀 내용에 '$'가 있어도 그대로 들어가도록 함수로 넘긴다.
    zip.file(
      SHEET,
      sheetXml
        .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:E${students.length + 1}"/>`)
        .replace('</sheetData>', () => `${rows.join('')}</sheetData>`)
    );
    zip.file(
      STRINGS,
      stringsXml
        .replace(/count="\d+" uniqueCount="\d+"/, `count="${total}" uniqueCount="${total}"`)
        .replace('</sst>', () => `${names.join('')}</sst>`)
    );
    return zip.generateAsync({ type, mimeType: MIME, compression: 'DEFLATE' });
  }

  globalThis.Workbook = { build, isAvailable };
})();
