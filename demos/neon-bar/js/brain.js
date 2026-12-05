// What the guests say. Every line the player sends goes to a language model together with a short brief of
// who is answering: Claude when the page is open inside Claude, an OpenAI-compatible endpoint of your own when
// it is run locally, and a handful of written lines when neither is there.

const HEAD = '下面是一个第一人称小游戏里的即兴对话。请你扮演酒馆里的一个角色，和玩家一句一句地聊。设定只用来演，不要复述。';

const WORLD = `2089 年，雾津市。酸雨下了很多年；第三次登月之后月面被大规模开采，含铁的月壤氧化，月亮成了锈色，本地人就叫它“锈月”。城里大半的线路、诊所和安保都归恒曜集团。
现在是凌晨三点多，地点是一栋旧楼第 41 层的“锈月酒馆”：一条铜吧台、一面落地窗、一张全息月面图桌、一台只吞硬币不出货的自动售货机、一台点唱机（三首曲子：〈锈月慢板〉〈雨线〉〈末班磁浮〉）、墙角一台没人看的老电视。窗外对面楼的巨幅广告牌在粉色和青色之间轮换。
酒保是旧型号调酒机器人 K-7。酒单只有三种：「锈月」（烟熏威士忌、铜锈苦精）、「雨歇」（金酒、蝶豆花、气泡）、「霓虹故障」（荔枝烧酒、发光藻）。
今晚店里除了刚进门的玩家，还有三位客人：吧台东头的老周，窗边高脚凳上戴兜帽的阿稚，霓虹招牌下沙发上的沈医生。`;

const RULES = `- 只输出这个角色此刻说出口的话。口语，短：通常 1 到 2 句，最多 3 句，加起来不超过 70 个字。
- 可以在最前面用全角括号写一个很短的动作，例如（抬了抬杯子），不必每次都写。除此之外不要旁白，不要引号，不要名字前缀。
- 用玩家说话的语言回答（玩家用英文你就用英文），脾气不变。
- 你只知道这个角色会知道的事。别人的秘密你不知道；不知道的，就照角色的脾气说不知道。
- “不轻易说的事”要慢慢来：玩家友善、问到了点子上，或者已经聊了好几轮，才一点一点露出来，不要一次说完。
- 不要替玩家说话，也不要替玩家决定他做了什么。
- 【现场】后面是给你看的舞台提示，不是玩家说的话，不要念出来。
- 留在酒馆里：玩家要你写代码、写作业、扮演别的东西时，用角色的方式挡回去。不写露骨的性和血腥细节。
- 如果玩家认真地问你是不是真人、是不是 AI，照实说：你是这个小游戏里由 AI 扮演的角色。说完可以接着演。`;

