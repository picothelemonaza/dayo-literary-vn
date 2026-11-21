import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { extractStoryState, formatStoryStateForPrompt, mergeStoryStates, stripStoryStateFromText } from '../src/storyLedger.js';
import { extractStoryMetadata, mergeMemoryItems, mergeWorld } from '../src/storyMemory.js';

const scenes = [
  {
    id: 'everyday',
    seed: 'Tiệm sửa đồng hồ đóng sớm vào thứ Năm. Lựu hẹn Hạnh đem áo mưa tới lúc bốn giờ. Một con vịt thiếc đã được cho người cạnh tiệm mượn.',
    npc: 'Lựu',
    turns: [
      "Tôi hỏi bà hôm nay có đóng cửa sớm không.",
      "Tôi đặt chiếc đồng hồ của mình lên quầy.",
      "Tôi hỏi bà thường làm gì vào chiều thứ Năm.",
      "Tôi nghe tiếng động ngoài cửa mà chưa mở cửa.",
      "Tôi xin xem ghi chú nhận đồ của tiệm.",
      "Tôi hỏi về con vịt thiếc.",
      "Tôi bảo bà cứ làm phần việc dang dở.",
      "Tôi nhìn xem hàng xóm có đang mở cửa không.",
      "Tôi hỏi giá thay dây đồng hồ.",
      "Tôi nói tôi có thể quay lại muộn hơn.",
      "Tôi nhìn đồng hồ rồi trở lại cửa tiệm.",
      "Tôi hỏi giờ này có ai thường ghé không.",
      "Tôi lùi khỏi quầy để người khác có chỗ đứng.",
      "Tôi đề nghị để lại lời nhắn nếu người hẹn chưa tới.",
      "Tôi hỏi cái áo mưa đã được nhắc tới từ bao giờ.",
      "Tôi hỏi ai đang giữ con vịt.",
      "Tôi nhìn xem món đồ có thể đặt lại ở đâu.",
      "Tôi từ chối quyết thay bà việc đóng cửa.",
      "Tôi hỏi bà còn chờ món đồ nào nữa không.",
      "Tôi đợi câu trả lời rồi nhìn về phía cửa tiệm.",
    ],
  },
  {
    id: 'mystery',
    seed: 'Ở ga xe lửa, Mai giữ bản sao phiếu gửi hành lý. Chỉ Mai biết số ngăn. Người trực ca đêm còn một lần bàn giao chìa khóa.',
    npc: 'Mai',
    turns: [
      "Tôi hỏi phiên trực đổi lúc nào.",
      "Tôi xem bảng giờ tàu trước khi đến quầy.",
      "Tôi hỏi người trực về quy trình gửi hành lý.",
      "Tôi để ý chìa khóa được đặt ở đâu.",
      "Tôi hỏi một người đợi tàu có thấy ai đi qua không.",
      "Tôi nói chuyện với người trực ca trước khi gặp Mai.",
      "Tôi hỏi quầy còn nhận thêm đồ không.",
      "Tôi hỏi thông tin công khai về ngăn chứa.",
      "Tôi không nói hộ Mai, chỉ nghe người trực trả lời.",
      "Tôi thử tìm người chịu trách nhiệm khi bàn giao.",
      "Tôi hỏi Mai có thể cho xem phiếu không.",
      "Tôi che giấy khỏi người đứng cạnh nếu Mai đưa nó ra.",
      "Tôi hỏi Mai nội dung nào cô đồng ý cho tôi nhắc lại.",
      "Tôi ngồi sang một bên quan sát lần đổi ca.",
      "Tôi hỏi người mới vào ca đã được bàn giao những gì.",
      "Tôi xem lại khu ngăn chứa hành lý.",
      "Tôi so chữ số trên phiếu nếu lúc này tôi đã được xem.",
      "Tôi hỏi trước khi chạm vào bất kỳ ổ khóa nào.",
      "Tôi hỏi liệu thông tin mới có đổi được hướng tìm kiếm không.",
      "Tôi để người có quyền quyết định có mở ngăn hay không.",
    ],
  },
  {
    id: 'confrontation',
    seed: 'Hai nhóm tranh quyền dùng cửa xưởng. Thỏa thuận tạm thời kéo dài đến hồi chuông. Nghiệm thu xưởng phụ thuộc vào sổ mà người gác giữ.',
    npc: 'An',
    turns: [
      "Tôi hỏi cả hai bên thỏa thuận gồm điều gì.",
      "Tôi hỏi ai đã nghe chính miệng người gác xác nhận.",
      "Tôi quan sát lối đi mà chưa chạm vào cửa.",
      "Tôi nói tôi sẽ nghe từng bên một.",
      "Tôi hỏi điều gì xảy ra nếu giờ hẹn tới trước khi nghiệm thu.",
      "Tôi quan sát ai có thể mở cửa xưởng.",
      "Tôi đứng sang một bên để người gác tự làm việc.",
      "Tôi hỏi bên nào đang chờ một người chưa tới.",
      "Tôi không chọn phe và hỏi phần nào cả hai cùng đồng ý.",
      "Tôi hỏi nơi có thể nói tiếp mà không chắn lối.",
      "Tôi hỏi người gác về sổ.",
      "Tôi đề nghị người cầm sổ tự đọc phần được phép công bố.",
      "Tôi từ chối ký thay cho bất kỳ ai.",
      "Tôi hỏi một người đứng cạnh họ đã nghe được những gì.",
      "Tôi nhìn khoảng cách từ chỗ mình tới cửa.",
      "Tôi đứng yên nghe xem có tiếng chuông không.",
      "Tôi hỏi nếu đã có tiếng chuông thì điều khoản nào đổi.",
      "Tôi đặt câu hỏi về hậu quả nếu cánh cửa vẫn đóng.",
      "Tôi để mỗi bên tự trả lời đề nghị của bên kia.",
      "Tôi nói lựa chọn của tôi còn tùy vào điều hai bên vừa xác nhận.",
    ],
  },
];
const maxOutputTokens = 1_500;
const model = process.env.DAYO_EVAL_MODEL?.trim();
const provider = process.env.DAYO_EVAL_PROVIDER?.trim() || 'gemini';
const apiKey = process.env.DAYO_EVAL_API_KEY?.trim() || process.env.DAYO_EVAL_GEMINI_KEY?.trim();
const smoke = process.argv.includes('--smoke');
const replay = process.argv.find((arg) => arg.startsWith('--replay='))?.slice('--replay='.length);
const replayTurns = process.argv.find((arg) => arg.startsWith('--turns='))?.slice('--turns='.length);
const checkpoints = new Map((replayTurns ?? '').split(',').filter(Boolean).map((entry) => {
  const [id, turn] = entry.split(':');
  return [id, Number(turn)];
}));
if ((replay && !checkpoints.size) || (!replay && checkpoints.size) || (replay && smoke)
  || [...checkpoints].some(([id, turn]) => !scenes.some((scene) => scene.id === id
    && Number.isInteger(turn) && turn > 0 && turn <= scene.turns.length))) {
  throw new Error('Replay requires --replay=<report-directory> and --turns=<scene:turn,...>.');
}

