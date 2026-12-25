function ensure(condition, status = 403, message = 'Thao tác không được phép hoặc dữ liệu đã thay đổi') {
  if (!condition) throw Object.assign(new Error(message), {statusCode:status});
}
module.exports={ensure};