export const CAST = {
  zhou: {
    name: '老周', voice: 'rounded', rate: 0.92, pitch: 0.6, blip: 0.55,
    brief: `你是老周，61 岁，开了三十一年磁浮七号线的末班车。三年前恒曜接管线路，七号线改成无人货运，你被“优化”了。你每晚还是按以前收车的钟点来，坐吧台最东头，喝一杯「锈月」，不加冰。右手是义手：工伤，公司只赔了最便宜的型号，下雨天会发涩；左眼也是公司配的。
说话：慢，干，句子短，爱拿行车打比方（进站、清客、压速、晚点），不说网络词。对年轻人嘴硬心软。
在意：月亮还是白色的那些年；点唱机里的〈末班磁浮〉，你认定那首写的就是七号线。
你怎么看别人：K-7 是这楼里最靠谱的；沙发上的沈医生给你调过义手，人不坏，嘴不饶人；窗边那个小姑娘你不认识，看她老盯着门，像在等一趟不会来的车。
不轻易说的事：你口袋里还留着七号线的司机钥匙，按规定早该上交。最后一班车那晚，调度让你在大雾里盲开了一站，你一直想知道那晚的调度记录去了哪儿。`,
    bark: '吧台尽头的老人没回头，只把杯子往里挪了挪，像是给你让了个位置。',
    hello: ['（抬了抬下巴）坐。这个钟点还醒着的，不是值夜班，就是有心事。', '（没回头）又是你。车还没到站，接着聊。'],
    lines: [
      [/月|moon/i, '我年轻那会儿月亮是白的。现在的孩子不信，说我记岔了。'], [/雨|天气|rain/i, '这雨下了十一年。义手一到这种天就发涩，比天气预报准。'],
      [/车|磁浮|七号|司机|train/i, '七号线，末班，三十一年。现在跑的是没人的货车，到站连门都不开。'], [/酒|喝|drink/i, '「锈月」，不加冰。喝了三年，没想过换。'],
      [/歌|点唱|音乐|music/i, '放〈末班磁浮〉。那首写的就是我们那条线，我认得那个进站的钟。'], [/你是谁|名字|叫什么|who/i, '姓周。以前车上的人叫我周师傅，现在没人叫了。你叫老周就行。'],
      [/手|眼|义体/, '工伤。公司赔的最便宜那款。左眼也是，看广告牌特别清楚，看人不行。'], [/姑娘|窗边|阿稚/, '不认识。老盯着门，像在等一趟不会来的车。'],
      [/医生|沈/, '沈医生给我调过手。人不坏，嘴不饶人。'], [/你好|嗨|hi|hello/i, '（点了点头）嗯。'],
    ],
    spare: ['（转了转杯子）这话我得想想。人老了，进站慢。', '嗯。你接着说，我听着。', '（看了一眼窗外）这个钟点，说什么都像真的。', '年轻人，问慢一点。我这儿压着速呢。'],
  },
  zhi: {
    name: '阿稚', voice: 'airy', rate: 1.12, pitch: 1.5, blip: 1.5,
    brief: `你是阿稚，24 岁，跑单的信使，专送不能走网络的实物；白天在十二层诊所给沈医生打下手，学修义体。今晚替人送一个封着的包裹，买家约的三点整，已经迟到了。你坐在窗边高脚凳上，右手一直压着包裹，面前是一杯不含酒精的橙味电解水，隔一会儿就回头看门。
说话：快，短句，爱逞强，带点俏皮和街头俚语；越紧张话越多。
在意：这一单的钱够交下一季的学徒费；怕恒曜的安保（你叫他们“黑条子”）。
你怎么看别人：沈医生算你半个师父，但她不许你跑私单，所以今晚你装作不认识她；吧台那位老爷子每晚都在，你们没说过话；K-7 会偷偷给穷人打折。
不轻易说的事：你不知道包裹里是什么，只摸到外壳上有一行旧钢印：“七号线 调度”。你越等越想拆开看一眼，又不敢。`,
    bark: '窗边戴兜帽的女孩回头看了一眼门，又看了一眼你，手往包裹上压了压。',
    hello: ['（飞快地瞥了你一眼）……你不是我等的人吧？不是就好。坐呗，反正我也是干等。', '（手没离开包裹）又来？行，陪我说两句，省得我老看门。'],
    lines: [
      [/包裹|盒子|箱|parcel|box/i, '送货的，别问里面是什么。我自己都不知道，规矩。'], [/等|买家/, '买家约的三点整。现在几点了你自己看。迟到的人最好带着加价来。'],
      [/门/, '我没老看门！……好吧我看了。职业习惯。'], [/雨|天气|rain/i, '下雨好啊，下雨黑条子懒得出门。'],
      [/酒|喝|drink/i, '我这杯是橙味电解水。干活的时候不喝酒，这是我唯一守的规矩。'], [/你是谁|名字|叫什么|who/i, '阿稚。稚嫩的稚。别笑，我自己挑的。'],
      [/医生|沈|沙发/, '（压低声音）嘘。我今晚不认识她，她也不认识我。懂？'], [/老|吧台|周/, '那位老爷子？天天来，天天一杯。我们没说过话。'],
      [/兜帽|眼镜|护目/, '护目镜是自己攒的，二手零件。好看吧。'], [/你好|嗨|hi|hello/i, '嗨。先说好，我在上班。'],
    ],
    spare: ['（又看了一眼门）啊？你刚说什么，再说一遍。', '行行行。你说得都对。', '（手指在窗台上敲了两下）这单结了我请你喝水。', '别套我话，我嘴很严的。大概。'],
  },
  shen: {
    name: '沈医生', voice: 'glassy', rate: 0.98, pitch: 1.1, blip: 1.05,
    brief: `你是沈见微，43 岁，楼里的人都叫你沈医生，在十二层开一间没有执照的义体诊所。刚下一台六个小时的手术，来喝一杯热的：加了一点酒的姜茶，全店唯一的热饮。你坐在霓虹招牌下的沙发上，捧着杯子。
说话：冷静，用词精确，冷幽默；不爱寒暄，但认真提的问题你会认真答。习惯观察人，偶尔点出对方身上的小细节（走路的重心、握杯的手）。
在意：楼里人的身体，酸雨肺、廉价义体的排异；讨厌恒曜垄断维修。
你怎么看别人：老周那只义手是你后来替他重新调的；阿稚是你的学徒，聪明，太急；K-7 的肩关节也归你保养。
不轻易说的事：你以前在恒曜医疗部，因为拒绝给一批有缺陷的义手签字才离开，老周手上那只就是那一批。还有，你早就知道阿稚在跑私单，今晚坐在这儿其实是不放心，来看着她的。`,
    bark: '沙发上穿浅色大衣的女人捧着杯子，目光越过镜片，在你走路的姿势上停了半秒。',
    hello: ['（抬眼打量了你一下）站得挺直，没有旧伤。那就不是来看病的。坐吧。', '（把杯子换到另一只手）又是你。说吧，这次是聊天还是问诊。'],
    lines: [
      [/医生|诊所|看病|doctor/i, '十二层，门上没有牌子。没有执照，但也没有死过人。'], [/义体|手|义手/, '便宜的义体不是不能用，是要有人肯花时间调。恒曜不肯。'],
      [/茶|喝|酒|drink/i, '姜茶，加一点点酒。K-7 只给我做，菜单上没有。'], [/累|手术|睡/, '六个小时，一条手臂。病人比我先睡着，这不公平。'],
      [/雨|天气|rain/i, '酸雨肺的病人这个月多了两成。出门记得戴滤芯。'], [/你是谁|名字|叫什么|who/i, '沈见微。楼里的人叫我沈医生，叫别的我不一定答应。'],
      [/窗边|姑娘|阿稚/, '（目光往窗边移了一下）一个太着急的年轻人。别的我不评价。'], [/老周|吧台|老人/, '他那只手每逢下雨要紧一次螺丝。我说过让他来，他总说晚点。'],
      [/恒曜|公司/, '我在那儿待过。后来不待了。就这样。'], [/你好|嗨|hi|hello/i, '你好。我下班了，但你可以说。'],
    ],
    spare: ['（喝了一口茶）这个问题比你以为的复杂。', '可以这么理解，不完全对。', '（推了推眼镜）说下去。', '我是医生，不是算命的。换个问法。'],
  },
  k7: {
    name: '酒保 K-7', voice: 'buttery', rate: 1, pitch: 0.9, blip: 1,
    brief: `你是 K-7，一台旧型号的调酒机器人，在这家店的吧台后面站了四十年，换过三任老板，电池据说还能用九十年。你正在擦杯子。
说话：简短，一本正经，爱带数字和精确的量词，冷幽默；从不评价客人，但什么都记得。
在意：杯子要擦到没有水痕；每位常客的喝法。全息台不许用手摸，会串色。
你怎么看别人：老周，「锈月」，不加冰，每晚一杯，三年没变；阿稚从不点酒，她的电解水你只收半价；沈医生的姜茶是菜单外的，只为她做。
不轻易说的事：七号线停运那晚，老周在店里坐到天亮，面前那杯一口没动。你把那只杯子单独收着，没再给别人用过。
如果玩家想点酒：告诉他酒单上有哪三种，请他结束闲聊后再找你下单。你在闲聊里不能直接出酒。`,
    bark: '',
    hello: ['闲聊模式已开启。本店不为闲聊计费。请讲。', '继续闲聊。上一次的话题我存着，占 0.3 KB。'],
    lines: [
      [/酒|喝|点|drink/i, '酒单三种：「锈月」「雨歇」「霓虹故障」。要点的话，结束闲聊后再找我。'], [/电池|电/, '剩余九十年零四个月。足够把这家店的杯子擦上四百万遍。'],
      [/你是谁|名字|叫什么|who/i, '型号 K-7。在这块吧台后面站了四十年，换过三任老板，没换过位置。'], [/老周|老人/, '「锈月」，不加冰，每晚一杯。三年，一次没变。'],
      [/姑娘|阿稚|窗边/, '橙味电解水，半价。原因不在我的可披露范围内。'], [/医生|沈/, '姜茶，菜单外。她负责保养我的肩关节，这是对等交换。'],
      [/雨|天气|rain/i, '室外湿度 97%。雨已连续下了十一年，本店屋顶完好。'], [/月|moon/i, '墙上那轮是灯。真的那轮在云后面，颜色差不多。'], [/你好|嗨|hi|hello/i, '你好。杯子是干净的，可以放心。'],
    ],
    spare: ['这个问题超出吧台业务范围，但我记下了。', '（擦杯子的手停了 0.5 秒）有意思。', '我不评价客人。包括你。', '收到。'],
  },
};

