const { createServiceError } = require('../modules/auth/authService');
function ensure(condition, status = 403, message = 'Thao tác không được phép hoặc dữ liệu đã thay đổi') {
  if (!condition) throw createServiceError(message, status);
}
module.exports={ensure};
