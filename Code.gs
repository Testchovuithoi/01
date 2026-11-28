/**
 * Tự động hóa gửi thông tin chuyển khoản và đối soát minh chứng.
 *
 * Cài trigger loại "From spreadsheet" -> "On form submit" cho cả hai hàm:
 *   - xuLyDangKy: Form đăng ký ghi vào Sheet_DangKy.
 *   - xuLyMinhChung: Form minh chứng ghi vào Sheet_MinhChung.
 *
 * Thông tin tài khoản và URL Form 2 chỉ được đọc từ Script Properties.
 */

const CONFIG = Object.freeze({
  SHEETS: Object.freeze({
    REGISTRATION: 'Sheet_DangKy',
    PROOF: 'Sheet_MinhChung'
  }),

  // Chỉ số cột tính từ 1. Sửa tại đây nếu thứ tự cột của bảng thay đổi.
  REGISTRATION_COLUMNS: Object.freeze({
    TIMESTAMP: 1,
    NAME: 2,
    EMAIL: 3,
    STUDENT_ID: 4,
    PHONE: 5,
    STUDY_TYPE: 6,
    COURSES: 7,
    TRANSFER_CODE: 8,
    COURSE_COUNT: 9,
    TOTAL_AMOUNT: 10,
    PAYMENT_STATUS: 11,
    PROOF_URL: 12
  }),

  PROOF_COLUMNS: Object.freeze({
    TIMESTAMP: 1,
    TRANSFER_CODE: 2,
    STUDENT_ID_OR_PHONE: 3,
    COURSES: 4,
    PROOF_URL: 5,
    RECONCILIATION_NOTE: 6
  }),

  PRICE_PER_COURSE: 69000,
  SOFT_STUDY_LABEL: 'Bản mềm',
  FREE_STATUS: 'Học miễn phí',
  WAITING_PAYMENT_STATUS: 'Chờ thanh toán',
  WAITING_TREASURER_STATUS: 'Chờ Thủ quỹ duyệt',
  COURSE_REVIEW_STATUS: 'Cần kiểm tra lại khóa học',
  EMAIL_RETRY_STATUS_PREFIX: 'Lỗi gửi email:',

  COLORS: Object.freeze({
    ERROR: '#f4cccc',
    WARNING: '#fff2cc',
    MATCHED: '#d9ead3'
  }),

  RANDOM_SUFFIX_LENGTH: 3,
  RANDOM_ALPHABET: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  LOCK_TIMEOUT_MS: 30000,
  VIETQR_IMAGE_BASE: 'https://img.vietqr.io/image/'
});

const SCRIPT_PROPERTY_KEYS = Object.freeze({
  BANK_ID: 'BANK_ID',
  ACCOUNT_NO: 'ACCOUNT_NO',
  ACCOUNT_NAME: 'ACCOUNT_NAME',
  PROOF_FORM_URL: 'LINK_FORM_MINH_CHUNG'
});

/**
 * Xử lý một phản hồi mới từ Form đăng ký.
 * Yêu cầu trigger cài đặt từ bảng tính (Spreadsheet form-submit trigger).
 *
 * @param {Object} e Sự kiện do trigger của Google Sheets truyền vào.
 */