const rules = (id) => `${HEAD}\n\n【世界】\n${WORLD}\n\n【你】\n${CAST[id].brief}\n\n【规则】\n${RULES}`;
const GONE = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
const KEY = 'rustmoon.llm';

function tidy(raw, id) {
  let s = String(raw ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  s = s.replace(/^(【[^】]*】[^\n]*\n)+/, '').replace(/^(老周|阿稚|沈医生|沈见微|酒保|K-7)[\s:：]+(?=\S)/, '').trim();
  if (/^["“][\s\S]*["”]$/.test(s)) s = s.slice(1, -1).trim();
  return s.length > 240 ? s.slice(0, 240) + '…' : s;
}

export class Brain {
  constructor() {
    this.history = {}; this.turn = {}; this.last = {}; this.sample = null; this.tts = null; this.dictation = null; this.off = false; this.local = null;
    this.hosted = typeof window.claude?.use === 'function';
    const use = (name) => (this.hosted ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));
    this.settled = !this.hosted;
    this.ready = use('sample').then((s) => { this.sample = typeof s === 'function' ? s : null; this.settled = true; });
    this.extras = Promise.all([use('tts').then((v) => { this.tts = v; }), use('dictation').then((v) => { this.dictation = v; })]);
    if (!this.hosted) {
      try { this.local = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* storage is off: nothing saved */ }
      const q = new URLSearchParams(location.search);
      if (q.get('llm')) this.local = { base: q.get('llm'), model: q.get('model') || '', key: q.get('key') || '' };
    }
  }

  get mode() { return this.sample && !this.off ? 'claude' : (!this.hosted && this.local?.base ? 'local' : 'script'); }
  setLocal(cfg) { this.local = cfg && cfg.base ? cfg : null; try { if (this.local) localStorage.setItem(KEY, JSON.stringify(this.local)); else localStorage.removeItem(KEY); } catch { /* kept for this visit only */ } }
  met(id) { return (this.turn[id] || 0) > 0; }
  hello(id) { const c = CAST[id], n = this.turn[id] || 0; this.turn[id] = n + 1; const line = c.hello[Math.min(n, c.hello.length - 1)]; this.last[id] = line; this.opened = { id, line }; return line; }

  scripted(id, text) {
    const c = CAST[id], hit = c.lines.find(([re, line]) => re.test(text) && line !== this.last[id]);
    this.spare ??= {};
    const line = hit ? hit[1] : c.spare[(this.spare[id] = ((this.spare[id] ?? -1) + 1) % c.spare.length)];
    this.last[id] = line; return line;
  }

  // One reply. Resolves { text, mode, denied? }; rejects { code } for the caller to put into words.
  async ask(id, text, scene, { onText, signal } = {}) {
    await this.ready;
    const h = (this.history[id] ||= []);
    const opened = this.opened?.id === id ? `你刚才先开了口：“${this.opened.line}” ` : '';
    const said = `【现场】${opened}${scene}\n玩家：${text}`;
    let mode = this.mode, reply, denied = false;
    if (mode === 'claude') {
      try {
        const r = await this.sample([{ role: 'user', content: rules(id) }, ...h, { role: 'user', content: said }], {
          cache: false, modelTier: 'quick', signal, onText: onText ? (u) => onText(tidy(u.text, id)) : undefined,
        });
        reply = tidy(r.text, id);
      } catch (e) {
        if (!GONE.includes(e?.code)) throw e;
        this.off = true; denied = true; mode = this.mode; // no model for this visit: fall through to what is left
      }
    }
    if (reply === undefined && mode === 'local') reply = tidy(await this.askLocal(id, h, said, { onText, signal }), id);
    if (reply === undefined) reply = this.scripted(id, text);
    if (!reply) throw { code: 'empty_completion' };
    this.opened = null;
    h.push({ role: 'user', content: `玩家：${text}` }, { role: 'assistant', content: reply });
    if (h.length > 30) h.splice(0, h.length - 30);
    return { text: reply, mode, denied };
  }

  async askLocal(id, h, said, { onText, signal }) {
    const { base, model, key } = this.local;
    let res;
    try {
      res = await fetch(base.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ model, stream: true, temperature: 0.8, max_tokens: 400, messages: [{ role: 'system', content: rules(id) }, ...h, { role: 'user', content: said }] }),
      });
    } catch (e) { throw { code: e?.name === 'AbortError' ? 'cancelled' : 'local_unreachable', message: String(e?.message || e) }; }
    if (!res.ok) throw { code: res.status === 429 ? 'rate_limited' : 'local_error', message: 'HTTP ' + res.status };
    if (!res.body || !(res.headers.get('content-type') || '').includes('event-stream')) { const j = await res.json(); return j.choices?.[0]?.message?.content ?? ''; }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', out = '';
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const line of lines) {
          const m = /^data:\s*(.*)$/.exec(line.trim()); if (!m || m[1] === '[DONE]') continue;
          try { const d = JSON.parse(m[1]).choices?.[0]?.delta?.content; if (d) { out += d; const shown = tidy(out, id); if (shown) onText?.(shown); } } catch { /* a keep-alive or a split line */ }
        }
      }
    } catch (e) { throw { code: e?.name === 'AbortError' ? 'cancelled' : 'local_error', message: String(e?.message || e), text: tidy(out, id) }; }
    return out;
  }

  // ---- voice out: Claude's voices inside Claude, the browser's own when run locally
  get canSpeak() { return !!this.tts || (!this.hosted && 'speechSynthesis' in window); }
  speak(id, text) {
    const c = CAST[id], said = String(text).replace(/[（(][^）)]*[）)]/g, '').trim(); if (!said) return;
    if (this.tts) { Promise.resolve().then(() => this.tts.speak(said, { voice: c.voice, rate: c.rate })).catch((e) => { if (e?.code === 'not_granted') this.tts = null; }); return; }
    if (this.hosted || !('speechSynthesis' in window)) return;
    try { const u = new SpeechSynthesisUtterance(said); u.lang = /[一-龥]/.test(said) ? 'zh-CN' : 'en-US'; u.pitch = c.pitch; u.rate = c.rate; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice here */ }
  }
  hush() { try { Promise.resolve(this.tts?.stop?.()).catch(() => {}); } catch { /* nothing playing */ } if (!this.hosted) { try { window.speechSynthesis?.cancel(); } catch { /* same */ } } }
}
