const { getVercelOidcToken } = require('@vercel/oidc');
const { ensure } = require('./errors');

// Per-user burst limit within the current function instance.
const usage = new Map();
async function gemini(req, res) {
  const question = req.body?.question;
  ensure(typeof question === 'string' && question.trim() && question.length <= 1000, 400, 'Nhập câu hỏi từ 1 đến 1.000 ký tự.');
  ensure(!/HV-\d|[\w.+-]+@[\w.-]+|(?:\d[ .-]?){9}/i.test(question), 400, 'Hãy bỏ mã học viên, email và số điện thoại trước khi hỏi Gemini.');
  const now = Date.now();
  for (const [id, entry] of usage) if (entry.until <= now) usage.delete(id);
  const limit = usage.get(req.user.id) || { count:0, until:now + 60000 };
  usage.set(req.user.id, limit);
  ensure(++limit.count <= 6, 429, 'Bạn vui lòng chờ một phút rồi hỏi tiếp.');
  try {
    // Both Google and Vercel expose the same chat completions protocol.
    const direct = process.env.GEMINI_API_KEY;
    const token = direct || process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken();
    const endpoint = direct ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
      : 'https://ai-gateway.vercel.sh/v1/chat/completions';
    const response = await fetch(endpoint, {
      method:'POST', signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:direct ? 'gemini-3.1-flash-lite' : 'google/gemini-3.1-flash-lite', max_tokens:650,
        messages:[
          {role:'system',content:'Trả lời ngắn gọn bằng tiếng Việt, văn bản thuần. Bạn chỉ giải đáp kiến thức chung. Không có quyền truy cập hồ sơ, xác nhận thông tin trung tâm hoặc thực hiện giao dịch. Không yêu cầu dữ liệu cá nhân. Với nghiệp vụ trung tâm, hướng dẫn dùng trợ lý nội bộ.'},
          {role:'user',content:question.trim()}
        ]
      })
    });
    const reply = response.ok && (await response.json()).choices?.[0]?.message?.content;
    if (typeof reply === 'string' && reply.trim()) return res.json({status:'success',data:{reply:reply.trim()}});
  } catch { /* Do not expose provider errors or tokens. */ }
  return res.status(503).json({status:'error',message:'Gemini tạm thời chưa khả dụng. Bạn vẫn có thể sử dụng trợ lý trung tâm.'});
}
module.exports = gemini;