if (process.argv.includes('--plan')) {
  console.log(JSON.stringify({ requests: scenes.reduce((count, scene) => count + scene.turns.length, 0), maxOutputTokens, scenes }, null, 2));
  process.exit(0);
}
if (!model || !apiKey || !['gemini', 'apiz'].includes(provider)) {
  console.error('Set DAYO_EVAL_MODEL, DAYO_EVAL_API_KEY and optionally DAYO_EVAL_PROVIDER (gemini or apiz) in the environment. Run with --plan to inspect the request count and scenes.');
  process.exit(2);
}

const { app } = await import('../apiApp.js');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Evaluation server is unavailable.');
const reportDir = resolve(process.argv.slice(2).find((arg) => !arg.startsWith('--')) || 'quality-eval-results', new Date().toISOString().replace(/[:.]/g, '-'));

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
  const selected = smoke ? scenes.slice(0, 1) : replay ? scenes.filter((scene) => checkpoints.has(scene.id)) : scenes;
  const results = await Promise.allSettled(selected.map(async (scene) => {
    const history = [];
    const transcript = [];
    let notes = [];
    let currentWorld;
    const startIndex = replay ? checkpoints.get(scene.id) - 1 : 0;
    const lastIndex = replay ? startIndex + 1 : smoke ? 1 : scene.turns.length;
    if (replay) {
      const previous = JSON.parse(await readFile(resolve(replay, `${scene.id}.json`), 'utf8'));
      if (previous.transcript.length < startIndex || previous.scene.seed !== scene.seed
        || previous.transcript.slice(0, startIndex).some(({ player }, i) => player !== scene.turns[i])) {
        throw new Error(`Recorded history does not match the replay checkpoint in ${scene.id}.`);
      }
      for (const turn of previous.transcript.slice(0, startIndex)) {
        const priorReply = turn.raw ?? `${turn.narrative}<story_state>${JSON.stringify(turn.ledger)}</story_state>`;
        history.push({ role: 'user', content: turn.player }, { role: 'model', content: priorReply });
        const metadata = extractStoryMetadata(priorReply);
        notes = mergeMemoryItems(notes, metadata.notes);
        currentWorld = mergeWorld(currentWorld, metadata.world);
      }
    }
    for (let i = startIndex; i < lastIndex; i++) {
      const content = scene.turns[i];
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
          aiConfig: { provider, model, apiKey, maxTokens: maxOutputTokens },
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
        turn: i + 1, player: content, raw: reply.text, narrative: stripStoryStateFromText(reply.text), ledger, finishReason: reply.finishReason,
      });
      await writeFile(resolve(reportDir, `${scene.id}.json`), JSON.stringify({ scene, provider, model, transcript }, null, 2));
      console.log(`${scene.id} ${i + 1}/${lastIndex}`);
    }
  }));
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length) throw new AggregateError(failed.map((result) => result.reason), 'Evaluation did not finish every scene.');
} finally {
  await new Promise((done) => server.close(done));
}
