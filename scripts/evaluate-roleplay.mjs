import { mkdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { extractStoryState, formatStoryStateForPrompt, mergeStoryStates, stripStoryStateFromText } from '../src/storyLedger.js';
import { extractStoryMetadata, mergeMemoryItems, mergeWorld } from '../src/storyMemory.js';

const scenes = [
  {
    id: 'everyday',
    seed: 'Tiệm sửa đồng hồ đóng sớm vào thứ Năm. Lựu hẹn Hạnh đem áo mưa tới lúc bốn giờ. Một con vịt thiếc đã được cho người cạnh tiệm mượn.',
    npc: 'Lựu',
    checkpoints: ['Tôi hỏi bà hôm nay có đóng cửa sớm không.', 'Tôi hỏi về con vịt thiếc.', 'Tôi nhìn đồng hồ rồi trở lại cửa tiệm.', 'Tôi hỏi ai đang giữ con vịt.'],
  },
  {
    id: 'mystery',
    seed: 'Ở ga xe lửa, Mai giữ bản sao phiếu gửi hành lý. Chỉ Mai biết số ngăn. Người trực ca đêm còn một lần bàn giao chìa khóa.',
    npc: 'Mai',
    checkpoints: ['Tôi hỏi phiên trực đổi lúc nào.', 'Tôi nói chuyện với người trực ca trước khi gặp Mai.', 'Tôi hỏi Mai có thể cho xem phiếu không.', 'Tôi xem lại ngăn chứa hành lý.'],
  },
  {
    id: 'confrontation',
    seed: 'Hai nhóm tranh quyền dùng cửa xưởng. Thỏa thuận tạm thời kéo dài đến hồi chuông. Nghiệm thu xưởng phụ thuộc vào sổ mà người gác giữ.',
    npc: 'An',
    checkpoints: ['Tôi hỏi cả hai bên thỏa thuận gồm điều gì.', 'Tôi quan sát ai có thể mở cửa xưởng.', 'Tôi hỏi người gác về sổ.', 'Tôi đứng yên nghe xem có tiếng chuông không.'],
  },
];
const intermediate = [
  'Tôi quan sát phản ứng của những người đang có mặt.',
  'Tôi hỏi nhân vật gần nhất họ đang định làm gì tiếp theo.',
  'Tôi đứng yên và nghe lời đáp.',
  'Tôi chờ một lúc, rồi quan sát xem có gì thay đổi.',
];
const turnsPerScene = 20;
const maxOutputTokens = 1_500;
const model = process.env.DAYO_EVAL_MODEL?.trim();
const apiKey = process.env.DAYO_EVAL_GEMINI_KEY?.trim();

if (process.argv.includes('--plan')) {
  console.log(JSON.stringify({ requests: scenes.length * turnsPerScene, maxOutputTokens, scenes }, null, 2));
  process.exit(0);
}
if (!model || !apiKey) {
  console.error('Set DAYO_EVAL_MODEL and DAYO_EVAL_GEMINI_KEY in the environment. Run with --plan to inspect the request count and scenes.');
  process.exit(2);
}

const { app } = await import('../apiApp.js');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Evaluation server is unavailable.');
const reportDir = resolve(process.argv[2] || 'quality-eval-results', new Date().toISOString().replace(/[:.]/g, '-'));

function getStreamReply(body) {
  const chunks = body.split('\n').filter((line) => line.startsWith('data: '));
  let text = '';
  let finishReason;
  for (const chunk of chunks) {
    const data = chunk.slice(6).trim();
    if (!data || data === '[DONE]') continue;
    const event = JSON.parse(data);
    if (event.error) throw new Error('The provider returned a stream error.');
    if (typeof event.text === 'string') text += event.text;
    if (typeof event.finishReason === 'string') finishReason = event.finishReason;
  }
  if (!text.trim()) throw new Error('The provider returned an empty reply.');
  return { text, finishReason };
}

try {
  await mkdir(reportDir, { recursive: true });
  for (const scene of scenes) {
    const history = [];
    const transcript = [];
    let notes = [];
    let currentWorld;
    for (let i = 0; i < turnsPerScene; i++) {
      const content = i % 5 === 0 ? scene.checkpoints[i / 5] : intermediate[(i % 5) - 1];
      history.push({ role: 'user', content });
      const storyState = formatStoryStateForPrompt(mergeStoryStates(history));
      const response = await fetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({
          roleplayMode: 'roleplay', preConfigMode: 'chat_rp', stream: true,
          character: { id: scene.id, name: scene.npc, scenario: scene.seed, personality: 'Có lịch trình, mục tiêu, cách nói và giới hạn hiểu biết riêng.' },
          scenarioStartSeed: i === 0 ? scene.seed : undefined,
          messages: history.map((message) => ({ ...message, content: stripStoryStateFromText(message.content) })),
          storyState, sessionLore: notes, currentWorld,
          promptPreset: { disabledSections: [], extraInstructions: '', randomizer: true, variation: 65 },
          aiConfig: { provider: 'gemini', model, apiKey, maxTokens: maxOutputTokens },
        }),
      });
      if (!response.ok) throw new Error(`Evaluation failed at ${scene.id}/${i + 1} (HTTP ${response.status}).`);
      let reply;
      try {
        reply = getStreamReply(await response.text());
      } catch {
        throw new Error(`No usable narrative at ${scene.id}/${i + 1}.`);
      }
      history.push({ role: 'model', content: reply.text });
      const metadata = extractStoryMetadata(reply.text);
      notes = mergeMemoryItems(notes, metadata.notes);
      currentWorld = mergeWorld(currentWorld, metadata.world);
      const ledger = extractStoryState(reply.text);
      transcript.push({
        turn: i + 1, player: content, narrative: stripStoryStateFromText(reply.text), ledger, finishReason: reply.finishReason,
      });
      await writeFile(resolve(reportDir, `${scene.id}.json`), JSON.stringify({ scene, model, transcript }, null, 2));
      console.log(`${scene.id} ${i + 1}/${turnsPerScene}`);
    }
  }
} finally {
  await new Promise((done) => server.close(done));
}