function xuLyDangKy(e) {
  let context = null;
  let lock = null;
  let lockAcquired = false;
  let stage = 'đọc sự kiện';

  try {
    context = getSubmissionContext_(e, CONFIG.SHEETS.REGISTRATION);
    if (!context || context.row < 2) return;

    lock = LockService.getScriptLock();
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    stage = 'đọc dòng đăng ký';
    const columns = CONFIG.REGISTRATION_COLUMNS;
    const rowValues = context.sheet
      .getRange(context.row, 1, 1, columns.PROOF_URL)
      .getValues()[0];

    const studyType = cleanText_(rowValues[columns.STUDY_TYPE - 1]);
    if (studyType !== CONFIG.SOFT_STUDY_LABEL) {
      context.sheet.getRange(context.row, columns.PAYMENT_STATUS)
        .setValue(CONFIG.FREE_STATUS);
      return;
    }

    const studentName = cleanText_(rowValues[columns.NAME - 1]);
    const email = cleanText_(rowValues[columns.EMAIL - 1]);
    const studentId = cleanText_(rowValues[columns.STUDENT_ID - 1]);
    const rawCourses = rowValues[columns.COURSES - 1];
    const courses = splitCourses_(rawCourses);

    if (!studentName || !email || !studentId) {
      context.sheet.getRange(context.row, columns.PAYMENT_STATUS)
        .setValue('Lỗi: Thiếu họ tên, email hoặc MSSV');
      return;
    }
    if (!isValidEmail_(email)) {
      context.sheet.getRange(context.row, columns.PAYMENT_STATUS)
        .setValue('Lỗi: Email không hợp lệ');
      return;
    }
    if (courses.length === 0) {
      context.sheet.getRange(context.row, columns.PAYMENT_STATUS)
        .setValue('Lỗi: Chưa có khóa học đăng ký');
      return;
    }

    stage = 'đọc Script Properties';
    const properties = readRequiredProperties_();
    const courseCount = courses.length;
    const totalAmount = courseCount * CONFIG.PRICE_PER_COURSE;

    const previousCode = normalizeTransferCode_(rowValues[columns.TRANSFER_CODE - 1]);
    const previousStatus = cleanText_(rowValues[columns.PAYMENT_STATUS - 1]);
    let transferCode = previousCode;

    // Tránh gửi lại email nếu cùng một dòng đã xử lý thành công trước đó.
    // Dòng có lỗi gửi email được phép chạy lại và dùng lại đúng mã đã tạo.
    if (transferCode && previousStatus &&
        previousStatus !== 'Đang gửi email' &&
        previousStatus.indexOf('Lỗi') !== 0) {
      return;
    }

    stage = 'tạo mã chuyển khoản';
    if (transferCode) {
      if (!/^[A-Z0-9-]+$/.test(transferCode)) {
        throw new Error('Mã chuyển khoản có sẵn chứa ký tự không hợp lệ.');
      }
      assertCodeUnique_(context.sheet, context.row, transferCode, columns.TRANSFER_CODE);
    } else {
      transferCode = generateUniqueTransferCode_(
        context.sheet,
        context.row,
        studentId,
        columns.TRANSFER_CODE
      );
    }

    // Ghi trạng thái trước khi gửi để nếu gửi lỗi, catch có thể đánh dấu rõ ràng.
    context.sheet.getRange(context.row, columns.TRANSFER_CODE, 1, 4)
      .setValues([[
        transferCode,
        courseCount,
        totalAmount,
        'Đang gửi email'
      ]]);

    stage = 'tạo QR và email';
    const qrUrl = buildVietQrUrl_(properties, totalAmount, transferCode);
    const htmlBody = buildRegistrationEmailHtml_(
      studentName,
      courses,
      courseCount,
      totalAmount,
      transferCode,
      qrUrl,
      properties.proofFormUrl
    );
    const plainBody = buildRegistrationEmailText_(
      studentName,
      courses,
      courseCount,
      totalAmount,
      transferCode,
      qrUrl,
      properties.proofFormUrl
    );

    stage = 'gửi email';
    MailApp.sendEmail({
      to: email,
      subject: 'Thông tin thanh toán học phí - ' + transferCode,
      body: plainBody,
      htmlBody: htmlBody,
      name: 'Thông báo học phí'
    });

    context.sheet.getRange(context.row, columns.PAYMENT_STATUS)
      .setValue(CONFIG.WAITING_PAYMENT_STATUS);
  } catch (error) {
    const message = safeErrorMessage_(error);
    if (context) {
      try {
        const status = stage === 'gửi email'
          ? CONFIG.EMAIL_RETRY_STATUS_PREFIX + ' ' + message
          : 'Lỗi xử lý: ' + message;
        context.sheet.getRange(
          context.row,
          CONFIG.REGISTRATION_COLUMNS.PAYMENT_STATUS
        ).setValue(status.substring(0, 450));
      } catch (writeError) {
        console.error('Không ghi được trạng thái lỗi đăng ký: ' + safeErrorMessage_(writeError));
      }
    }
    console.error('xuLyDangKy thất bại ở bước ' + stage + ': ' + message);
    throw error;
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

/**
 * Xử lý một phản hồi mới từ Form nộp minh chứng.
 * Mã chuyển khoản và danh sách khóa học phải cùng khớp với đăng ký.
 *
 * @param {Object} e Sự kiện do trigger của Google Sheets truyền vào.
 */
function xuLyMinhChung(e) {
  let context = null;
  let lock = null;
  let lockAcquired = false;
  let stage = 'đọc sự kiện';

  try {
    context = getSubmissionContext_(e, CONFIG.SHEETS.PROOF);
    if (!context || context.row < 2) return;

    lock = LockService.getScriptLock();
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
    lockAcquired = true;

    stage = 'đọc dòng minh chứng';
    const proofColumns = CONFIG.PROOF_COLUMNS;
    const proofValues = context.sheet
      .getRange(context.row, 1, 1, proofColumns.RECONCILIATION_NOTE)
      .getValues()[0];
    const transferCode = normalizeTransferCode_(proofValues[proofColumns.TRANSFER_CODE - 1]);
    const submittedCourses = proofValues[proofColumns.COURSES - 1];
    const proofUrl = cleanText_(proofValues[proofColumns.PROOF_URL - 1]);

    const registrationSheet = context.spreadsheet.getSheetByName(CONFIG.SHEETS.REGISTRATION);
    if (!registrationSheet) {
      throw new Error('Không tìm thấy tab ' + CONFIG.SHEETS.REGISTRATION + '.');
    }

    if (!transferCode) {
      writeProofResult_(context.sheet, context.row,
        'Lỗi: Không tìm thấy mã chuyển khoản', CONFIG.COLORS.ERROR);
      return;
    }
    if (!proofUrl) {
      writeProofResult_(context.sheet, context.row,
        'Lỗi: Thiếu link ảnh minh chứng', CONFIG.COLORS.ERROR);
      return;
    }

    stage = 'tìm mã đăng ký';
    const regColumns = CONFIG.REGISTRATION_COLUMNS;
    const registrationLastRow = registrationSheet.getLastRow();
    if (registrationLastRow < 2) {
      writeProofResult_(context.sheet, context.row,
        'Lỗi: Không tìm thấy mã chuyển khoản', CONFIG.COLORS.ERROR);
      return;
    }

    const codes = registrationSheet
      .getRange(2, regColumns.TRANSFER_CODE, registrationLastRow - 1, 1)
      .getValues();
    const matchingRows = [];
    for (let index = 0; index < codes.length; index++) {
      if (normalizeTransferCode_(codes[index][0]) === transferCode) {
        matchingRows.push(index + 2);
      }
    }

    if (matchingRows.length === 0) {
      writeProofResult_(context.sheet, context.row,
        'Lỗi: Không tìm thấy mã chuyển khoản', CONFIG.COLORS.ERROR);
      return;
    }
    if (matchingRows.length > 1) {
      writeProofResult_(context.sheet, context.row,
        'Lỗi: Mã chuyển khoản bị trùng trong Sheet_DangKy; cần kiểm tra thủ công',
        CONFIG.COLORS.ERROR);
      return;
    }

    const registrationRow = matchingRows[0];
    const registrationValues = registrationSheet
      .getRange(registrationRow, 1, 1, regColumns.PROOF_URL)
      .getValues()[0];
    const registeredCourses = registrationValues[regColumns.COURSES - 1];
    const coursesMatch = courseListsMatch_(registeredCourses, submittedCourses);

    stage = 'ghi kết quả đối soát';
    registrationSheet.getRange(registrationRow, regColumns.PROOF_URL)
      .setValue(proofUrl);

    if (!coursesMatch) {
      registrationSheet.getRange(registrationRow, regColumns.PAYMENT_STATUS)
        .setValue(CONFIG.COURSE_REVIEW_STATUS);
      writeProofResult_(context.sheet, context.row,
        'Cảnh báo: Khóa học nộp bill khác với đăng ký ban đầu', CONFIG.COLORS.WARNING);
      return;
    }

    registrationSheet.getRange(registrationRow, regColumns.PAYMENT_STATUS)
      .setValue(CONFIG.WAITING_TREASURER_STATUS);
    writeProofResult_(context.sheet, context.row,
      'Đã khớp mã - Chờ Thủ quỹ duyệt', CONFIG.COLORS.MATCHED);
  } catch (error) {
    const message = safeErrorMessage_(error);
    if (context) {
      try {
        writeProofResult_(context.sheet, context.row,
          'Lỗi xử lý: ' + message, CONFIG.COLORS.ERROR);
      } catch (writeError) {
        console.error('Không ghi được ghi chú lỗi minh chứng: ' + safeErrorMessage_(writeError));
      }
    }
    console.error('xuLyMinhChung thất bại ở bước ' + stage + ': ' + message);
    throw error;
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

/** Lấy sheet và dòng vừa gửi, đồng thời bỏ qua sự kiện từ tab khác. */
function getSubmissionContext_(e, expectedSheetName) {
  if (!e || !e.range || typeof e.range.getSheet !== 'function') {
    throw new Error('Thiếu sự kiện form-submit từ Google Sheets.');
  }
  const sheet = e.range.getSheet();
  if (sheet.getName() !== expectedSheetName) return null;
  return {
    sheet: sheet,
    spreadsheet: sheet.getParent(),
    row: e.range.getRow()
  };
}

/** Đọc và kiểm tra đủ bốn Script Properties cần thiết. */
function readRequiredProperties_() {
  const store = PropertiesService.getScriptProperties();
  const values = {
    bankId: cleanText_(store.getProperty(SCRIPT_PROPERTY_KEYS.BANK_ID)),
    accountNo: cleanText_(store.getProperty(SCRIPT_PROPERTY_KEYS.ACCOUNT_NO)),
    accountName: cleanText_(store.getProperty(SCRIPT_PROPERTY_KEYS.ACCOUNT_NAME)),
    proofFormUrl: cleanText_(store.getProperty(SCRIPT_PROPERTY_KEYS.PROOF_FORM_URL))
  };

  const missing = [];
  if (!values.bankId) missing.push(SCRIPT_PROPERTY_KEYS.BANK_ID);
  if (!values.accountNo) missing.push(SCRIPT_PROPERTY_KEYS.ACCOUNT_NO);
  if (!values.accountName) missing.push(SCRIPT_PROPERTY_KEYS.ACCOUNT_NAME);
  if (!values.proofFormUrl) missing.push(SCRIPT_PROPERTY_KEYS.PROOF_FORM_URL);
  if (missing.length) {
    throw new Error('Thiếu Script Properties: ' + missing.join(', '));
  }
  if (!/^https:\/\//i.test(values.proofFormUrl)) {
    throw new Error('LINK_FORM_MINH_CHUNG phải bắt đầu bằng https://');
  }
  if (!/^[A-Za-z0-9_-]+$/.test(values.bankId)) {
    throw new Error('BANK_ID chỉ được gồm chữ, số, dấu gạch ngang hoặc gạch dưới.');
  }
  if (!/^[A-Za-z0-9]+$/.test(values.accountNo)) {
    throw new Error('ACCOUNT_NO chỉ được gồm chữ và số.');
  }
  return values;
}

/** Tạo mã SDT26-MSSV-XXX, không có dấu cách/ký tự tiếng Việt. */
function generateUniqueTransferCode_(sheet, currentRow, studentId, codeColumn) {
  const safeStudentId = sanitizeForTransfer_(studentId);
  if (!safeStudentId) {
    throw new Error('MSSV không có chữ hoặc số để tạo mã chuyển khoản.');
  }

  const existingCodes = getExistingCodes_(sheet, currentRow, codeColumn);
  for (let attempt = 0; attempt < 100; attempt++) {
    let suffix = '';
    for (let position = 0; position < CONFIG.RANDOM_SUFFIX_LENGTH; position++) {
      const index = Math.floor(Math.random() * CONFIG.RANDOM_ALPHABET.length);
      suffix += CONFIG.RANDOM_ALPHABET.charAt(index);
    }
    const candidate = 'SDT26-' + safeStudentId + '-' + suffix;
    if (!existingCodes.has(candidate)) return candidate;
  }
  throw new Error('Không tạo được mã duy nhất sau nhiều lần thử; kiểm tra số đăng ký.');
}

/** Trả về mã hiện có của các dòng khác để ngăn sinh trùng khi trigger chạy song song. */
function getExistingCodes_(sheet, currentRow, codeColumn) {
  const codes = new Set();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return codes;
  const values = sheet.getRange(2, codeColumn, lastRow - 1, 1).getValues();
  for (let index = 0; index < values.length; index++) {
    const rowNumber = index + 2;
    if (rowNumber === currentRow) continue;
    const normalized = normalizeTransferCode_(values[index][0]);
    if (normalized) codes.add(normalized);
  }
  return codes;
}

function assertCodeUnique_(sheet, currentRow, code, codeColumn) {
  if (getExistingCodes_(sheet, currentRow, codeColumn).has(code)) {
    throw new Error('Mã chuyển khoản đã tồn tại ở một dòng đăng ký khác.');
  }
}

/** Dựng URL ảnh QR theo mẫu VietQR. */
function buildVietQrUrl_(properties, amount, transferCode) {
  const bankId = encodeURIComponent(properties.bankId);
  const accountNo = encodeURIComponent(properties.accountNo);
  const accountName = encodeURIComponent(properties.accountName);
  const addInfo = encodeURIComponent(transferCode);
  return CONFIG.VIETQR_IMAGE_BASE + bankId + '-' + accountNo +
    '-compact2.png?amount=' + encodeURIComponent(String(amount)) +
    '&addInfo=' + addInfo + '&accountName=' + accountName;
}

/** Tạo nội dung email HTML, escape dữ liệu học viên trước khi chèn vào HTML. */
function buildRegistrationEmailHtml_(name, courses, count, amount, code, qrUrl, proofFormUrl) {
  const safeName = htmlEscape_(name);
  const safeCourseList = courses.map(function(course) {
    return '<li>' + htmlEscape_(course) + '</li>';
  }).join('');
  const safeCode = htmlEscape_(code);
  const safeQrUrl = htmlEscape_(qrUrl);
  const safeFormUrl = htmlEscape_(proofFormUrl);
  const amountText = formatVnd_(amount);

  return [
    '<div style="font-family:Arial,sans-serif;color:#202124;max-width:640px;margin:auto;line-height:1.6">',
    '<h2 style="color:#174ea6">Thông tin thanh toán học phí</h2>',
    '<p>Chào <strong>' + safeName + '</strong>,</p>',
    '<p>Thông tin đăng ký của bạn:</p>',
    '<ul>' + safeCourseList + '</ul>',
    '<p><strong>Số khóa:</strong> ' + count + '<br>',
    '<strong>Đơn giá:</strong> ' + formatVnd_(CONFIG.PRICE_PER_COURSE) + ' x ' + count + '<br>',
    '<strong>Tổng tiền:</strong> <span style="font-size:20px;color:#b3261e"><strong>' + amountText + '</strong></span></p>',
    '<p>Vui lòng nhập chính xác mã sau vào nội dung chuyển khoản:</p>',
    '<p style="padding:12px;background:#f1f3f4;border-radius:6px;text-align:center">',
    '<code style="font-size:20px;font-weight:bold;letter-spacing:1px">' + safeCode + '</code></p>',
    '<p style="text-align:center"><img src="' + safeQrUrl + '" alt="Mã QR chuyển khoản" ',
    'style="width:280px;max-width:100%;height:auto;border:1px solid #dadce0;border-radius:8px"></p>',
    '<p>Sau khi chuyển khoản, mở Form bên dưới và tải ảnh biên lai để Thủ quỹ đối soát.</p>',
    '<p style="text-align:center;margin:28px 0"><a href="' + safeFormUrl + '" ',
    'style="display:inline-block;background:#1a73e8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:5px">',
    'Nộp ảnh minh chứng</a></p>',
    '<p>Nếu có sai sót trong thông tin, vui lòng liên hệ bộ phận phụ trách khóa học.</p>',
    '</div>'
  ].join('');
}

/** Phiên bản văn bản thuần cho các ứng dụng email không hiển thị HTML. */
function buildRegistrationEmailText_(name, courses, count, amount, code, qrUrl, proofFormUrl) {
  return [
    'Chào ' + name + ',',
    '',
    'Thông tin đăng ký: ' + courses.join(', '),
    'Số khóa: ' + count,
    'Đơn giá: ' + formatVnd_(CONFIG.PRICE_PER_COURSE) + ' x ' + count,
    'Tổng tiền: ' + formatVnd_(amount),
    'Mã chuyển khoản (nhập chính xác): ' + code,
    'Mã QR: ' + qrUrl,
    'Sau khi chuyển khoản, tải ảnh biên lai tại: ' + proofFormUrl
  ].join('\n');
}

/** Ghi ghi chú và tô màu toàn bộ dòng minh chứng. */
function writeProofResult_(sheet, row, note, color) {
  const columns = CONFIG.PROOF_COLUMNS;
  sheet.getRange(row, columns.RECONCILIATION_NOTE).setValue(note);
  sheet.getRange(row, 1, 1, columns.RECONCILIATION_NOTE).setBackground(color);
}

function splitCourses_(value) {
  if (Array.isArray(value)) {
    return value.map(cleanText_).filter(Boolean);
  }
  return cleanText_(value).split(',').map(cleanText_).filter(Boolean);
}

/** Chuẩn hóa bằng cách bỏ dấu, chuẩn hóa khoảng trắng và sắp xếp danh sách. */
function normalizeCourses_(value) {
  return splitCourses_(value).map(function(course) {
    return course.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }).sort();
}

function courseListsMatch_(registeredCourses, submittedCourses) {
  return JSON.stringify(normalizeCourses_(registeredCourses)) ===
    JSON.stringify(normalizeCourses_(submittedCourses));
}

function normalizeTransferCode_(value) {
  return cleanText_(value).replace(/\s+/g, '').toUpperCase();
}

function sanitizeForTransfer_(value) {
  return cleanText_(value).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function cleanText_(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function formatVnd_(value) {
  return String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
}

function htmlEscape_(value) {
  return String(value).replace(/[&<>"']/g, function(character) {
    const replacements = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return replacements[character];
  });
}

function safeErrorMessage_(error) {
  if (!error) return 'Lỗi không xác định';
  return cleanText_(error.message || error).substring(0, 350);
}
