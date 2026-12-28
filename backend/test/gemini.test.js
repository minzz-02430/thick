const test = require('node:test');
const assert = require('node:assert/strict');
const gemini = require('../src/crm/gemini');

test('Gemini sends only one question, limits requests and handles gateway failure',async t=>{
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(()=>{ if(key!==undefined)process.env.GEMINI_API_KEY=key; else delete process.env.GEMINI_API_KEY; });
  const old = process.env.AI_GATEWAY_API_KEY;
  process.env.AI_GATEWAY_API_KEY='mock';
  t.after(()=>{ if(old===undefined)delete process.env.AI_GATEWAY_API_KEY; else process.env.AI_GATEWAY_API_KEY=old; });
  let payload;
  const fetchMock=t.mock.method(global,'fetch',async(url,options)=>{
    payload=JSON.parse(options.body);
    return {ok:true,json:async()=>({choices:[{message:{content:'5'}}]})};
  });
  const ask=question=>gemini({user:{id:1},body:{question,student:'private',history:['private']}},
    {status(n){this.code=n;return this},json(data){return this.code||data.data.reply}});
  for(const q of ['', 'HV-2026-0001','a@example.org','a'.repeat(1001)])await assert.rejects(ask(q),{statusCode:400});
  assert.equal(fetchMock.mock.callCount(),0);
  assert.equal(await ask('2+3'),'5');
  assert.equal(payload.model,'google/gemini-3.1-flash-lite');
  assert.equal(payload.messages.length,2);
  assert.equal(payload.messages[1].content,'2+3');
  assert.ok(!JSON.stringify(payload).includes('private'));
  process.env.GEMINI_API_KEY='mock-google';
  assert.equal(await ask('2+3'),'5');
  assert.equal(payload.model,'gemini-3.1-flash-lite');
  assert.equal(new URL(fetchMock.mock.calls[1].arguments[0]).hostname,'generativelanguage.googleapis.com');
  fetchMock.mock.mockImplementation(async()=>{throw Error('private')});
  for(let i=0;i<4;i++)assert.equal(await ask('2+3'),503);
  await assert.rejects(ask('2+3'),{statusCode:429});
});
